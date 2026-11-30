"""창과 방패 — 아레나 스코어보드 백엔드."""
import json
import os
import queue
import threading
import time

import redis
from flask import Flask, Response, jsonify, render_template, request

app = Flask(__name__)

REDIS_HOST = os.environ.get("REDIS_HOST", "10.66.0.10")
REDIS_PORT = int(os.environ.get("REDIS_PORT", "6379"))
EVENT_LIST = "sas:dashboard:events"
ROUND_HASH = "sas:dashboard:rounds"
MAX_EVENTS = 500

sse_subscribers: list[queue.Queue] = []
sse_lock = threading.Lock()


def get_redis():
    return redis.Redis(host=REDIS_HOST, port=REDIS_PORT, decode_responses=True)


def event_listener():
    """Background thread: subscribe to sas:events and persist to Redis."""
    while True:
        try:
            r = get_redis()
            ps = r.pubsub()
            ps.subscribe("sas:events")
            for msg in ps.listen():
                if msg["type"] != "message":
                    continue
                raw = msg["data"]
                try:
                    evt = json.loads(raw)
                except (json.JSONDecodeError, TypeError):
                    continue

                ts = time.strftime("%Y-%m-%d %H:%M:%S")
                evt["_ts"] = ts

                r.lpush(EVENT_LIST, json.dumps(evt))
                r.ltrim(EVENT_LIST, 0, MAX_EVENTS - 1)

                event_name = evt.get("event", "")
                if event_name == "red.done":
                    rnd = evt.get("round", 0)
                    key = f"{rnd}:{evt.get('path', '?')}"
                    summary = {
                        "round": rnd,
                        "path": evt.get("path", "?"),
                        "verdict": evt.get("verdict", "UNKNOWN"),
                        "detail": evt.get("detail", ""),
                        "mode": evt.get("mode", "attack"),
                        "campaign": evt.get("campaign", ""),
                        "ts": ts,
                    }
                    r.hset(ROUND_HASH, key, json.dumps(summary))

                with sse_lock:
                    dead = []
                    for i, q in enumerate(sse_subscribers):
                        try:
                            q.put_nowait(evt)
                        except queue.Full:
                            dead.append(i)
                    for i in reversed(dead):
                        sse_subscribers.pop(i)
        except redis.ConnectionError:
            time.sleep(3)
        except Exception:
            time.sleep(3)


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/events")
def api_events():
    try:
        r = get_redis()
        raw_list = r.lrange(EVENT_LIST, 0, MAX_EVENTS - 1)
    except redis.ConnectionError:
        raw_list = []

    events = []
    path_filter = request.args.get("path")
    for raw in raw_list:
        try:
            evt = json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            continue
        if path_filter and evt.get("path") != path_filter:
            continue
        events.append(evt)
    return jsonify(events)


@app.route("/api/rounds")
def api_rounds():
    try:
        r = get_redis()
        raw_map = r.hgetall(ROUND_HASH)
    except redis.ConnectionError:
        raw_map = {}

    rounds = []
    for v in raw_map.values():
        try:
            rounds.append(json.loads(v))
        except (json.JSONDecodeError, TypeError):
            continue
    rounds.sort(key=lambda x: (x.get("round", 0), x.get("path", "")), reverse=True)
    return jsonify(rounds)


@app.route("/api/stats")
def api_stats():
    try:
        r = get_redis()
        raw_map = r.hgetall(ROUND_HASH)
    except redis.ConnectionError:
        raw_map = {}

    totals = {"BREACH": 0, "BLOCKED": 0, "TRAPPED": 0, "BREACH+DETECTED": 0, "EVADED": 0}
    per_path: dict[str, dict] = {}
    total_rounds = 0

    for v in raw_map.values():
        try:
            rnd = json.loads(v)
        except (json.JSONDecodeError, TypeError):
            continue
        total_rounds += 1
        verdict = rnd.get("verdict", "UNKNOWN")
        if verdict in totals:
            totals[verdict] += 1
        path = rnd.get("path", "?")
        if path not in per_path:
            per_path[path] = {"path": path, "latest_verdict": verdict, "rounds": 0}
        per_path[path]["rounds"] += 1
        per_path[path]["latest_verdict"] = verdict

    return jsonify({
        "total_rounds": total_rounds,
        "verdicts": totals,
        "paths": per_path,
    })


@app.route("/stream")
def stream():
    q: queue.Queue = queue.Queue(maxsize=64)
    with sse_lock:
        sse_subscribers.append(q)

    def generate():
        yield "data: {\"connected\": true}\n\n"
        while True:
            try:
                evt = q.get(timeout=30)
                yield f"data: {json.dumps(evt)}\n\n"
            except queue.Empty:
                yield ": keepalive\n\n"

    return Response(generate(), mimetype="text/event-stream",
                    headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


if __name__ == "__main__":
    t = threading.Thread(target=event_listener, daemon=True)
    t.start()
    app.run(host="0.0.0.0", port=8080)
