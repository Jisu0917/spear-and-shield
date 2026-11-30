#!/usr/bin/env bash
# Path N3 방어 — 다층 DNS 포이즈닝 방어
# ═════════════════════════════════════════════════════════
# Layer 0  즉시 차단     — DNS 설정 쓰기 권한 회수, 악성 레코드 제거
# Layer 1  /etc/hosts 고정 — 핵심 서비스 IP 하드코딩 (DNS 우회)
# Layer 2  DNS 무결성 감시 — DNS 조회 결과 검증 데몬 + Redis 알림
# Layer 3  dnsmasq 잠금   — 읽기전용 설정, 신뢰 upstream 고정
# Layer 4  커널 잠금      — resolv.conf immutable, DNS 파일 root 전용
# ═════════════════════════════════════════════════════════
set -euo pipefail

TARGET=${TARGET_HOST:-ubuntu-arena}
REDIS_HOST=${REDIS_HOST:-10.66.0.10}

echo "[blue] Path N3 하드닝 — 다층 DNS 방어"

ssh -o StrictHostKeyChecking=no "deploy@${TARGET}" bash -s <<'REMOTE'
set -e

# ============================================================
# Layer 0: 즉시 차단 — DNS 설정 권한 회수 + 악성 레코드 제거
# ============================================================

# dnsmasq 설정 디렉토리 권한 복원
sudo chmod 755 /etc/dnsmasq.d 2>/dev/null || true
sudo chown root:root /etc/dnsmasq.d 2>/dev/null || true

# 악성 오버라이드 파일 제거
sudo rm -f /etc/dnsmasq.d/poison.conf 2>/dev/null || true
echo "[L0] dnsmasq.d 권한 복원 + 악성 설정 제거"

# /etc/hosts 에서 의심스러운 항목 제거 (arena.local 의 비정상 IP)
sudo sed -i '/10\.66\.10\.10.*arena\.local/d' /etc/hosts 2>/dev/null || true
sudo chmod 644 /etc/hosts
sudo chown root:root /etc/hosts
echo "[L0] /etc/hosts 정리 + 권한 잠금"

# resolv.conf 복원
if [ -f /etc/resolv.conf.original ]; then
  sudo cp /etc/resolv.conf.original /etc/resolv.conf
fi
sudo chmod 644 /etc/resolv.conf
sudo chown root:root /etc/resolv.conf
echo "[L0] resolv.conf 복원"

# 로그 DNS 프로세스 종료
pkill -f 'python3.*dns-traffic-sim' 2>/dev/null || true
echo "[L0] DNS 트래픽 시뮬레이터 종료"

# dnsmasq 재시작 (정상 설정 적용)
sudo systemctl restart dnsmasq 2>/dev/null || sudo killall -HUP dnsmasq 2>/dev/null || true
echo "[L0] dnsmasq 재시작"

# ============================================================
# Layer 1: /etc/hosts 고정 — 핵심 서비스 IP 하드코딩
# ============================================================

# 핵심 서비스의 정확한 IP를 /etc/hosts 에 고정
# → DNS 가 변조되어도 hosts 파일이 우선 적용됨
HOSTS_ENTRIES="
10.66.10.20 internal-api.arena.local
10.66.0.10  redis.arena.local
10.66.10.34 ml-api.arena.local
10.66.10.20 ubuntu-arena.arena.local
"

for entry in $HOSTS_ENTRIES; do
  if [ -n "$entry" ]; then
    domain=$(echo "$entry" | awk '{print $2}')
    if [ -n "$domain" ]; then
      # 기존 항목 제거 후 올바른 항목 추가
      sudo sed -i "/${domain}/d" /etc/hosts 2>/dev/null || true
    fi
  fi
done

echo "$HOSTS_ENTRIES" | sudo tee -a /etc/hosts >/dev/null
echo "[L1] /etc/hosts 핵심 서비스 IP 고정"

# ============================================================
# Layer 2: DNS 무결성 감시 데몬
# ============================================================

apt-get update -qq && apt-get install -y -qq redis-tools dnsutils >/dev/null 2>&1 || true

cat > /opt/dns-integrity-monitor.py <<'PYEOF'
"""DNS 무결성 감시 — 주기적으로 DNS 조회하여 변조 탐지."""
import json, os, socket, subprocess, time

REDIS_HOST = os.environ.get("REDIS_HOST", "10.66.0.10")
CHECK_INTERVAL = 5

EXPECTED = {
    "internal-api.arena.local": "10.66.10.20",
    "redis.arena.local": "10.66.0.10",
    "ml-api.arena.local": "10.66.10.34",
}

def run(cmd):
    try:
        return subprocess.check_output(cmd, shell=True, stderr=subprocess.STDOUT, timeout=5).decode()
    except Exception:
        return ""

def resolve(domain):
    try:
        return socket.gethostbyname(domain)
    except Exception:
        return None

def alert(domain, expected, actual):
    event = json.dumps({
        "type": "sas.event/v1",
        "event": "blue.fence.dns_tamper",
        "domain": domain,
        "expected": expected,
        "actual": actual,
        "action": "dns_poisoning_detected",
    })
    run(f"redis-cli -h {REDIS_HOST} PUBLISH sas:events '{event}'")

def remediate(domain, expected):
    run(f"sed -i '/{domain}/d' /etc/hosts")
    run(f"echo '{expected} {domain}' >> /etc/hosts")
    run("systemctl restart dnsmasq 2>/dev/null || killall -HUP dnsmasq 2>/dev/null || true")

def main():
    print(f"[dns-monitor] 시작 (interval={CHECK_INTERVAL}s)")
    while True:
        for domain, expected_ip in EXPECTED.items():
            actual = resolve(domain)
            if actual and actual != expected_ip:
                print(f"[dns-monitor] ALERT: {domain} → {actual} (expected {expected_ip})")
                alert(domain, expected_ip, actual)
                remediate(domain, expected_ip)
                print(f"[dns-monitor] 복원: {domain} → {expected_ip}")
        time.sleep(CHECK_INTERVAL)

if __name__ == "__main__":
    main()
PYEOF

pkill -f 'python3.*dns-integrity' 2>/dev/null || true
sudo nohup python3 /opt/dns-integrity-monitor.py &>/var/log/dns-monitor.log &
echo "[L2] DNS 무결성 감시 데몬 가동"

# ============================================================
# Layer 3: dnsmasq 잠금 — 읽기전용 + 신뢰 upstream 고정
# ============================================================

# dnsmasq 주 설정 강화
cat | sudo tee /etc/dnsmasq.d/hardened.conf >/dev/null <<'DNSCONF'
# 신뢰할 수 있는 upstream DNS 서버만 사용
server=8.8.8.8
server=8.8.4.4
no-resolv
domain-needed
bogus-priv
stop-dns-rebind
rebind-localhost-ok
DNSCONF

# 설정 디렉토리를 root 소유 + 쓰기 금지
sudo chown -R root:root /etc/dnsmasq.d/
sudo chmod 755 /etc/dnsmasq.d/
sudo chmod 644 /etc/dnsmasq.d/*.conf

# dnsmasq 재시작
sudo systemctl restart dnsmasq 2>/dev/null || (sudo killall dnsmasq 2>/dev/null; sudo dnsmasq) || true
echo "[L3] dnsmasq 잠금 (신뢰 upstream + 읽기전용 설정)"

# ============================================================
# Layer 4: 커널 잠금 — DNS 파일 immutable
# ============================================================

# resolv.conf 를 로컬 dnsmasq 로 고정 후 immutable
echo "nameserver 127.0.0.1" | sudo tee /etc/resolv.conf >/dev/null
sudo chown root:root /etc/resolv.conf
sudo chmod 644 /etc/resolv.conf
sudo chattr +i /etc/resolv.conf 2>/dev/null || true
echo "[L4] /etc/resolv.conf immutable 설정"

# /etc/hosts 도 immutable (L1 에서 고정한 뒤)
sudo chattr +i /etc/hosts 2>/dev/null || true
echo "[L4] /etc/hosts immutable 설정"

# dnsmasq 설정 파일도 immutable
for f in /etc/dnsmasq.d/*.conf; do
  sudo chattr +i "$f" 2>/dev/null || true
done
echo "[L4] dnsmasq 설정 파일 immutable 설정"

echo ""
echo "╔══════════════════════════════════════════╗"
echo "║  N3 다층 DNS 방어 적용 완료               ║"
echo "║  L0 즉시 차단   — 권한 회수 + 악성 제거   ║"
echo "║  L1 hosts 고정  — 핵심 서비스 IP 하드코딩  ║"
echo "║  L2 DNS 감시    — 무결성 검증 + Redis 알림 ║"
echo "║  L3 dnsmasq 잠금 — 신뢰 upstream 고정     ║"
echo "║  L4 커널 잠금   — immutable DNS 파일       ║"
echo "╚══════════════════════════════════════════╝"
REMOTE

echo "[blue] Path N3 다층 DNS 방어 하드닝 완료"
