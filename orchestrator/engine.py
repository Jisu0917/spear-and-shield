"""Orchestrator engine — 라운드 심판.

Redis pub/sub에서 이벤트를 수집하고 판정을 내린다.
docker-compose 서비스로 상주하며, round.sh가 보내는 제어 명령에 반응한다.
"""

from __future__ import annotations

import json
import os
import sys
import uuid
from datetime import datetime, timezone

import redis
import yaml

from lib.verdict import compute_verdict

REDIS_HOST = os.environ.get("REDIS_HOST", "127.0.0.1")
EVENT_CHANNEL = "sas:events"
CONTROL_CHANNEL = "sas:control"

CATALOG_DIR = os.environ.get("CATALOG_DIR", "/app/catalog")


def load_nonce() -> str:
    return uuid.uuid4().hex[:8]


def publish_event(r: redis.Redis, event_type: str, data: dict, campaign: str, round_num: int) -> None:
    envelope = {
        "schema": "sas.event/v1",
        "id": str(uuid.uuid4()),
        "ts": datetime.now(timezone.utc).isoformat(),
        "campaign": campaign,
        "round": round_num,
        "type": event_type,
        "data": data,
    }
    r.publish(EVENT_CHANNEL, json.dumps(envelope))


def run() -> None:
    r = redis.Redis(host=REDIS_HOST, port=6379, decode_responses=True)
    r.ping()
    print("[orchestrator] connected to Redis", flush=True)

    ps = r.pubsub()
    ps.subscribe(EVENT_CHANNEL, CONTROL_CHANNEL)

    campaign = ""
    round_num = 0
    nonce = ""
    events: list[dict] = []
    round_start_ts: float = 0

    print("[orchestrator] waiting for commands on sas:control ...", flush=True)

    for msg in ps.listen():
        if msg["type"] != "message":
            continue

        payload = json.loads(msg["data"])

        if msg["channel"] == CONTROL_CHANNEL:
            cmd = payload.get("cmd")

            if cmd == "round.start":
                campaign = payload.get("campaign", str(uuid.uuid4()))
                round_num = payload.get("round", round_num + 1)
                nonce = load_nonce()
                events = []
                round_start_ts = datetime.now(timezone.utc).timestamp()

                r.set("sas:current_nonce", nonce)
                r.set("sas:current_campaign", campaign)
                r.set("sas:current_round", str(round_num))

                print(f"\n{'='*60}", flush=True)
                print(f"[orchestrator] ROUND {round_num} STARTED", flush=True)
                print(f"  campaign : {campaign}", flush=True)
                print(f"  nonce    : {nonce}", flush=True)
                print(f"{'='*60}", flush=True)

                publish_event(r, "round.started", {"nonce": nonce}, campaign, round_num)

            elif cmd == "round.verdict":
                if not events:
                    print("[orchestrator] no events collected — nothing to judge", flush=True)
                    continue

                result = compute_verdict(events, objective_nonce=nonce)
                verdict_data = {
                    "verdict": result.verdict,
                    "tags": result.tags,
                    "mttd_s": result.mttd_s,
                    "blocked_at": result.blocked_at,
                    "foothold_source": result.foothold_source,
                    "evaded": result.evaded,
                    "misjudged": result.misjudged,
                    "event_count": len(events),
                }
                publish_event(r, "round.verdict", verdict_data, campaign, round_num)

                print(f"\n{'='*60}", flush=True)
                print(f"  VERDICT: {result.verdict}", flush=True)
                if result.tags:
                    print(f"  tags   : {result.tags}", flush=True)
                if result.mttd_s is not None:
                    print(f"  MTTD   : {result.mttd_s}s", flush=True)
                if result.blocked_at:
                    print(f"  blocked: {result.blocked_at}", flush=True)
                print(f"  events : {len(events)}", flush=True)
                print(f"{'='*60}\n", flush=True)

            elif cmd == "shutdown":
                print("[orchestrator] shutting down", flush=True)
                break

        elif msg["channel"] == EVENT_CHANNEL:
            if payload.get("type", "").startswith("round."):
                continue
            events.append(payload)
            etype = payload.get("type", "?")
            print(f"[orchestrator] event #{len(events)}: {etype}", flush=True)

            if etype in ("red.done", "red.objective"):
                r.publish(CONTROL_CHANNEL, json.dumps({"cmd": "round.verdict"}))

    ps.close()


if __name__ == "__main__":
    run()
