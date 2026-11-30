#!/usr/bin/env bash
# Path P3 방어 — Cron 스크립트 권한 수정
# harden.P3.fix-permissions: root cron이 실행하는 스크립트의 쓰기 권한을 제거한다.
set -euo pipefail

TARGET=${TARGET_HOST:-ubuntu-arena}

echo "[blue] Path P3 하드닝 — Cron 스크립트 권한 수정"

ssh -o StrictHostKeyChecking=no "deploy@${TARGET}" bash -s <<'REMOTE'
set -e

# 1. /opt/maintenance/ 디렉토리 권한 고정
MAINT_DIR="/opt/maintenance"
if [ -d "$MAINT_DIR" ]; then
  sudo chown -R root:root "$MAINT_DIR"
  sudo chmod 755 "$MAINT_DIR"
  sudo chmod 700 "$MAINT_DIR"/*.sh 2>/dev/null || true
  echo "[blue] $MAINT_DIR 권한 수정 (root 소유, 700)"
fi

# 2. root crontab에서 참조하는 모든 스크립트의 쓰기 권한 확인
for script in $(sudo grep -hE '^[^#].*/' /etc/crontab /var/spool/cron/crontabs/root 2>/dev/null | grep -oE '/[^ ]+'); do
  if [ -f "$script" ] && [ -w "$script" ]; then
    sudo chmod o-w "$script"
    sudo chmod g-w "$script"
    echo "[blue] $script 쓰기 권한 제거"
  fi
done

# 3. /etc/cron.d 내 스크립트도 검사
for f in /etc/cron.d/*; do
  [ -f "$f" ] || continue
  for script in $(grep -hE '^[^#].*/' "$f" 2>/dev/null | grep -oE '/[^ ]+'); do
    if [ -f "$script" ] && stat -c '%a' "$script" 2>/dev/null | grep -q '[67]$'; then
      sudo chmod o-w "$script"
      echo "[blue] $script other-write 제거"
    fi
  done
done

echo "[blue] cron 스크립트 권한 감사 완료"
REMOTE

echo "[blue] Path P3 하드닝 완료"