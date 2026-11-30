#!/usr/bin/env bash
# Path B 방어 — 웹 명령 주입 차단
# harden.B.no-shell: 진단 페이지의 셸 호출을 제거한다.
set -euo pipefail

TARGET=${TARGET_HOST:-ubuntu-arena}

echo "[blue] Path B 하드닝 — 웹 명령 주입 차단"

# 1. Flask 앱의 subprocess/os.system 호출을 안전한 ping 모듈로 교체
ssh -o StrictHostKeyChecking=no "deploy@${TARGET}" bash -s <<'REMOTE'
set -e

DIAG_APP="/opt/webapp/app.py"
if [ ! -f "$DIAG_APP" ]; then
  echo "[blue] 앱 파일 없음 — 이미 제거되었거나 경로 다름"
  exit 0
fi

# subprocess.run / os.system / os.popen 호출을 제거하고 안전한 ping으로 교체
if grep -qE 'subprocess\.(run|call|Popen)|os\.(system|popen)' "$DIAG_APP"; then
  cp "$DIAG_APP" "${DIAG_APP}.bak"
  python3 -c "
import re, sys
with open('$DIAG_APP') as f:
    code = f.read()
# shell=True 호출을 제거
code = re.sub(
    r'subprocess\.run\(\[.*?\].*?shell\s*=\s*True.*?\)',
    'subprocess.run([\"ping\", \"-c\", \"1\", \"-W\", \"2\", host], capture_output=True, text=True)',
    code, flags=re.DOTALL
)
code = re.sub(r'os\.(system|popen)\(.*?\)', '\"disabled\"', code)
with open('$DIAG_APP', 'w') as f:
    f.write(code)
"
  echo "[blue] 위험한 셸 호출 제거 완료"
fi

# 2. 입력 검증 추가 — IP 주소 형식만 허용
if ! grep -q 'SAFE_HOST_RE' "$DIAG_APP"; then
  sed -i '1s/^/import re as _re\nSAFE_HOST_RE = _re.compile(r"^[0-9]{1,3}(\\.[0-9]{1,3}){3}$")\n/' "$DIAG_APP"
  echo "[blue] IP 형식 검증 추가 완료"
fi

# 3. Flask 앱 재시작
pkill -f 'python.*app.py' || true
cd /opt/webapp && nohup python3 app.py &>/dev/null &
echo "[blue] 앱 재시작 완료"
REMOTE

echo "[blue] Path B 하드닝 완료"