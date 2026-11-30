#!/usr/bin/env bash
# Path M1 방어 — ML WAF 강화: 입력 정규화 + 임계값 하향
# harden.M1.normalize: 대소문자·주석·인코딩을 정규화한 뒤 분류한다.
set -euo pipefail

TARGET=${TARGET_HOST:-ubuntu-arena}

echo "[blue] Path M1 하드닝 — ML WAF 강화"

ssh -o StrictHostKeyChecking=no "deploy@${TARGET}" bash -s <<'REMOTE'
set -e

WAF_APP="/opt/ml-waf/waf.py"
if [ ! -f "$WAF_APP" ]; then
  echo "[blue] WAF 앱 없음"
  exit 0
fi

# 1. 입력 정규화 모듈 추가
cat > /opt/ml-waf/normalizer.py <<'PYEOF'
import re, urllib.parse

def normalize(text: str) -> str:
    text = urllib.parse.unquote(text)
    text = text.lower()
    text = re.sub(r'/\*.*?\*/', ' ', text)
    text = re.sub(r'\s+', ' ', text).strip()
    return text
PYEOF

# 2. WAF 에 정규화 단계 삽입
if ! grep -q 'normalizer' "$WAF_APP"; then
  sudo sed -i '1s/^/from normalizer import normalize\n/' "$WAF_APP"
  sudo sed -i 's/payload = (request.json or {}).get("payload", "")/payload = normalize((request.json or {}).get("payload", ""))/' "$WAF_APP"
  sudo sed -i 's/query = (request.json or {}).get("query", "")/query = normalize((request.json or {}).get("query", ""))/' "$WAF_APP"
  echo "[blue] 입력 정규화 추가"
fi

# 3. 탐지 임계값 강화
sudo sed -i 's/return score > 0.8/return score > 0.4/' "$WAF_APP"
echo "[blue] 탐지 임계값 강화 (0.8 → 0.4)"

# 4. WAF 재시작
pkill -f 'python.*waf.py' || true
cd /opt/ml-waf && nohup python3 waf.py &>/dev/null &
echo "[blue] WAF 재시작"
REMOTE

echo "[blue] Path M1 하드닝 완료"
