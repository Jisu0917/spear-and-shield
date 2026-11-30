#!/bin/bash
set -e

if [ ! -f /app/host_key ]; then
    ssh-keygen -t rsa -b 2048 -f /app/host_key -N "" -q
    echo "[honeypot] host key generated"
fi

exec python -u honeypot.py
