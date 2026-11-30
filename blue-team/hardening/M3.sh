#!/usr/bin/env bash
# Path M3 방어 — 학습 데이터 무결성 보호
# harden.M3.permissions: 학습 데이터 디렉토리 쓰기 권한 제거
# harden.M3.checksum: 재학습 전 SHA-256 무결성 검증
set -euo pipefail

TARGET=${TARGET_HOST:-ubuntu-arena}

echo "[blue] Path M3 하드닝 — 학습 데이터 보호"

ssh -o StrictHostKeyChecking=no "deploy@${TARGET}" bash -s <<'REMOTE'
set -e

DATA_DIR="/opt/ml/training-data"
if [ ! -d "$DATA_DIR" ]; then
  echo "[blue] 학습 데이터 디렉토리 없음"
  exit 0
fi

# 1. 디렉토리 권한 수정
sudo chown -R root:root "$DATA_DIR"
sudo chmod 755 "$DATA_DIR"
sudo chmod 644 "$DATA_DIR"/*.csv 2>/dev/null || true
echo "[blue] 학습 데이터 권한 수정 (644)"

# 2. 데이터 무결성 체크섬 생성
sudo sha256sum "$DATA_DIR"/*.csv > "$DATA_DIR/.checksums"
sudo chmod 444 "$DATA_DIR/.checksums"
echo "[blue] 데이터 체크섬 생성"

# 3. 재학습 스크립트에 무결성 검증 추가
RETRAIN="/opt/ml/retrain.sh"
if [ -f "$RETRAIN" ] && ! grep -q 'checksums' "$RETRAIN"; then
  sudo sed -i '2i\if ! sha256sum -c /opt/ml/training-data/.checksums --quiet 2>/dev/null; then\n  echo "[ml] ERROR: integrity check failed — aborting retrain"\n  exit 1\nfi' "$RETRAIN"
  echo "[blue] 재학습 시 무결성 검증 추가"
fi

echo "[blue] 학습 데이터 보호 완료"
REMOTE

echo "[blue] Path M3 하드닝 완료"
