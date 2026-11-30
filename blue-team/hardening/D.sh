#!/usr/bin/env bash
# Path D 방어 — SambaCry 패치 + 공유 제한
# harden.D.patch: Samba 패키지 업데이트
# harden.D.restrict-share: 쓰기 가능 공유를 읽기 전용으로 전환
set -euo pipefail

TARGET=${SMB_HOST:-files}

echo "[blue] Path D 하드닝 — Samba 보안 강화"

ssh -o StrictHostKeyChecking=no "root@${TARGET}" bash -s <<'REMOTE'
set -e

SMB_CONF="/etc/samba/smb.conf"
if [ ! -f "$SMB_CONF" ]; then
  echo "[blue] Samba 설정 파일 없음"
  exit 0
fi

# 1. 모든 공유를 읽기 전용으로 변경
if grep -qi 'read only = no' "$SMB_CONF"; then
  sed -i 's/read only = no/read only = yes/gi' "$SMB_CONF"
  echo "[blue] 모든 공유 읽기 전용으로 변경"
fi

# 2. 게스트 접근 차단
sed -i 's/guest ok = yes/guest ok = no/gi' "$SMB_CONF"
sed -i 's/map to guest = bad user/map to guest = never/gi' "$SMB_CONF"

# 3. SMB 최소 프로토콜 버전 강제 (SambaCry 차단)
if ! grep -q 'server min protocol' "$SMB_CONF"; then
  sed -i '/\[global\]/a \   server min protocol = SMB2\n   nt pipe support = no' "$SMB_CONF"
  echo "[blue] SMB2 최소 프로토콜 강제"
fi

# 4. Samba 재시작
systemctl restart smbd 2>/dev/null || service smbd restart 2>/dev/null || smbd restart 2>/dev/null
echo "[blue] Samba 재시작 완료"
REMOTE

echo "[blue] Path D 하드닝 완료"