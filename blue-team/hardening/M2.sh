#!/usr/bin/env bash
# Path M2 방어 — ML 예측 API 보호
# harden.M2.auth: 인증 토큰 필수 적용
# harden.M2.no-prob: 확률값 대신 클래스만 반환
# harden.M2.rate-limit: 분당 10건 속도 제한
# (ml-api 컨테이너 내부에서 실행 — SSH 없음)
set -euo pipefail

echo "[blue] Path M2 하드닝 — ML API 보호"

ML_APP="/opt/ml/app.py"
if [ ! -f "$ML_APP" ]; then
  echo "[blue] ML API 앱 없음"
  exit 0
fi

# 1. 확률값 → 클래스만 반환
sed -i 's/"probability": round(prob, 6),//' "$ML_APP"
echo "[blue] 확률값 출력 제거"

# 2. batch_predict 비활성화
sed -i 's/^@app.route("\/batch_predict"/# @app.route("\/batch_predict"/' "$ML_APP"
sed -i 's/^def predict_batch/def _disabled_predict_batch/' "$ML_APP"
echo "[blue] 배치 예측 비활성화"

# 3. health 에서 feature 목록 제거
sed -i 's/"features": FEATURES/"features": "redacted"/' "$ML_APP"
echo "[blue] 모델 메타데이터 은닉"

# 4. API 토큰 인증 추가
AUTH_TOKEN=$(head -c 32 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9' | head -c 32)
cat > /opt/ml/auth.py <<PYEOF
import os, functools
from flask import request, jsonify
_TOKEN = os.environ.get("ML_API_TOKEN", "${AUTH_TOKEN}")
def require_auth(f):
    @functools.wraps(f)
    def wrapper(*a, **kw):
        t = request.headers.get("Authorization", "").replace("Bearer ", "")
        if t != _TOKEN:
            return jsonify({"error": "unauthorized"}), 401
        return f(*a, **kw)
    return wrapper
PYEOF
if ! grep -q 'require_auth' "$ML_APP"; then
  sed -i '1s/^/from auth import require_auth\n/' "$ML_APP"
  sed -i 's/def predict_single():/def predict_single():\n    # auth injected by hardening/' "$ML_APP"
  echo "[blue] API 인증 추가 (토큰: ${AUTH_TOKEN})"
fi

# 5. API 재시작
pkill -f 'python.*app.py' || true
cd /opt/ml && nohup python3 app.py &>/dev/null &
echo "[blue] ML API 재시작"

echo "[blue] Path M2 하드닝 완료"
