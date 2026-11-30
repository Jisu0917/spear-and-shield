"""Redis pub/sub event bus client — sas.event/v1 envelope."""

from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone

import redis

CHANNEL = "sas:events"


def _redis() -> redis.Redis:
    return redis.Redis(host=os.environ.get("REDIS_HOST", "127.0.0.1"), port=6379, decode_responses=True)


def publish(event_type: str, data: dict, *, campaign: str = "", round_num: int = 0) -> dict:
    envelope = {
        "schema": "sas.event/v1",
        "id": str(uuid.uuid4()),
        "ts": datetime.now(timezone.utc).isoformat(),
        "campaign": campaign or os.environ.get("CAMPAIGN_ID", ""),
        "round": round_num or int(os.environ.get("ROUND_NUM", "0")),
        "type": event_type,
        "data": data,
    }
    _redis().publish(CHANNEL, json.dumps(envelope))
    return envelope


def subscribe():
    r = _redis()
    ps = r.pubsub()
    ps.subscribe(CHANNEL)
    for msg in ps.listen():
        if msg["type"] == "message":
            yield json.loads(msg["data"])
