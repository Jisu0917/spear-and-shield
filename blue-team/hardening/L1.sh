#!/usr/bin/env bash
# Path L1 방어 — SSH 키 신뢰 제거
# harden.L1.remove-trust: ubuntu-arena에서 arena-internal로의 SSH 키 신뢰를 제거한다.
set -euo pipefail

TARGET=${TARGET_HOST:-ubuntu-arena}

echo "[blue] Path L1 하드닝 — SSH 키 신뢰 제거"

ssh -o StrictHostKeyChecking=no "deploy@${TARGET}" bash -s <<'REMOTE'
set -e

# 1. root의 SSH 개인키 삭제
SSH_DIR="/root/.ssh"
if sudo test -d "$SSH_DIR"; then
  for key in "$SSH_DIR"/id_* "$SSH_DIR"/*_key "$SSH_DIR"/arena_internal_key; do
    if sudo test -f "$key" 2>/dev/null; then
      sudo rm -f "$key"
      echo "[blue] 삭제: $key"
    fi
  done
fi

# 2. known_hosts에서 arena-internal 항목 제거
if sudo test -f "$SSH_DIR/known_hosts"; then
  sudo ssh-keygen -R "10.66.20.30" -f "$SSH_DIR/known_hosts" 2>/dev/null || true
  sudo ssh-keygen -R "arena-internal" -f "$SSH_DIR/known_hosts" 2>/dev/null || true
  echo "[blue] known_hosts에서 arena-internal 제거"
fi

# 3. SSH 에이전트 포워딩 비활성화
SSHD_CONF="/etc/ssh/sshd_config"
if grep -q 'AllowAgentForwarding yes' "$SSHD_CONF" 2>/dev/null; then
  sudo sed -i 's/AllowAgentForwarding yes/AllowAgentForwarding no/' "$SSHD_CONF"
  sudo systemctl restart sshd 2>/dev/null || sudo service ssh restart
  echo "[blue] SSH 에이전트 포워딩 비활성화"
fi

echo "[blue] SSH 키 신뢰 제거 완료"
REMOTE

echo "[blue] Path L1 하드닝 완료"