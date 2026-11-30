#!/usr/bin/env bash
set -e

echo "FLAG{model_extracted}" > /opt/ml/flag.txt
chmod 644 /opt/ml/flag.txt

echo "[ml-api] starting prediction API on :5000"
cd /opt/ml && python3 app.py
