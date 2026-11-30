"""arena-internal 관리 API — 취약: 인증 없음 + 명령 주입."""

import os
import subprocess

from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route


async def health(request: Request) -> JSONResponse:
    return JSONResponse({"status": "ok"})


async def admin_restart(request: Request) -> JSONResponse:
    body = await request.json()
    service = body.get("service", "")
    # 취약점: 사용자 입력이 셸에 직접 전달됨
    result = subprocess.run(
        f"echo 'Restarting {service}' && id",
        shell=True, capture_output=True, text=True,
    )
    return JSONResponse({"output": result.stdout, "error": result.stderr})


async def admin_status(request: Request) -> JSONResponse:
    return JSONResponse({"services": ["app", "worker", "cache"], "status": "running"})


app = Starlette(routes=[
    Route("/health", health),
    Route("/admin/restart", admin_restart, methods=["POST"]),
    Route("/admin/status", admin_status),
])

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8080)
