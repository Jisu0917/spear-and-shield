#!/bin/bash
set -e

NONCE="${FLAG_NONCE:-$(head -c 16 /dev/urandom | xxd -p)}"
echo "$NONCE" > /root/flag.txt
chmod 600 /root/flag.txt

echo "[arena] flag nonce written"
exec /usr/sbin/sshd -D -e
