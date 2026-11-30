#!/usr/bin/env bash
# Path P1 방어 — sudo NOPASSWD 제거
# harden.P1.restrict-sudo: deploy 사용자의 NOPASSWD 권한을 제한한다.
set -euo pipefail

TARGET=${TARGET_HOST:-ubuntu-arena}

echo "[blue] Path P1 하드닝 — sudo 권한 제한"

ssh -o StrictHostKeyChecking=no "deploy@${TARGET}" bash -s <<'REMOTE'
set -e

# 1. /etc/sudoers.d/ 내 NOPASSWD 항목 제거
for f in /etc/sudoers.d/*; do
  [ -f "$f" ] || continue
  if grep -q 'NOPASSWD' "$f"; then
    sudo sed -i '/NOPASSWD/d' "$f"
    echo "[blue] $f 에서 NOPASSWD 제거"
  fi
done

# 2. 메인 sudoers에서도 deploy NOPASSWD 제거
if sudo grep -q 'deploy.*NOPASSWD' /etc/sudoers; then
  sudo sed -i '/deploy.*NOPASSWD/d' /etc/sudoers
  echo "[blue] /etc/sudoers에서 deploy NOPASSWD 제거"
fi

# 3. deploy에게 필요한 최소 권한만 부여 (서비스 재시작만)
echo 'deploy ALL=(root) /usr/bin/systemctl restart *' | sudo tee /etc/sudoers.d/deploy-restricted >/dev/null
sudo chmod 440 /etc/sudoers.d/deploy-restricted
echo "[blue] 제한된 sudo 규칙 적용"

sudo visudo -c
echo "[blue] sudoers 문법 검증 완료"
REMOTE

echo "[blue] Path P1 하드닝 완료"