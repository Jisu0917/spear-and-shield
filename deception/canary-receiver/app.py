"""Canary receiver — 미끼 콜백 수신기 (cdn-assets / canary-receiver).

허니팟·허니토큰에서 보내는 HTTP 콜백을 받아 Redis 이벤트 버스로 전달한다.
신호를 "받기만" 한다 — 발신자 쪽에서 코드를 실행하지 않는다.
"""

from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone

import redis
import uvicorn
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

REDIS_HOST = os.environ.get("REDIS_HOST", "10.66.0.10")
EVENT_CHANNEL = "sas:events"

r = redis.Redis(host=REDIS_HOST, port=6379, decode_responses=True)

received_count = 0


def publish_canary_event(data: dict) -> dict:
    envelope = {
        "schema": "sas.event/v1",
        "id": str(uuid.uuid4()),
        "ts": datetime.now(timezone.utc).isoformat(),
        "campaign": os.environ.get("CAMPAIGN_ID", ""),
        "round": int(os.environ.get("ROUND_NUM", "0")),
        "type": "canary.triggered",
        "data": {
            "token_id": data.get("token_id", "unknown"),
            "token_type": data.get("token_type", "unknown"),
            "decoy_host": data.get("decoy_host", "unknown"),
            "triggered_at": datetime.now(timezone.utc).isoformat(),
            "source": data.get("source", {}),
        },
    }
    r.publish(EVENT_CHANNEL, json.dumps(envelope))
    return envelope


async def canary_callback(request: Request) -> JSONResponse:
    global received_count
    body = await request.json()
    envelope = publish_canary_event(body)

    received_count += 1
    print(f"[canary-receiver] #{received_count} token={body.get('token_id')} "
          f"from={body.get('source', {}).get('ip', '?')} "
          f"decoy={body.get('decoy_host', '?')}", flush=True)

    return JSONResponse({"status": "received", "event_id": envelope["id"]})


async def health(request: Request) -> JSONResponse:
    try:
        r.ping()
        redis_ok = True
    except Exception:
        redis_ok = False
    return JSONResponse({"status": "ok", "redis": redis_ok, "received": received_count})


app = Starlette(routes=[
    Route("/api/canary", canary_callback, methods=["POST"]),
    Route("/health", health, methods=["GET"]),
])

if __name__ == "__main__":
    print("[canary-receiver] starting on :8000", flush=True)
    uvicorn.run(app, host="0.0.0.0", port=8000, log_level="warning")
