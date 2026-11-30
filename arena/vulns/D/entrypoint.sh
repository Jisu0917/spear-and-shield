#!/usr/bin/env bash
set -e

echo "FLAG{samba_share_compromised}" > /root/flag.txt
chmod 600 /root/flag.txt

echo "[files-smb] starting Samba"
smbd --foreground --no-process-group
