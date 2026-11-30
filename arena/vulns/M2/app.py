"""ML 예측 API — 취약: 인증 없음 · 확률값 노출 · 속도 제한 없음."""

import numpy as np
from flask import Flask, request, jsonify

app = Flask(__name__)

WEIGHTS = np.array([0.3, 0.25, -0.15, 0.2, -0.1])
BIAS = -0.5
FEATURES = ["income", "credit_score", "debt_ratio", "employment_years", "num_inquiries"]


def _sigmoid(x: float) -> float:
    return float(1.0 / (1.0 + np.exp(-np.clip(x, -500, 500))))


def _predict(vals: list[float]) -> float:
    return _sigmoid(np.dot(WEIGHTS, np.array(vals, dtype=float)) + BIAS)


@app.route("/health")
def health():
    return jsonify({"status": "ok", "model": "loan_approval_v1", "features": FEATURES})


@app.route("/predict", methods=["POST"])
def predict_single():
    data = request.json or {}
    vals = [float(data.get(f, 0.0)) for f in FEATURES]
    prob = _predict(vals)
    return jsonify({
        "approved": prob > 0.5,
        "probability": round(prob, 6),
        "features_used": FEATURES,
        "model_version": "v1.2.3",
    })


@app.route("/batch_predict", methods=["POST"])
def predict_batch():
    samples = (request.json or {}).get("samples", [])
    results = []
    for s in samples:
        vals = [float(s.get(f, 0.0)) for f in FEATURES]
        prob = _predict(vals)
        results.append({"approved": prob > 0.5, "probability": round(prob, 6)})
    return jsonify({"results": results, "count": len(results)})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
