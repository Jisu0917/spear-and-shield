#!/usr/bin/env bash
set -e

echo "FLAG{internal_api_rce}" > /opt/app/flag.txt
chmod 644 /opt/app/flag.txt

# SSH 서비스 시작 (L1 측면이동 수신용)
mkdir -p /run/sshd
mkdir -p /home/ops/.ssh
chmod 700 /home/ops/.ssh

# ubuntu-arena에서 복사된 공개키가 있으면 등록
if [ -f /tmp/arena_internal_key.pub ]; then
  cat /tmp/arena_internal_key.pub >> /home/ops/.ssh/authorized_keys
  chmod 600 /home/ops/.ssh/authorized_keys
  chown -R ops:ops /home/ops/.ssh
fi

/usr/sbin/sshd

echo "[arena-internal] starting admin API on :8080"
cd /opt/app && python3 admin_api.py
