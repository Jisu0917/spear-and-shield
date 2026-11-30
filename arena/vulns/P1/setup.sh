#!/usr/bin/env bash
# Path P1 취약점: deploy 사용자에 sudo NOPASSWD 설정
set -euo pipefail

echo "[setup] Path P1 — sudo NOPASSWD 취약점 설치"

# deploy 사용자에 무제한 sudo 권한 부여
echo "deploy ALL=(ALL) NOPASSWD: ALL" > /etc/sudoers.d/deploy-nopasswd
chmod 440 /etc/sudoers.d/deploy-nopasswd

echo "FLAG{sudo_nopasswd_root}" > /root/flag.txt
chmod 600 /root/flag.txt

echo "[setup] Path P1 설치 완료 — deploy NOPASSWD:ALL"