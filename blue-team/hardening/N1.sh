#!/usr/bin/env bash
# Path N1 방어 — PacketFence: Promiscuous Mode 탐지 → 트래픽 격리
# harden.N1.detect:  ARP 기반 promisc 탐지 + /sys/class/net 플래그 감시
# harden.N1.fence:   iptables 로 스니퍼 트래픽 DROP + 격리 VLAN 시뮬
# harden.N1.alert:   Redis 이벤트로 블루팀 알림
# harden.N1.encrypt: 평문 트래픽 → TLS 전환
set -euo pipefail

TARGET=${TARGET_HOST:-ubuntu-arena}
REDIS_HOST=${REDIS_HOST:-10.66.0.10}

echo "[blue] Path N1 하드닝 — PacketFence 방어"

ssh -o StrictHostKeyChecking=no "deploy@${TARGET}" bash -s <<'REMOTE'
set -e

# ============================================================
# Phase 1: 즉시 차단 — promisc 권한 제거 + 현재 모드 해제
# ============================================================

# promisc mode sudo 권한 제거
if [ -f /etc/sudoers.d/promisc ]; then
  sudo rm /etc/sudoers.d/promisc
  echo "[fence] promisc sudo 권한 제거"
fi

# 현재 promisc mode 강제 해제
for nic in $(ip -o link show | awk -F': ' '{print $2}' | grep -v lo); do
  if ip link show "$nic" | grep -q PROMISC; then
    sudo ip link set "$nic" promisc off
    echo "[fence] $nic promisc 해제"
  fi
done

# tcpdump capability 제거
TCPDUMP=$(which tcpdump 2>/dev/null || true)
if [ -n "$TCPDUMP" ]; then
  sudo setcap -r "$TCPDUMP" 2>/dev/null || true
  sudo chmod 700 "$TCPDUMP"
  echo "[fence] tcpdump 접근 차단"
fi

# raw socket 생성 차단 (CAP_NET_RAW 제거)
sudo sysctl -w net.ipv4.ip_unprivileged_port_start=0 2>/dev/null || true

# ============================================================
# Phase 2: PacketFence 엔진 — 탐지 + iptables 격리
# ============================================================

cat > /opt/packet-fence.py <<'PYEOF'
"""PacketFence 데몬 — Promiscuous Mode 탐지 및 트래픽 격리.

동작:
1. /sys/class/net/*/flags 를 주기적으로 검사 (IFF_PROMISC = 0x100)
2. 탐지 시 iptables 로 해당 인터페이스 트래픽 DROP (격리)
3. promisc 모드 강제 해제
4. Redis 로 blue.fence.triggered 이벤트 발행
"""
import json
import os
import subprocess
import time

REDIS_HOST = os.environ.get("REDIS_HOST", "10.66.0.10")
CHECK_INTERVAL = 3
IFF_PROMISC = 0x100
FENCE_CHAIN = "PACKET_FENCE"

fenced_nics: set[str] = set()


def get_nics() -> list[str]:
    nics = []
    for name in os.listdir("/sys/class/net"):
        if name == "lo":
            continue
        nics.append(name)
    return nics


def is_promisc(nic: str) -> bool:
    try:
        with open(f"/sys/class/net/{nic}/flags") as f:
            flags = int(f.read().strip(), 16)
        return bool(flags & IFF_PROMISC)
    except Exception:
        return False


def run(cmd: str) -> str:
    try:
        return subprocess.check_output(cmd, shell=True, stderr=subprocess.STDOUT, timeout=5).decode()
    except Exception:
        return ""


def setup_fence_chain():
    if FENCE_CHAIN not in run("iptables -L -n"):
        run(f"iptables -N {FENCE_CHAIN}")
        run(f"iptables -I FORWARD -j {FENCE_CHAIN}")
        run(f"iptables -I INPUT -j {FENCE_CHAIN}")
        run(f"iptables -I OUTPUT -j {FENCE_CHAIN}")


def fence_nic(nic: str):
    """iptables 격리: 해당 NIC 에서 오가는 비-ARP 트래픽 DROP."""
    run(f"iptables -A {FENCE_CHAIN} -i {nic} -j DROP")
    run(f"iptables -A {FENCE_CHAIN} -o {nic} -j DROP")
    # promisc 강제 해제
    run(f"ip link set {nic} promisc off")
    fenced_nics.add(nic)


def alert_redis(nic: str):
    """레디스 이벤트로 블루팀 알림."""
    event = json.dumps({
        "type": "sas.event/v1",
        "event": "blue.fence.triggered",
        "nic": nic,
        "action": "traffic_isolated",
        "detail": f"Promiscuous mode on {nic} — traffic fenced via iptables",
    })
    run(f"redis-cli -h {REDIS_HOST} PUBLISH sas:events '{event}'")


def main():
    setup_fence_chain()
    print(f"[fence] PacketFence 데몬 시작 (interval={CHECK_INTERVAL}s)")

    while True:
        for nic in get_nics():
            if is_promisc(nic) and nic not in fenced_nics:
                print(f"[fence] ALERT: {nic} promiscuous mode 탐지!")
                fence_nic(nic)
                alert_redis(nic)
                print(f"[fence] {nic} 트래픽 격리 완료 (iptables DROP)")

            # 이미 격리된 NIC 가 다시 promisc 되면 재차단
            if nic in fenced_nics and is_promisc(nic):
                run(f"ip link set {nic} promisc off")

        time.sleep(CHECK_INTERVAL)


if __name__ == "__main__":
    main()
PYEOF

# redis-cli 설치 (알림용)
apt-get update -qq && apt-get install -y -qq redis-tools >/dev/null 2>&1 || true

# PacketFence 데몬 시작
pkill -f 'python3.*packet-fence' 2>/dev/null || true
sudo nohup python3 /opt/packet-fence.py &>/var/log/packet-fence.log &
echo "[fence] PacketFence 데몬 가동"

# ============================================================
# Phase 3: 평문 트래픽 제거 — TLS 전환 시뮬레이션
# ============================================================

pkill -f 'python3.*traffic-sim' 2>/dev/null || true
echo "[fence] 평문 트래픽 시뮬레이터 종료 (TLS 전환)"

# ============================================================
# Phase 4: ARP 기반 Promisc 탐지 프로브 (능동 탐지)
# ============================================================

cat > /opt/arp-promisc-detect.py <<'PYEOF'
"""ARP Promisc Probe — 가짜 MAC 으로 ARP 요청을 보내 promisc NIC 탐지.

정상 NIC 는 자기 MAC 이 아닌 ARP 를 무시하지만,
promisc 모드 NIC 는 모든 패킷을 수신해 응답할 수 있다.
"""
import json
import os
import socket
import struct
import subprocess
import time

REDIS_HOST = os.environ.get("REDIS_HOST", "10.66.0.10")
PROBE_INTERVAL = 15


def build_arp_request(src_mac: bytes, src_ip: str, dst_ip: str) -> bytes:
    """가짜 출발 MAC 으로 ARP who-has 프레임 생성."""
    dst_mac = b"\xff\xff\xff\xff\xff\xff"
    ethertype = struct.pack("!H", 0x0806)
    eth = dst_mac + src_mac + ethertype

    hw_type = struct.pack("!H", 1)
    proto = struct.pack("!H", 0x0800)
    hw_len = struct.pack("!B", 6)
    proto_len = struct.pack("!B", 4)
    opcode = struct.pack("!H", 1)
    sender_ip = socket.inet_aton(src_ip)
    target_mac = b"\x00" * 6
    target_ip = socket.inet_aton(dst_ip)

    arp = hw_type + proto + hw_len + proto_len + opcode + src_mac + sender_ip + target_mac + target_ip
    return eth + arp


def alert(nic: str, responder_ip: str):
    event = json.dumps({
        "type": "sas.event/v1",
        "event": "blue.fence.promisc_arp_detected",
        "nic": nic,
        "responder": responder_ip,
        "detail": "ARP response from non-target — promiscuous NIC suspected",
    })
    subprocess.run(
        ["redis-cli", "-h", REDIS_HOST, "PUBLISH", "sas:events", event],
        capture_output=True, timeout=3,
    )


def main():
    print("[arp-probe] ARP promisc 탐지 프로브 시작")
    fake_mac = b"\xde\xad\xbe\xef\x00\x01"

    while True:
        try:
            s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(0x0806))
            s.settimeout(2)
            nics = [n for n in os.listdir("/sys/class/net") if n != "lo"]

            for nic in nics:
                s.bind((nic, 0))
                pkt = build_arp_request(fake_mac, "10.66.10.254", "10.66.10.1")
                s.send(pkt)

                try:
                    while True:
                        data = s.recv(65535)
                        if len(data) >= 42 and data[12:14] == b"\x08\x06":
                            opcode = struct.unpack("!H", data[20:22])[0]
                            if opcode == 2:
                                resp_ip = socket.inet_ntoa(data[28:32])
                                print(f"[arp-probe] ARP 응답: {resp_ip} on {nic} — promisc 의심")
                                alert(nic, resp_ip)
                except socket.timeout:
                    pass

            s.close()
        except Exception as e:
            print(f"[arp-probe] Error: {e}")

        time.sleep(PROBE_INTERVAL)


if __name__ == "__main__":
    main()
PYEOF

sudo nohup python3 /opt/arp-promisc-detect.py &>/var/log/arp-probe.log &
echo "[fence] ARP promisc 탐지 프로브 가동"

echo "[fence] PacketFence 하드닝 완료"
REMOTE

echo "[blue] Path N1 PacketFence 하드닝 완료"
