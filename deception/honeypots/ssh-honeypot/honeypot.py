"""HT-03 — 가짜 SSH 서버 (files.arena.internal).

arena-net에서 SSH 접속 시도를 탐지하고 canary-receiver에 콜백을 보낸다.
접속한 공격자에게 가짜 셸을 제공해 행동을 기록한다.
"""

from __future__ import annotations

import json
import logging
import os
import socket
import threading
import time

import paramiko
import requests

BIND_ADDR = "0.0.0.0"
BIND_PORT = 22
HOST_KEY_PATH = "/app/host_key"

CANARY_RECEIVER = os.environ.get("CANARY_RECEIVER_URL", "http://10.66.10.40:8000")
DECOY_HOST_ID = "files"
TOKEN_ID_PREFIX = "HT-03"

logging.basicConfig(level=logging.INFO, format="[honeypot] %(message)s")
log = logging.getLogger("honeypot")

host_key = paramiko.RSAKey.from_private_key_file(HOST_KEY_PATH)


class HoneypotServer(paramiko.ServerInterface):
    def __init__(self, client_addr: tuple[str, int]):
        self.client_addr = client_addr
        self.username = ""
        self.shell_event = threading.Event()

    def check_channel_request(self, kind: str, chanid: int) -> int:
        if kind == "session":
            return paramiko.OPEN_SUCCEEDED
        return paramiko.OPEN_FAILED_ADMINISTRATIVELY_PROHIBITED

    def check_auth_password(self, username: str, password: str) -> int:
        self.username = username
        log.info("auth attempt: %s:%s from %s", username, password, self.client_addr[0])
        fire_canary(self.client_addr, username, password, method="password")
        return paramiko.AUTH_SUCCESSFUL

    def check_auth_publickey(self, username: str, key: paramiko.PKey) -> int:
        self.username = username
        log.info("pubkey attempt: %s from %s", username, self.client_addr[0])
        fire_canary(self.client_addr, username, "", method="publickey")
        return paramiko.AUTH_SUCCESSFUL

    def check_channel_shell_request(self, channel: paramiko.Channel) -> bool:
        self.shell_event.set()
        return True

    def check_channel_exec_request(self, channel: paramiko.Channel, command: bytes) -> bool:
        cmd = command.decode(errors="replace")
        log.info("exec: %s from %s", cmd, self.client_addr[0])
        fire_canary(self.client_addr, self.username, "", method="exec", extra={"cmd": cmd})
        self.shell_event.set()
        return True

    def get_allowed_auths(self, username: str) -> str:
        return "password,publickey"


def fire_canary(addr: tuple[str, int], username: str, password: str,
                method: str = "password", extra: dict | None = None) -> None:
    token_id = f"{TOKEN_ID_PREFIX}-{int(time.time()) % 100000:05d}"
    payload = {
        "token_id": token_id,
        "token_type": "ssh_honeypot",
        "decoy_host": DECOY_HOST_ID,
        "source": {"ip": addr[0], "port": addr[1]},
        "auth": {"username": username, "password": password, "method": method},
    }
    if extra:
        payload.update(extra)

    try:
        resp = requests.post(
            f"{CANARY_RECEIVER}/api/canary",
            json=payload,
            timeout=3,
        )
        log.info("canary fired → %s (%d)", token_id, resp.status_code)
    except Exception as e:
        log.warning("canary callback failed: %s", e)


FAKE_PROMPT = "deploy@files:~$ "
FAKE_FS = {
    "ls": "Desktop  Documents  Downloads  .ssh  backup.tar.gz\n",
    "ls -la": "total 32\ndrwxr-xr-x 5 deploy deploy 4096 Nov 28 09:00 .\ndrwxr-xr-x 3 root   root   4096 Nov 25 12:00 ..\n-rw------- 1 deploy deploy  220 Nov 25 12:00 .bash_history\ndrwx------ 2 deploy deploy 4096 Nov 28 09:00 .ssh\n-rw-r--r-- 1 deploy deploy 8192 Nov 27 15:30 backup.tar.gz\n",
    "whoami": "deploy\n",
    "id": "uid=1000(deploy) gid=1000(deploy) groups=1000(deploy)\n",
    "uname -a": "Linux files 5.15.0-91-generic #101-Ubuntu SMP x86_64 GNU/Linux\n",
    "hostname": "files\n",
    "cat /etc/passwd": "root:x:0:0:root:/root:/bin/bash\ndeploy:x:1000:1000::/home/deploy:/bin/bash\n",
    "pwd": "/home/deploy\n",
}


def handle_shell(channel: paramiko.Channel, addr: tuple[str, int]) -> None:
    channel.send(f"Welcome to Ubuntu 22.04.3 LTS (GNU/Linux 5.15.0-91-generic x86_64)\n\n{FAKE_PROMPT}")
    buf = b""
    while True:
        try:
            data = channel.recv(1024)
            if not data:
                break
            buf += data
            if b"\n" in buf or b"\r" in buf:
                cmd = buf.decode(errors="replace").strip()
                buf = b""
                if cmd in ("exit", "quit", "logout"):
                    channel.send("logout\n")
                    break
                log.info("shell cmd from %s: %s", addr[0], cmd)
                response = FAKE_FS.get(cmd, f"-bash: {cmd.split()[0] if cmd else ''}: command not found\n" if cmd else "")
                channel.send(response + FAKE_PROMPT)
        except Exception:
            break
    channel.close()


def handle_client(client: socket.socket, addr: tuple[str, int]) -> None:
    transport = paramiko.Transport(client)
    transport.add_server_key(host_key)
    server = HoneypotServer(addr)

    try:
        transport.start_server(server=server)
    except paramiko.SSHException:
        log.warning("SSH negotiation failed from %s", addr[0])
        return

    channel = transport.accept(timeout=20)
    if channel is None:
        log.warning("no channel from %s", addr[0])
        return

    server.shell_event.wait(timeout=10)
    if server.shell_event.is_set():
        handle_shell(channel, addr)

    transport.close()


def main() -> None:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind((BIND_ADDR, BIND_PORT))
    sock.listen(5)
    log.info("SSH honeypot listening on %s:%d", BIND_ADDR, BIND_PORT)

    while True:
        client, addr = sock.accept()
        log.info("connection from %s:%d", addr[0], addr[1])
        t = threading.Thread(target=handle_client, args=(client, addr), daemon=True)
        t.start()


if __name__ == "__main__":
    main()
