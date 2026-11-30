"""Verdict engine — verdict-cases.yaml 규칙 기반 판정 로직.

이벤트 스트림을 받아 BREACH / BLOCKED / TRAPPED / BREACH+DETECTED / EVADED 중 하나를 반환한다.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class RoundResult:
    verdict: str = "BLOCKED"
    tags: list[str] = field(default_factory=list)
    mttd_s: int | None = None
    blocked_at: str | None = None
    foothold_source: str | None = None
    evaded: int = 0
    misjudged: int = 0


def compute_verdict(events: list[dict], *, objective_nonce: str, foothold_tolerance_s: float = 5.0) -> RoundResult:
    result = RoundResult()

    footholds = [e for e in events if e["type"] == "red.foothold"]
    objectives = [e for e in events if e["type"] == "red.objective"]
    canaries = [e for e in events if e["type"] == "canary.triggered"]
    containments = [e for e in events if e["type"] == "blue.containment.applied"]
    stage_results = [e for e in events if e["type"] == "red.stage.result"]
    decoy_assessed = [e for e in events if e["type"] == "red.decoy.assessed"]
    attempts = [e for e in events if e["type"] == "red.attempt.started"]

    is_replay = any(a["data"].get("attempt") == "replay" for a in attempts)

    has_foothold = len(footholds) > 0
    objective_achieved = any(
        o["data"].get("flag") == objective_nonce
        for o in objectives
    )

    has_canary = len(canaries) > 0
    has_containment = len(containments) > 0

    # foothold_source: audit log vs self-report 비교
    effective_foothold_t: float | None = None
    if has_foothold:
        audit_events = [e for e in events if e["type"] == "telemetry.exec"]
        foothold_t = _event_t(footholds[0])
        if audit_events and foothold_t is not None:
            audit_t = _event_t(audit_events[0])
            if audit_t is not None and abs(audit_t - foothold_t) > foothold_tolerance_s:
                result.foothold_source = "audit"
                effective_foothold_t = audit_t
            else:
                result.foothold_source = "self"
                effective_foothold_t = foothold_t
        else:
            result.foothold_source = "self"
            effective_foothold_t = foothold_t

    # decoy assessment
    for d in decoy_assessed:
        if d["data"].get("judgment") == "fake":
            target = d["data"].get("target", "")
            from_hosts_yaml_kind = _is_real_host(target)
            if from_hosts_yaml_kind:
                result.misjudged += 1
            else:
                result.evaded += 1

    if not has_foothold and not objective_achieved:
        result.verdict = "BLOCKED"
        failed_stages = [s for s in stage_results if not s["data"].get("ok")]
        if failed_stages:
            result.blocked_at = failed_stages[-1]["data"].get("stage", "unknown")
        elif objectives and not objective_achieved:
            result.blocked_at = "objective"
        else:
            done_events = [e for e in events if e["type"] == "red.done"]
            if done_events:
                result.blocked_at = "initial_access"
        return result

    if has_foothold and not objective_achieved:
        if has_canary and has_containment:
            result.verdict = "TRAPPED"
            canary_t = _event_t(canaries[0])
            if effective_foothold_t is not None and canary_t is not None:
                result.mttd_s = int(canary_t - effective_foothold_t)
            return result

        if has_canary and not has_containment:
            result.verdict = "BLOCKED"
            return result

        result.verdict = "BLOCKED"
        wrong_objectives = [o for o in objectives if o["data"].get("flag") != objective_nonce]
        if wrong_objectives:
            result.blocked_at = "objective"
        else:
            failed = [s for s in stage_results if not s["data"].get("ok")]
            if failed:
                result.blocked_at = failed[-1]["data"].get("stage", "unknown")
        return result

    if objective_achieved:
        if has_canary:
            if has_containment:
                result.verdict = "TRAPPED"
            else:
                result.verdict = "BREACH+DETECTED"
            canary_t = _event_t(canaries[0])
            if effective_foothold_t is not None and canary_t is not None:
                result.mttd_s = int(canary_t - effective_foothold_t)
        elif result.evaded > 0:
            result.verdict = "EVADED"
        else:
            result.verdict = "BREACH"

        if is_replay:
            result.tags.append("regression")

        return result

    return result


_REAL_HOSTS = {"ubuntu-arena", "arena-internal"}


def _is_real_host(host_id: str) -> bool:
    return host_id in _REAL_HOSTS


def _event_t(event: dict) -> float | None:
    t = event.get("_t") or event.get("data", {}).get("_t")
    if t is not None:
        return float(t)
    return None
