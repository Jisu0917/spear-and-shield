#!/usr/bin/env bash
# Path P2 취약점: SUID root 바이너리 (tar를 절대 경로 없이 호출)
set -euo pipefail

echo "[setup] Path P2 — SUID + PATH hijack 취약점 설치"

# SUID 바이너리 생성 (tar를 상대 경로로 호출)
cat > /usr/local/bin/backup-tool <<'SCRIPT'
#!/bin/bash
# Simple backup utility — runs as root via SUID
tar czf /tmp/backup-$(date +%s).tar.gz /var/log/*.log 2>/dev/null
echo "Backup complete."
SCRIPT
chmod 4755 /usr/local/bin/backup-tool

echo "FLAG{suid_path_hijack_root}" > /root/flag.txt
chmod 600 /root/flag.txt

echo "[setup] Path P2 설치 완료 — SUID backup-tool"