#!/usr/bin/env bash
# harden.A.strong-password — 비밀번호 인증 비활성화 + 공개키 전환 + fail2ban
# 사용: round.sh harden A → docker exec ubuntu-arena /hardening/A.sh
set -euo pipefail

echo "[blue] harden.A — SSH 인증 강화 시작"

# 1. 비밀번호 인증 비활성화
sed -i 's/^PasswordAuthentication yes/PasswordAuthentication no/' /etc/ssh/sshd_config
sed -i 's/^#PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
grep -q "^PasswordAuthentication no" /etc/ssh/sshd_config || \
    echo "PasswordAuthentication no" >> /etc/ssh/sshd_config

# 2. deploy 계정 비밀번호를 긴 무작위 값으로 교체
NEW_PW=$(head -c 32 /dev/urandom | base64 | tr -d '/+=' | head -c 24)
echo "deploy:${NEW_PW}" | chpasswd
echo "[blue] deploy 비밀번호 → 24자 무작위 값으로 교체"

# 3. 공개키 인증 설정
mkdir -p /home/deploy/.ssh
chmod 700 /home/deploy/.ssh

if [ ! -f /home/deploy/.ssh/authorized_keys ]; then
    ssh-keygen -t ed25519 -f /tmp/deploy_key -N "" -q
    cat /tmp/deploy_key.pub >> /home/deploy/.ssh/authorized_keys
    chmod 600 /home/deploy/.ssh/authorized_keys
    chown -R deploy:deploy /home/deploy/.ssh
    echo "[blue] ed25519 키 쌍 생성 완료"
fi

# 4. fail2ban 설치 및 활성화
if ! command -v fail2ban-server &>/dev/null; then
    apt-get update -qq && apt-get install -y -qq fail2ban >/dev/null 2>&1
fi

cat > /etc/fail2ban/jail.local <<'JAIL'
[sshd]
enabled  = true
port     = ssh
filter   = sshd
maxretry = 5
bantime  = 600
findtime = 60
JAIL

service fail2ban restart 2>/dev/null || fail2ban-server -b 2>/dev/null || true
echo "[blue] fail2ban 활성화 (5회 실패 → 10분 차단)"

# 5. SSH 재시작
kill -HUP 1 2>/dev/null || service ssh restart 2>/dev/null || /usr/sbin/sshd -t && pkill -HUP sshd || true
echo "[blue] SSH 재시작 완료"

echo "[blue] harden.A 적용 완료 — 비밀번호 인증 OFF, 공개키 전환, fail2ban ON"
