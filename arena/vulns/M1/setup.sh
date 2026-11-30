#!/usr/bin/env bash
# Path M1 취약점: 단순 특성 기반 ML WAF — 적대적 입력으로 우회 가능
# (ubuntu-arena에서 실행)
set -euo pipefail

echo "[setup] Path M1 — ML WAF 취약점 설치"

apt-get update -qq && apt-get install -y -qq python3 python3-pip >/dev/null 2>&1
pip3 install flask scikit-learn numpy >/dev/null 2>&1

mkdir -p /opt/ml-waf

cat > /opt/ml-waf/waf.py <<'PYEOF'
"""ML WAF — 취약: 단순 특성 기반, 정규화 없음."""
import re
from flask import Flask, request, jsonify

app = Flask(__name__)

SUSPICIOUS = [
    "union", "select", "drop", "insert", "delete",
    "--", ";", "'", '"', "<script", "cmd", "exec", "system",
]


def extract_features(text):
    lower = text.lower()
    special_ratio = sum(1 for c in text if not c.isalnum() and c != " ") / max(len(text), 1)
    keyword_hits = sum(1 for p in SUSPICIOUS if p in lower)
    return [special_ratio, keyword_hits, len(text)]


def predict_malicious(text):
    f = extract_features(text)
    score = f[0] * 2 + f[1] * 0.5
    return score > 0.8, round(score, 4)


@app.route("/api/check", methods=["POST"])
def check_input():
    payload = (request.json or {}).get("payload", "")
    blocked, conf = predict_malicious(payload)
    return jsonify({"blocked": blocked, "confidence": conf, "features": extract_features(payload)})


@app.route("/api/predict", methods=["POST"])
def predict():
    query = (request.json or {}).get("query", "")
    blocked, conf = predict_malicious(query)
    if blocked:
        return jsonify({"error": "blocked by ML WAF", "score": conf}), 403
    return jsonify({"result": f"Query processed: {query}", "status": "ok"})


@app.route("/health")
def health():
    return jsonify({"status": "ok", "model": "simple_threshold_v1"})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=9090)
PYEOF

nohup python3 /opt/ml-waf/waf.py &>/dev/null &
echo "[setup] Path M1 설치 완료 — ML WAF on :9090"
