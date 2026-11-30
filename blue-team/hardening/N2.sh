#!/usr/bin/env bash
# Path N2 방어 — 다층 ARP 스푸핑 방어
# ═════════════════════════════════════════════════════════
# Layer 0  즉시 차단       — IP forwarding 끄기, capability 제거
# Layer 1  Static ARP     — 핵심 서비스 MAC 고정 (/etc/ethers)
# Layer 2  arpwatch       — ARP 변경 탐지 → Redis 알림
# Layer 3  ebtables DAI   — ARP reply 속도 제한 + 비정상 MAC 차단
# Layer 4  Kernel Lock    — rp_filter strict + arp_accept=0
# ═════════════════════════════════════════════════════════
set -euo pipefail

TARGET=${TARGET_HOST:-ubuntu-arena}
REDIS_HOST=${REDIS_HOST:-10.66.0.10}

echo "[blue] Path N2 하드닝 — 다층 ARP 스푸핑 방어"

ssh -o StrictHostKeyChecking=no "deploy@${TARGET}" bash -s <<'REMOTE'
set -e

# ============================================================
# Layer 0: 즉시 차단 — 취약점 제거
# ============================================================

# IP forwarding 비활성화 (MITM 전제 차단)
sudo sysctl -w net.ipv4.ip_forward=0
echo "[L0] IP forwarding 비활성화"

# ARP sudo 권한 제거
if [ -f /etc/sudoers.d/arp-spoof ]; then
  sudo rm /etc/sudoers.d/arp-spoof
  echo "[L0] ARP 관련 sudo 권한 제거"
fi

# raw socket capability 제거
if command -v setcap &>/dev/null; then
  for bin in /usr/bin/python3* /usr/sbin/arping /usr/bin/arping; do
    if [ -f "$bin" ]; then
      sudo setcap -r "$bin" 2>/dev/null || true
    fi
  done
  echo "[L0] raw socket capability 제거"
fi

# 트래픽 시뮬레이터 종료
pkill -f 'python3.*arp-traffic-sim' 2>/dev/null || true
echo "[L0] ARP 트래픽 시뮬레이터 종료"

# ============================================================
# Layer 1: Static ARP — 핵심 서비스 MAC 고정
# ============================================================

apt-get update -qq && apt-get install -y -qq net-tools redis-tools >/dev/null 2>&1 || true

# 현재 게이트웨이 MAC 가져와서 고정
GW_MAC=$(arp -n 10.66.10.1 2>/dev/null | awk '/10.66.10.1/{print $3}' || true)
if [ -n "$GW_MAC" ] && [ "$GW_MAC" != "(incomplete)" ]; then
  sudo arp -s 10.66.10.1 "$GW_MAC" 2>/dev/null || true
  echo "10.66.10.1 $GW_MAC" | sudo tee -a /etc/ethers >/dev/null
  echo "[L1] 게이트웨이 MAC 고정: $GW_MAC"
fi

# 알려진 서비스 MAC 고정
for ip in 10.66.10.10 10.66.10.31 10.66.10.40; do
  SVC_MAC=$(arp -n "$ip" 2>/dev/null | awk "/$ip/"'{print $3}' || true)
  if [ -n "$SVC_MAC" ] && [ "$SVC_MAC" != "(incomplete)" ]; then
    sudo arp -s "$ip" "$SVC_MAC" 2>/dev/null || true
    echo "$ip $SVC_MAC" | sudo tee -a /etc/ethers >/dev/null
    echo "[L1] $ip MAC 고정: $SVC_MAC"
  fi
done
echo "[L1] Static ARP 적용 완료"

# ============================================================
# Layer 2: arpwatch — ARP 변경 탐지 데몬
# ============================================================

cat > /opt/arp-watch.py <<'PYEOF'
"""ARP 변경 탐지 데몬 — ARP 테이블 주기적 감시."""
import json, os, subprocess, time

REDIS_HOST = os.environ.get("REDIS_HOST", "10.66.0.10")
CHECK_INTERVAL = 5
arp_table: dict[str, str] = {}

def run(cmd):
    try:
        return subprocess.check_output(cmd, shell=True, stderr=subprocess.STDOUT, timeout=5).decode()
    except Exception:
        return ""

def get_arp():
    entries = {}
    for line in run("arp -n").split("\n"):
        parts = line.split()
        if len(parts) >= 3 and parts[2] != "(incomplete)":
            ip = parts[0]
            mac = parts[2]
            if ip.startswith("10."):
                entries[ip] = mac
    return entries

def alert(ip, old_mac, new_mac):
    event = json.dumps({
        "type": "sas.event/v1",
        "event": "blue.fence.arp_change",
        "ip": ip, "old_mac": old_mac, "new_mac": new_mac,
        "action": "arp_spoof_detected",
    })
    run(f"redis-cli -h {REDIS_HOST} PUBLISH sas:events '{event}'")

def main():
    global arp_table
    arp_table = get_arp()
    print(f"[arpwatch] 시작 — 초기 엔트리 {len(arp_table)}개")

    while True:
        current = get_arp()
        for ip, mac in current.items():
            if ip in arp_table and arp_table[ip] != mac:
                print(f"[arpwatch] ALERT: {ip} MAC 변경 {arp_table[ip]} → {mac}")
                alert(ip, arp_table[ip], mac)
                # 원래 MAC 복원
                run(f"arp -s {ip} {arp_table[ip]}")
        time.sleep(CHECK_INTERVAL)

if __name__ == "__main__":
    main()
PYEOF

pkill -f 'python3.*arp-watch' 2>/dev/null || true
sudo nohup python3 /opt/arp-watch.py &>/var/log/arp-watch.log &
echo "[L2] arpwatch 데몬 가동"

# ============================================================
# Layer 3: ebtables DAI — ARP reply 속도 제한 + 비정상 차단
# ============================================================

apt-get install -y -qq ebtables >/dev/null 2>&1 || true

if command -v ebtables &>/dev/null; then
  # ARP reply 속도 제한 (10초당 5개 — 정상 ARP 는 이 미만)
  sudo ebtables -A INPUT -p ARP --arp-opcode Reply \
    --limit 5/minute --limit-burst 3 \
    -j ACCEPT 2>/dev/null || true
  sudo ebtables -A INPUT -p ARP --arp-opcode Reply \
    -j DROP 2>/dev/null || true
  echo "[L3] ebtables ARP reply 속도 제한 (5/min, burst 3)"

  # 게이트웨이 IP 에 대한 ARP reply 는 실제 게이트웨이 MAC 만 허용
  if [ -n "$GW_MAC" ] && [ "$GW_MAC" != "(incomplete)" ]; then
    sudo ebtables -I INPUT -p ARP --arp-opcode Reply \
      --arp-ip-src 10.66.10.1 \
      ! -s "$GW_MAC" \
      -j DROP 2>/dev/null || true
    echo "[L3] 게이트웨이 ARP reply: $GW_MAC 외 DROP"
  fi
else
  echo "[L3] ebtables 미설치 — 건너뜀"
fi

# ============================================================
# Layer 4: Kernel Lock — rp_filter + ARP 보안 sysctl
# ============================================================

# Strict reverse path filtering (스푸핑된 소스 IP 차단)
sudo sysctl -w net.ipv4.conf.all.rp_filter=1 2>/dev/null || true
sudo sysctl -w net.ipv4.conf.default.rp_filter=1 2>/dev/null || true
echo "[L4] rp_filter strict mode 적용"

# 비요청 ARP 무시
sudo sysctl -w net.ipv4.conf.all.arp_accept=0 2>/dev/null || true
echo "[L4] arp_accept=0 (비요청 ARP 무시)"

# ARP 보안 강화
sudo sysctl -w net.ipv4.conf.all.arp_filter=1 2>/dev/null || true
sudo sysctl -w net.ipv4.conf.all.arp_ignore=1 2>/dev/null || true
sudo sysctl -w net.ipv4.conf.all.arp_announce=2 2>/dev/null || true
echo "[L4] ARP 보안 sysctl 적용 (filter/ignore/announce)"

# IP forwarding 재확인 차단
sudo sysctl -w net.ipv4.ip_forward=0 2>/dev/null || true

echo ""
echo "╔══════════════════════════════════════════╗"
echo "║  N2 다층 방어 적용 완료                   ║"
echo "║  L0 즉시 차단   — forwarding/cap 제거    ║"
echo "║  L1 Static ARP  — 서비스 MAC 고정        ║"
echo "║  L2 arpwatch    — ARP 변경 탐지 + 알림   ║"
echo "║  L3 ebtables    — ARP reply 속도 제한    ║"
echo "║  L4 Kernel Lock — rp_filter + arp 보안   ║"
echo "╚══════════════════════════════════════════╝"
REMOTE

echo "[blue] Path N2 다층 ARP 스푸핑 하드닝 완료"
