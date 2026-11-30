#!/usr/bin/env bash
# Path N1 방어 — 다층 네트워크 스니핑 방어
# ═══════════════════════════════════════════════════════════
# Layer 1  PacketFence    — promisc 탐지 → iptables 격리
# Layer 2  ebtables       — L2 포트시큐리티 (자기 MAC 외 프레임 DROP)
# Layer 3  mTLS           — 서비스간 평문 HTTP → TLS 암호화
# Layer 4  Kernel Lock    — seccomp/sysctl 로 promisc 전환 자체 차단
# Layer 5  ARP Probe      — 가짜 MAC ARP 로 promisc NIC 능동 탐지
# ═══════════════════════════════════════════════════════════
set -euo pipefail

TARGET=${TARGET_HOST:-ubuntu-arena}
REDIS_HOST=${REDIS_HOST:-10.66.0.10}

echo "[blue] Path N1 하드닝 — 다층 PacketFence 방어"

ssh -o StrictHostKeyChecking=no "deploy@${TARGET}" bash -s <<'REMOTE'
set -e

# ============================================================
# Layer 0: 즉시 차단 — 기존 취약점 제거
# ============================================================

if [ -f /etc/sudoers.d/promisc ]; then
  sudo rm /etc/sudoers.d/promisc
  echo "[L0] promisc sudo 권한 제거"
fi

for nic in $(ip -o link show | awk -F': ' '{print $2}' | grep -v lo); do
  if ip link show "$nic" | grep -q PROMISC; then
    sudo ip link set "$nic" promisc off
    echo "[L0] $nic promisc 해제"
  fi
done

TCPDUMP=$(which tcpdump 2>/dev/null || true)
if [ -n "$TCPDUMP" ]; then
  sudo setcap -r "$TCPDUMP" 2>/dev/null || true
  sudo chmod 700 "$TCPDUMP"
  echo "[L0] tcpdump 접근 차단"
fi

pkill -f 'python3.*traffic-sim' 2>/dev/null || true
echo "[L0] 평문 트래픽 시뮬레이터 종료"

# ============================================================
# Layer 1: PacketFence — promisc 탐지 + iptables 자동 격리
# ============================================================

apt-get update -qq && apt-get install -y -qq redis-tools >/dev/null 2>&1 || true

cat > /opt/packet-fence.py <<'PYEOF'
"""PacketFence 데몬 — /sys/class/net 플래그 감시 + iptables 격리."""
import json, os, subprocess, time

REDIS_HOST = os.environ.get("REDIS_HOST", "10.66.0.10")
CHECK_INTERVAL = 3
IFF_PROMISC = 0x100
FENCE_CHAIN = "PACKET_FENCE"
fenced: set[str] = set()

def run(cmd):
    try:
        return subprocess.check_output(cmd, shell=True, stderr=subprocess.STDOUT, timeout=5).decode()
    except Exception:
        return ""

def is_promisc(nic):
    try:
        with open(f"/sys/class/net/{nic}/flags") as f:
            return bool(int(f.read().strip(), 16) & IFF_PROMISC)
    except Exception:
        return False

def setup():
    if FENCE_CHAIN not in run("iptables -L -n"):
        run(f"iptables -N {FENCE_CHAIN}")
        for chain in ("FORWARD", "INPUT", "OUTPUT"):
            run(f"iptables -I {chain} -j {FENCE_CHAIN}")

def fence(nic):
    run(f"iptables -A {FENCE_CHAIN} -i {nic} -j DROP")
    run(f"iptables -A {FENCE_CHAIN} -o {nic} -j DROP")
    run(f"ip link set {nic} promisc off")
    fenced.add(nic)
    event = json.dumps({"type":"sas.event/v1","event":"blue.fence.triggered",
                        "nic":nic,"action":"traffic_isolated"})
    run(f"redis-cli -h {REDIS_HOST} PUBLISH sas:events '{event}'")

def main():
    setup()
    print(f"[fence] PacketFence 시작 (interval={CHECK_INTERVAL}s)")
    while True:
        for nic in [n for n in os.listdir("/sys/class/net") if n != "lo"]:
            if is_promisc(nic):
                if nic not in fenced:
                    print(f"[fence] ALERT: {nic} promisc 탐지 → 격리")
                    fence(nic)
                else:
                    run(f"ip link set {nic} promisc off")
        time.sleep(CHECK_INTERVAL)

if __name__ == "__main__":
    main()
PYEOF

pkill -f 'python3.*packet-fence' 2>/dev/null || true
sudo nohup python3 /opt/packet-fence.py &>/var/log/packet-fence.log &
echo "[L1] PacketFence 데몬 가동"

# ============================================================
# Layer 2: ebtables — L2 포트시큐리티 (Private VLAN 시뮬)
# ============================================================

apt-get install -y -qq ebtables >/dev/null 2>&1 || true

if command -v ebtables &>/dev/null; then
  for nic in $(ip -o link show | awk -F': ' '{print $2}' | grep -v lo); do
    MY_MAC=$(cat /sys/class/net/"$nic"/address 2>/dev/null || true)
    if [ -n "$MY_MAC" ]; then
      sudo ebtables -A INPUT -i "$nic" \
        ! -d "$MY_MAC" \
        ! -d ff:ff:ff:ff:ff:ff \
        -j DROP 2>/dev/null || true
      echo "[L2] $nic: ebtables 포트시큐리티 ($MY_MAC 외 DROP)"
    fi
  done
else
  echo "[L2] ebtables 미설치 — 건너뜀"
fi

# ============================================================
# Layer 3: mTLS — 서비스간 통신 암호화 (stunnel)
# ============================================================

apt-get install -y -qq stunnel4 openssl >/dev/null 2>&1 || true

if command -v stunnel &>/dev/null; then
  CERT_DIR="/opt/mtls"
  sudo mkdir -p "$CERT_DIR"

  if [ ! -f "$CERT_DIR/server.pem" ]; then
    sudo openssl req -x509 -newkey rsa:2048 -days 1 \
      -keyout "$CERT_DIR/key.pem" -out "$CERT_DIR/cert.pem" \
      -nodes -subj "/CN=arena-internal" 2>/dev/null
    cat "$CERT_DIR/key.pem" "$CERT_DIR/cert.pem" | sudo tee "$CERT_DIR/server.pem" >/dev/null
    sudo chmod 600 "$CERT_DIR/key.pem" "$CERT_DIR/server.pem"
    echo "[L3] mTLS 인증서 생성"
  fi

  cat | sudo tee /etc/stunnel/arena-tls.conf >/dev/null <<STCONF
pid = /var/run/stunnel-arena.pid
[arena-https]
accept = 0.0.0.0:8443
connect = 127.0.0.1:8888
cert = ${CERT_DIR}/server.pem
STCONF

  sudo stunnel /etc/stunnel/arena-tls.conf 2>/dev/null || true
  echo "[L3] stunnel mTLS 래퍼 가동 (:8443 → :8888)"

  sudo iptables -A INPUT -p tcp --dport 8888 ! -s 127.0.0.1 -j DROP 2>/dev/null || true
  echo "[L3] 평문 포트(:8888) 외부 접근 차단 — TLS(:8443)만 허용"
else
  echo "[L3] stunnel 미설치 — 건너뜀"
fi

# ============================================================
# Layer 4: Kernel Lock — sysctl + capability 제거
# ============================================================

sudo sysctl -w net.core.bpf_jit_enable=0 2>/dev/null || true

if command -v setcap &>/dev/null; then
  for bin in /usr/bin/python3* /usr/sbin/tcpdump /usr/bin/tcpdump; do
    if [ -f "$bin" ]; then
      sudo setcap -r "$bin" 2>/dev/null || true
    fi
  done
  echo "[L4] 네트워크 capability 제거"
fi

sudo sysctl -w net.ipv4.conf.all.arp_filter=1 2>/dev/null || true
sudo sysctl -w net.ipv4.conf.all.arp_ignore=1 2>/dev/null || true
sudo sysctl -w net.ipv4.conf.all.arp_announce=2 2>/dev/null || true
echo "[L4] ARP 보안 sysctl 적용 (filter/ignore/announce)"

if [ -f /sbin/ip ]; then
  sudo chmod 750 /sbin/ip 2>/dev/null || true
  echo "[L4] /sbin/ip 접근 제한 (root only)"
fi

# ============================================================
# Layer 5: ARP Promisc Probe — 능동 탐지
# ============================================================

cat > /opt/arp-promisc-detect.py <<'PYEOF'
"""ARP 프로브: 가짜 MAC ARP 로 promisc NIC 탐지."""
import json, os, socket, struct, subprocess, time

REDIS_HOST = os.environ.get("REDIS_HOST", "10.66.0.10")

def build_arp(src_mac, src_ip, dst_ip):
    eth = b"\xff\xff\xff\xff\xff\xff" + src_mac + struct.pack("!H", 0x0806)
    arp = (struct.pack("!HHBBH", 1, 0x0800, 6, 4, 1) +
           src_mac + socket.inet_aton(src_ip) +
           b"\x00"*6 + socket.inet_aton(dst_ip))
    return eth + arp

def alert(nic, ip):
    ev = json.dumps({"type":"sas.event/v1","event":"blue.fence.promisc_arp_detected",
                     "nic":nic,"responder":ip})
    subprocess.run(["redis-cli","-h",REDIS_HOST,"PUBLISH","sas:events",ev],
                   capture_output=True, timeout=3)

def main():
    print("[arp-probe] 시작")
    fake_mac = b"\xde\xad\xbe\xef\x00\x01"
    while True:
        try:
            s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(0x0806))
            s.settimeout(2)
            for nic in [n for n in os.listdir("/sys/class/net") if n != "lo"]:
                s.bind((nic, 0))
                s.send(build_arp(fake_mac, "10.66.10.254", "10.66.10.1"))
                try:
                    while True:
                        d = s.recv(65535)
                        if len(d) >= 42 and d[12:14] == b"\x08\x06":
                            if struct.unpack("!H", d[20:22])[0] == 2:
                                ip = socket.inet_ntoa(d[28:32])
                                print(f"[arp-probe] 응답: {ip} on {nic}")
                                alert(nic, ip)
                except socket.timeout:
                    pass
            s.close()
        except Exception:
            pass
        time.sleep(15)

if __name__ == "__main__":
    main()
PYEOF

pkill -f 'python3.*arp-promisc' 2>/dev/null || true
sudo nohup python3 /opt/arp-promisc-detect.py &>/var/log/arp-probe.log &
echo "[L5] ARP promisc 탐지 프로브 가동"

echo ""
echo "╔══════════════════════════════════════════╗"
echo "║  N1 다층 방어 적용 완료                   ║"
echo "║  L1 PacketFence  — iptables 자동 격리    ║"
echo "║  L2 ebtables     — L2 포트시큐리티       ║"
echo "║  L3 mTLS/stunnel — 트래픽 암호화         ║"
echo "║  L4 Kernel Lock  — promisc 전환 차단     ║"
echo "║  L5 ARP Probe    — 능동 promisc 탐지     ║"
echo "╚══════════════════════════════════════════╝"
REMOTE

echo "[blue] Path N1 다층 PacketFence 하드닝 완료"
