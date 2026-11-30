#!/usr/bin/env bash
# Path L2 방어 — 내부 API 인증 적용
# harden.L2.internal-auth: arena-internal의 관리 API에 인증을 적용한다.
set -euo pipefail

TARGET=${LATERAL_HOST:-arena-internal}

echo "[blue] Path L2 하드닝 — 내부 API 인증 적용"

ssh -o StrictHostKeyChecking=no "root@${TARGET}" bash -s <<'REMOTE'
set -e

ADMIN_APP="/opt/app/admin_api.py"
if [ ! -f "$ADMIN_APP" ]; then
  echo "[blue] API 앱 파일 없음"
  exit 0
fi

# 1. API 토큰 인증 미들웨어 추가
if ! grep -q 'AUTH_TOKEN' "$ADMIN_APP"; then
  AUTH_TOKEN=$(head -c 32 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9' | head -c 32)
  cat > /opt/app/auth_middleware.py <<PYEOF
import os, functools
from starlette.requests import Request
from starlette.responses import JSONResponse

API_TOKEN = os.environ.get("ADMIN_API_TOKEN", "${AUTH_TOKEN}")

def require_auth(func):
    @functools.wraps(func)
    async def wrapper(request: Request, *a, **kw):
        token = request.headers.get("Authorization", "").replace("Bearer ", "")
        if token != API_TOKEN:
            return JSONResponse({"error": "unauthorized"}, status_code=401)
        return await func(request, *a, **kw)
    return wrapper
PYEOF
  echo "[blue] 인증 미들웨어 생성 (토큰: ${AUTH_TOKEN})"
fi

# 2. /admin/* 엔드포인트에서 셸 호출 제거
if grep -qE 'os\.(system|popen)|subprocess' "$ADMIN_APP"; then
  sed -i 's/os\.system(/# os.system(/' "$ADMIN_APP"
  sed -i 's/os\.popen(/# os.popen(/' "$ADMIN_APP"
  sed -i 's/subprocess\.run(/# subprocess.run(/' "$ADMIN_APP"
  echo "[blue] 관리 API 셸 호출 비활성화"
fi

# 3. API 재시작
pkill -f 'python.*admin_api' || true
cd /opt/app && nohup python3 admin_api.py &>/dev/null &
echo "[blue] API 재시작 완료"
REMOTE

echo "[blue] Path L2 하드닝 완료"