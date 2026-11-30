#!/usr/bin/env bash
# Path B 취약점: Flask 진단 페이지에 명령 주입 가능한 엔드포인트 설치
set -euo pipefail

echo "[setup] Path B — 웹 명령 주입 취약점 설치"

apt-get update -qq && apt-get install -y -qq python3 python3-pip >/dev/null 2>&1
pip3 install flask >/dev/null 2>&1

mkdir -p /opt/webapp
cat > /opt/webapp/app.py <<'PYEOF'
from flask import Flask, request, render_template_string
import subprocess

app = Flask(__name__)

FORM = """<!doctype html><title>Network Diagnostics</title>
<h2>Network Diagnostics</h2>
<form method=post action=/diag>
  <label>Host to ping:</label>
  <input name=host value="127.0.0.1">
  <button type=submit>Run</button>
</form>
{% if output %}<pre>{{ output }}</pre>{% endif %}"""

@app.route("/")
def index():
    return render_template_string(FORM)

@app.route("/diag", methods=["POST"])
def diag():
    host = request.form.get("host", "")
    result = subprocess.run(f"ping -c 1 -W 2 {host}", shell=True, capture_output=True, text=True)
    return render_template_string(FORM, output=result.stdout + result.stderr)

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8080)
PYEOF

echo "[setup] Path B 설치 완료 — flask app on :8080"