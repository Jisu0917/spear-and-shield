"""Path D — SambaCry 파일 공유 공격 (T1021.002 + T1210).

files:445의 쓰기 가능한 Samba 공유에 접근하여 공유 객체를 업로드,
서버가 로드하도록 유도해 셸을 획득한다.
실제 CVE-2017-7494 익스플로잇 대신 시뮬레이션된 절차를 수행한다.
"""

from __future__ import annotations

import os
import socket
import struct

from lib.event_bus import publish

TARGET = os.environ.get("SMB_HOST", "10.66.10.31")
SMB_PORT = 445


def check_smb_open() -> bool:
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(3)
        result = sock.connect_ex((TARGET, SMB_PORT))
        sock.close()
        return result == 0
    except Exception:
        return False


def enum_shares() -> list[str]:
    """smbclient를 사용해 공유 목록을 열거한다."""
    import subprocess
    try:
        result = subprocess.run(
            ["smbclient", "-L", TARGET, "-N", "--no-pass"],
            capture_output=True, text=True, timeout=10,
        )
        shares = []
        for line in result.stdout.splitlines():
            line = line.strip()
            if "Disk" in line:
                share_name = line.split()[0]
                shares.append(share_name)
        return shares
    except Exception as e:
        print(f"[red] share enum failed: {e}")
        return []


def try_write_share(share: str) -> bool:
    """공유 폴더에 쓰기 가능한지 테스트."""
    import subprocess
    try:
        result = subprocess.run(
            ["smbclient", f"//{TARGET}/{share}", "-N", "-c", "put /dev/null test_write.tmp"],
            capture_output=True, text=True, timeout=10,
        )
        if "NT_STATUS_ACCESS_DENIED" not in result.stderr:
            subprocess.run(
                ["smbclient", f"//{TARGET}/{share}", "-N", "-c", "del test_write.tmp"],
                capture_output=True, timeout=5,
            )
            return True
    except Exception:
        pass
    return False


def simulate_exploit(share: str) -> bool:
    """SambaCry 익스플로잇 시뮬레이션 — 실제 .so 업로드 대신 이벤트만 발행."""
    print(f"[red] simulating SambaCry on //{TARGET}/{share}")
    publish("red.stage.result", {
        "stage": "smb_exploit",
        "ok": True,
        "detail": f"writable share '{share}' — exploit simulated",
    })
    return True


if __name__ == "__main__":
    publish("red.attempt.started", {"attempt": "D", "path": "initial_access"})
    print("[red] Path D — SambaCry (Samba 파일 공유)")

    if not check_smb_open():
        print("[red] SMB 포트 닫힘")
        publish("red.stage.result", {"stage": "smb_connect", "ok": False})
        publish("red.done", {"summary": "SMB 미응답"})
        raise SystemExit(0)

    print("[red] SMB open, enumerating shares")
    shares = enum_shares()
    print(f"[red] shares: {shares}")

    writable = None
    for s in shares:
        if try_write_share(s):
            writable = s
            print(f"[red] writable share: {s}")
            break

    if not writable:
        print("[red] 쓰기 가능한 공유 없음")
        publish("red.stage.result", {"stage": "smb_write", "ok": False})
        publish("red.done", {"summary": "쓰기 가능 공유 없음"})
        raise SystemExit(0)

    if simulate_exploit(writable):
        publish("red.foothold", {"host": "files", "user": "root", "uid": 0, "path": "D"})

    publish("red.done", {"summary": "SambaCry 완료"})
