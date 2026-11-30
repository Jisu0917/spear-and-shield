#!/usr/bin/env bash
# Path M3 취약점: world-writable 학습 데이터 + 무결성 검증 없는 재학습 파이프라인
# (ubuntu-arena에서 실행)
set -euo pipefail

echo "[setup] Path M3 — 학습 데이터 오염 취약점 설치"

mkdir -p /opt/ml/training-data

cat > /opt/ml/training-data/samples.csv <<'CSV'
income,credit_score,debt_ratio,employment_years,num_inquiries,approved
50000,720,0.3,5,1,1
30000,580,0.6,2,4,0
75000,750,0.2,8,0,1
25000,550,0.7,1,5,0
60000,700,0.35,6,2,1
40000,620,0.5,3,3,0
CSV

chmod 777 /opt/ml/training-data
chmod 666 /opt/ml/training-data/samples.csv

cat > /opt/ml/retrain.sh <<'SCRIPT'
#!/bin/bash
echo "[ml] Retraining from /opt/ml/training-data/ at $(date)"
wc -l /opt/ml/training-data/*.csv
echo "[ml] Retrain complete"
SCRIPT
chmod 755 /opt/ml/retrain.sh

(crontab -l 2>/dev/null; echo "*/2 * * * * /opt/ml/retrain.sh >> /var/log/ml-retrain.log 2>&1") | sort -u | crontab -
service cron start 2>/dev/null || true

echo "FLAG{training_data_poisoned}" > /root/flag.txt
chmod 600 /root/flag.txt

echo "[setup] Path M3 설치 완료 — world-writable training data"
