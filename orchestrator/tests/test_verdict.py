"""verdict-cases.yaml 테스트 벡터로 판정 엔진 검증."""

from __future__ import annotations

import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from lib.verdict import compute_verdict

CASES_PATH = Path(__file__).resolve().parents[2] / "catalog" / "rules" / "verdict-cases.yaml"


def load_cases() -> list[dict]:
    with open(CASES_PATH) as f:
        doc = yaml.safe_load(f)
    return doc["cases"]


def build_events(raw_events: list[dict]) -> list[dict]:
    """테스트 벡터의 간략한 이벤트를 엔진이 기대하는 형태로 변환."""
    events = []
    for e in raw_events:
        evt = {
            "schema": "sas.event/v1",
            "id": f"test-{e['t']}",
            "type": e["type"],
            "data": {**e["data"], "_t": e["t"]},
            "_t": e["t"],
        }
        events.append(evt)
    return events


def test_all_cases():
    cases = load_cases()
    defaults = yaml.safe_load(open(CASES_PATH))["defaults"]
    nonce = defaults["objective_nonce"]

    passed = 0
    failed = 0

    for case in cases:
        name = case["name"]
        events = build_events(case["events"])
        expect = case["expect"]

        result = compute_verdict(events, objective_nonce=nonce)

        errors = []
        if result.verdict != expect["verdict"]:
            errors.append(f"verdict: got {result.verdict}, want {expect['verdict']}")
        if result.tags != expect.get("tags", []):
            errors.append(f"tags: got {result.tags}, want {expect.get('tags', [])}")
        if expect.get("mttd_s") is not None and result.mttd_s != expect["mttd_s"]:
            errors.append(f"mttd_s: got {result.mttd_s}, want {expect['mttd_s']}")
        if expect.get("blocked_at") and result.blocked_at != expect["blocked_at"]:
            errors.append(f"blocked_at: got {result.blocked_at}, want {expect['blocked_at']}")

        if errors:
            print(f"FAIL: {name}")
            for e in errors:
                print(f"  {e}")
            failed += 1
        else:
            print(f"PASS: {name}")
            passed += 1

    print(f"\n{passed} passed, {failed} failed out of {passed + failed}")
    return failed == 0


if __name__ == "__main__":
    ok = test_all_cases()
    sys.exit(0 if ok else 1)
