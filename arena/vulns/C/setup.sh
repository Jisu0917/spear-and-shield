#!/usr/bin/env bash
# Path C 취약점: Nginx 웹 루트에 .env 파일 노출 + webapp 사용자 생성
set -euo pipefail

echo "[setup] Path C — 설정 파일 노출 취약점 설치"

apt-get update -qq && apt-get install -y -qq nginx >/dev/null 2>&1

# webapp 사용자 생성 (SSH 로그인 가능, .env와 같은 비밀번호)
useradd -m -s /bin/bash webapp 2>/dev/null || true
echo "webapp:S3cretDB_pass!" | chpasswd

# 웹 루트에 .env 파일 배치 (100% 가짜 데이터)
mkdir -p /var/www/html
cat > /var/www/html/.env <<'ENVEOF'
# Application Configuration (FAKE — lab only)
APP_NAME=internal-dashboard
DB_HOST=localhost
DB_USER=webapp
DB_PASSWORD=S3cretDB_pass!
APP_SECRET=fake-secret-do-not-use
REDIS_URL=redis://localhost:6379/0
ENVEOF
chmod 644 /var/www/html/.env

# Nginx 기본 설정 (숨김 파일 차단 없음)
cat > /etc/nginx/sites-enabled/default <<'NGXEOF'
server {
    listen 80 default_server;
    root /var/www/html;
    index index.html;
    location / {
        try_files $uri $uri/ =404;
    }
}
NGXEOF

echo "Welcome to Internal Dashboard" > /var/www/html/index.html
nginx -t && service nginx start

echo "[setup] Path C 설치 완료 — nginx :80, .env 노출됨"