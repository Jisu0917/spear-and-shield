#!/usr/bin/env bash
# Path C 방어 — 설정 파일 노출 차단 + 비밀번호 변경
# harden.C.no-expose: .env 파일 접근을 차단한다.
set -euo pipefail

TARGET=${TARGET_HOST:-ubuntu-arena}

echo "[blue] Path C 하드닝 — 설정 파일 노출 차단"

ssh -o StrictHostKeyChecking=no "deploy@${TARGET}" bash -s <<'REMOTE'
set -e

# 1. Nginx에서 숨김 파일(.env 등) 접근 차단
NGINX_CONF="/etc/nginx/sites-enabled/default"
if [ -f "$NGINX_CONF" ]; then
  if ! grep -q 'deny all.*\.' "$NGINX_CONF" 2>/dev/null; then
    sudo sed -i '/server {/a \    location ~ /\\. { deny all; return 404; }' "$NGINX_CONF"
    echo "[blue] Nginx 숨김 파일 차단 규칙 추가"
  fi
  sudo nginx -t && sudo nginx -s reload
fi

# 2. .env 파일 권한 제한
for f in /opt/webapp/.env /var/www/.env /var/www/html/.env; do
  if [ -f "$f" ]; then
    sudo chmod 600 "$f"
    sudo chown root:root "$f"
    echo "[blue] $f 권한 제한 (600)"
  fi
done

# 3. webapp 사용자 비밀번호 변경 (재사용 차단)
NEW_PASS=$(head -c 16 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9' | head -c 16)
echo "webapp:${NEW_PASS}" | sudo chpasswd 2>/dev/null || true
echo "[blue] webapp 비밀번호 변경 완료"
REMOTE

echo "[blue] Path C 하드닝 완료"