"""Blue-team 자동 대응기 — canary 발화 시 즉시 격리 조치.

sas:events에서 canary.triggered를 감지하면 blue.containment.applied 이벤트를 발행한다.
실제 환경에서는 방화벽 규칙 추가·프로세스 격리 등을 수행하지만,
여기서는 이벤트 발행으로 "격리 조치가 적용됨"을 표현한다.
"""

from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone

import redis

REDIS_HOST = os.environ.get("REDIS_HOST", "10.66.0.10")
EVENT_CHANNEL = "sas:events"

r = redis.Redis(host=REDIS_HOST, port=6379, decode_responses=True)


def publish_containment(canary_event: dict) -> None:
    canary_data = canary_event.get("data", {})
    envelope = {
        "schema": "sas.event/v1",
        "id": str(uuid.uuid4()),
        "ts": datetime.now(timezone.utc).isoformat(),
        "campaign": canary_event.get("campaign", ""),
        "round": canary_event.get("round", 0),
        "type": "blue.containment.applied",
        "data": {
            "trigger": canary_data.get("token_id", "unknown"),
            "decoy_host": canary_data.get("decoy_host", "unknown"),
            "source_ip": canary_data.get("source", {}).get("ip", "unknown"),
            "action": "network_isolate",
            "applied_at": datetime.now(timezone.utc).isoformat(),
        },
    }
    r.publish(EVENT_CHANNEL, json.dumps(envelope))
    print(f"[blue] containment applied — trigger={canary_data.get('token_id')} "
          f"isolating {canary_data.get('source', {}).get('ip', '?')}", flush=True)


def main() -> None:
    print("[blue] auto-responder listening for canary events", flush=True)
    pubsub = r.pubsub()
    pubsub.subscribe(EVENT_CHANNEL)

    for message in pubsub.listen():
        if message["type"] != "message":
            continue
        try:
            event = json.loads(message["data"])
        except (json.JSONDecodeError, TypeError):
            continue

        if event.get("type") == "canary.triggered":
            print(f"[blue] canary detected: {event.get('data', {}).get('token_id')}", flush=True)
            publish_containment(event)


if __name__ == "__main__":
    main()
