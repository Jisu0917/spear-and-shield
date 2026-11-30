#!/usr/bin/env bash
# Path L1 취약점: ubuntu-arena root에 arena-internal 접속용 SSH 키 배치
# (ubuntu-arena에서 실행)
set -euo pipefail

echo "[setup] Path L1 — SSH 키 신뢰 설치 (ubuntu-arena 측)"

mkdir -p /root/.ssh
chmod 700 /root/.ssh

# arena-internal ops 사용자 접속용 ED25519 키 생성
if [ ! -f /root/.ssh/arena_internal_key ]; then
  ssh-keygen -t ed25519 -f /root/.ssh/arena_internal_key -N "" -C "arena-root-to-internal"
  echo "[setup] SSH 키 생성 완료"
fi

# public key를 arena-internal에 배포할 수 있도록 export
cp /root/.ssh/arena_internal_key.pub /tmp/arena_internal_key.pub
chmod 644 /tmp/arena_internal_key.pub

echo "[setup] Path L1 설치 완료 — /root/.ssh/arena_internal_key"