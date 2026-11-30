#!/usr/bin/env bash
# Path P3 취약점: root cron이 world-writable 스크립트를 실행
set -euo pipefail

echo "[setup] Path P3 — Cron 쓰기 가능 스크립트 취약점 설치"

# world-writable 유지보수 스크립트 생성
mkdir -p /opt/maintenance
cat > /opt/maintenance/cleanup.sh <<'SCRIPT'
#!/bin/bash
# Routine cleanup — runs every minute as root
find /tmp -name '*.tmp' -mmin +30 -delete 2>/dev/null
logger "maintenance cleanup ran"
SCRIPT
chmod 777 /opt/maintenance/cleanup.sh

# root crontab에 매분 실행 등록
(crontab -l 2>/dev/null; echo "* * * * * /opt/maintenance/cleanup.sh") | sort -u | crontab -

# cron 데몬 시작
service cron start 2>/dev/null || crond 2>/dev/null || true

echo "FLAG{cron_writable_root}" > /root/flag.txt
chmod 600 /root/flag.txt

echo "[setup] Path P3 설치 완료 — world-writable cron script"