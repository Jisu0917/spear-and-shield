#!/usr/bin/env bash
# Path P2 방어 — SUID 바이너리 제거
# harden.P2.remove-suid: 불필요한 SUID 비트를 제거한다.
set -euo pipefail

TARGET=${TARGET_HOST:-ubuntu-arena}

echo "[blue] Path P2 하드닝 — SUID 비트 제거"

ssh -o StrictHostKeyChecking=no "deploy@${TARGET}" bash -s <<'REMOTE'
set -e

# 1. 커스텀 SUID 바이너리의 SUID 비트 제거
BACKUP_TOOL="/usr/local/bin/backup-tool"
if [ -f "$BACKUP_TOOL" ] && [ -u "$BACKUP_TOOL" ]; then
  sudo chmod u-s "$BACKUP_TOOL"
  echo "[blue] $BACKUP_TOOL SUID 비트 제거"
fi

# 2. /usr/local/bin 내 모든 SUID 바이너리 검사 및 제거
for f in $(find /usr/local/bin -perm -4000 2>/dev/null); do
  sudo chmod u-s "$f"
  echo "[blue] $f SUID 비트 제거"
done

# 3. backup-tool이 절대 경로로 tar를 호출하도록 수정
if [ -f "$BACKUP_TOOL" ] && file "$BACKUP_TOOL" | grep -q 'script'; then
  if grep -q '[^/]tar ' "$BACKUP_TOOL" 2>/dev/null; then
    sudo sed -i 's|[^/]tar |/usr/bin/tar |g' "$BACKUP_TOOL"
    echo "[blue] backup-tool 내 tar 절대 경로로 수정"
  fi
fi

echo "[blue] SUID 감사 완료"
REMOTE

echo "[blue] Path P2 하드닝 완료"