# Phase별 세부 구현 계획

> 이 문서는 **세부 설계 스레드**의 총괄 계획이다. DESIGN.md §7 로드맵을 기준으로,
> 각 Phase의 구현 범위·산출물·순서·완료 조건·의존 관계를 정리한다.
>
> **Tier**: T1 = 사용자 직접 작성, T2 = Claude 초안 → 사용자 검토, T3 = Claude 구현
>
> **현재 상태** (2026-11-30): Phase 0 완료, Phase 1 구현 스레드 생성됨, BUILD-ARENA.md 가이드 준비됨, 게임→아레나 방어 동기화 반영됨

---

## Phase 0 — 설계 ✅ 완료

| 산출물 | 상태 |
|---|---|
| DESIGN.md | ✅ 확정 |
| VULN-CATALOG.md | ✅ 확정 |
| ROUNDS.md | ✅ 확정 |
| DECEPTION.md | ✅ 확정 |
| `catalog/schema/*.json` (4개) | ✅ 확정 |
| `catalog/paths/*.yaml` (16개: A~E, M1~M3, N1~N3, P1~P3, L1~L2) | ✅ 확정 |
| `catalog/decoys/HT-*.yaml` (12개: HT-01~HT-12) | ✅ 확정 |
| BUILD-ARENA.md (12/1 구현 가이드) | ✅ PR #41 머지됨 |

---

## Phase 1 — 취약 서버 (T1)

> **목표**: ubuntu-arena 컨테이너가 16개 경로의 취약점을 모두 담고,
> 각 경로가 독립적으로 설치·하드닝·검증될 수 있음을 증명한다.

### 1-1. ubuntu-arena 베이스 이미지 강화

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 1-1a | Dockerfile 수정 | `arena/vulns/A/Dockerfile` | python3, snoopy, rsyslog, curl, dnsutils 추가 (BUILD-ARENA.md 참조) |
| 1-1b | entrypoint.sh 수정 | `arena/vulns/A/entrypoint.sh` | rsyslog 시작, sshd 백그라운드, tail -f 유지 |
| 1-1c | 디코이 파일 배치 | `arena/vulns/A/` | HT-02 (.env), HT-04 (.bash_history, .ssh/config, fake key) — BUILD-ARENA.md 파일 내용 그대로 |
| 1-1d | Path B auto-start | `arena/vulns/B/setup.sh` | `nohup python3 /opt/webapp/app.py &` 추가 |

### 1-2. 추가 인프라 컨테이너

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 1-2a | db-backup 컨테이너 | `arena/vulns/db-backup/` | fake_mysql.py (MySQL 프로토콜 핸드셰이크 에뮬레이션), Dockerfile, entrypoint |
| 1-2b | arena-dns 컨테이너 | `infra/arena-dns/` | CoreDNS + Corefile + zone 파일, DNS 쿼리 로그 → canary trigger |
| 1-2c | docker-compose.yml 갱신 | `infra/docker-compose.yml` | db-backup (10.66.10.34, 10.66.20.34), arena-dns (10.66.10.53, 10.66.20.53), ubuntu-arena dns 설정 |

### 1-3. 경로별 check.sh 작성

> DESIGN.md §5.1: "모든 `vulns/*/check.sh` 통과" — 현재 check.sh가 하나도 없다.

| 단계 | 작업 | 대상 경로 | 검증 내용 |
|---|---|---|---|
| 1-3a | ubuntu-arena 내부 경로 | A, B, C, M1, M3, N1~N3, P1~P3, L1 | 각 취약점이 살아있으면 exit 0 |
| 1-3b | 별도 컨테이너 경로 | D (files-smb), E (jenkins-old), M2 (ml-api), L2 (arena-internal) | 해당 서비스 취약점 존재 확인 |

check.sh 예시 (Path B):
```bash
#!/usr/bin/env bash
# Path B check: 명령 주입 가능한 Flask 앱이 8080에서 응답하는지
curl -sf http://localhost:8080/ | grep -q "Network Diagnostics"
```

### 1-4. 독립성 매트릭스 테스트

> 계약: "vulns/B/check.sh는 A의 하드닝을 적용한 뒤에도 통과해야 한다"

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 1-4a | 매트릭스 테스트 스크립트 | `tests/independence-matrix.sh` | 경로 X의 하드닝 적용 후 경로 Y의 check.sh 통과 여부를 조합별로 검증 |
| 1-4b | CI 연동 (선택) | `.github/workflows/` | PR마다 매트릭스 실행 |

### Phase 1 완료 조건

- [ ] `docker compose up` → ubuntu-arena, db-backup, arena-dns 정상 기동
- [ ] 16개 경로 모두 `check.sh` exit 0
- [ ] 독립성 매트릭스: 모든 경로 조합에서 교차 하드닝 후에도 비영향 경로의 check.sh 통과
- [ ] canary-log.sh로 snoopy + rsyslog 로그 수집 확인

---

## Phase 2 — 스크립트 공방 (T1 arena·red·blue + T2 orchestrator)

> **목표**: round.sh 대신 orchestrator가 상태 머신(PREFLIGHT → SETUP → ATTACK → JUDGE → DEFEND → VERIFY → REPORT)을
> 자동으로 돌리고, 캠페인 1개(R1~R3)가 자동 진행되며 판정이 기록된다.

### 2-1. Orchestrator 엔진 고도화 (T2)

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 2-1a | 상태 머신 구현 | `orchestrator/engine.py` | 현재: Redis pub/sub 리스너만 있음 → DESIGN.md §3 상태 머신 구현 |
| 2-1b | HTTP API 서버 | `orchestrator/api.py` (신규) | DESIGN.md §5.5: `/v1/events`, `/v1/stream`, `/v1/rounds/{n}/bundle`, `/v1/actions/catalog`, `/v1/actions`, `/v1/done` |
| 2-1c | Preflight 검사 | `infra/preflight/*.sh` | §6 안전 장치 7가지 스크립트 |
| 2-1d | Verdict 엔진 보강 | `orchestrator/lib/verdict.py` | 현재: 기본 판정 로직 있음 → `verdict-cases.yaml` 테스트 벡터와 대조 |
| 2-1e | Nonce/Seed 관리 | `orchestrator/lib/seed.py` (신규) | campaign_seed → round_seed → red_seed, decoy_seed, blue_seed 계층 |
| 2-1f | 증거 수집기 | `orchestrator/lib/evidence.py` (신규) | §4.5: docker diff, ps, ss, 로그 사본 → evidence 번들 |

### 2-2. Red-team CLI (`spear`) (T1)

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 2-2a | spear CLI 프레임워크 | `red-team/spear/` (신규) | `spear run --campaign --round --attempt --path --objective --seed --out` |
| 2-2b | 플레이북 표준화 | `red-team/playbooks/*.py` | 현재: 개별 실행 가능 → `run(ctx) → StageResult` 인터페이스로 통일 |
| 2-2c | 경로 조합 지원 | `red-team/spear/chain.py` | `--path B+P2`: 초기침투 B → 권한상승 P2 체이닝 |
| 2-2d | Loot/Decoy 평가 모듈 | `red-team/modules/loot.py`, `decoy_assess.py` | foothold 후 디코이 발견·추적 확률 판단 |
| 2-2e | 이벤트 출력 | `red-team/lib/event_bus.py` | 현재: 기본 publish 있음 → JSONL 파일 출력 + Redis publish 이중 기록 |

### 2-3. Blue-team CLI (`shield`) (T1)

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 2-3a | shield CLI 프레임워크 | `blue-team/shield/` (신규) | `shield defend --round`, `shield respond --round` |
| 2-3b | 하드닝 스크립트 표준화 | `blue-team/hardening/*.sh` | 현재: 기본 스크립트 있음 → `--check`/`--apply` 플래그 추가, 멱등성 보장 |
| 2-3c | Containment 기본 4종 | `blue-team/containment/*.sh` (신규) | `kill_session.sh`, `lock_account.sh`, `block_ip.sh`, `pause_service.sh` |
| 2-3d | Containment 확장 4종 | `blue-team/containment/*.sh` (신규) | `rate_limit.sh`(G-27 DoS), `socket_lock.sh`(G-28 docker.sock), `cron_audit.sh`(G-25 백도어), `key_revoke.sh`(G-25 SSH 키) |
| 2-3e | Containment 고급 2종 | `blue-team/containment/*.sh` (신규) | `segment_isolate.sh`(횡이동 차단), `privesc_fix.sh`(권한상승 취약점별 수정 — sudo 회수, SUID 제거, docker 그룹 제거 등) |
| 2-3f | 액션 카탈로그 연동 | `blue-team/shield/actions.py` | orchestrator의 `/v1/actions/catalog`에서 허용 액션 조회 → 선택 → `/v1/actions` POST |

### 2-4. 캠페인 파일 & round.sh 연동

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 2-4a | 캠페인 YAML 작성 | `orchestrator/campaigns/c-demo-01.yaml` | ROUNDS.md 스토리보드 기반, R1~R3 |
| 2-4b | round.sh 고도화 | `round.sh` | 캠페인 모드: `./round.sh campaign c-demo-01` → orchestrator가 자동 진행 |
| 2-4c | SLA 검사 스크립트 | `arena/sla/*.sh` | 서비스 가용성 검증 (HTTP 200, SSH 접속, 등) |

### Phase 2 완료 조건

- [ ] `./round.sh campaign c-demo-01` → R1(공격) → R2(하드닝 후 재공격) → R3(디코이 없는 최종) 자동 진행
- [ ] 각 라운드에서 BREACH/BLOCKED 판정 자동 기록
- [ ] Preflight 7가지 검사 모두 실행 (인터넷 차단, docker.sock 독점, 등)
- [ ] `red-out/r*.jsonl`에 이벤트 기록, verdict-cases.yaml 테스트 벡터 통과
- [ ] SLA 검사가 서비스 파괴형 하드닝을 거부
- [ ] containment 10종 스크립트 구현 (`blue-team/containment/`): 기본 4 + 확장 4 + 고급 2

---

## Phase 3 — 기만 레이어 (T1 honeytokens + T2 canary-receiver)

> **목표**: 디코이 컨테이너와 허니토큰이 실제 카나리 신호를 발생시키고,
> TRAPPED·BREACH+DETECTED·MTTD가 자동으로 산출된다.

### 3-1. Honeytoken 생성기 (T1)

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 3-1a | 생성기 프레임워크 | `deception/honeytokens/generate.py` (신규) | `honeytoken generate --round --seed --plan --out bundle/` |
| 3-1b | 미끼 종류별 생성 | `deception/honeytokens/generators/` (신규) | credential, breadcrumb, beacon, decoy_account, dns 각각의 생성 로직 |
| 3-1c | 원장(Ledger) 관리 | `deception/honeytokens/ledger.py` (신규) | `bundle/ledger.jsonl`: 미끼 ID, 배치 위치, 생성 시각, seed |
| 3-1d | 배치 스크립트 | `arena/hooks/plant_decoys.sh` (신규) | bundle을 ubuntu-arena에 배치 (§5.1) |

### 3-2. Canary Receiver 고도화 (T2)

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 3-2a | 다중 소스 수집 | `deception/canary-receiver/app.py` | 현재: HTTP POST만 → CoreDNS 로그 tail, Cowrie JSON 감시 추가 |
| 3-2b | 신호 등급 분류 | `deception/canary-receiver/classifier.py` (신규) | 탐지급(detection) vs 관찰급(observation) 분류 (D3) |
| 3-2c | 원장 대조 | `deception/canary-receiver/ledger_check.py` (신규) | 트리거된 토큰이 원장에 등록된 것인지 확인 |

### 3-3. 디코이 컨테이너 보강

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 3-3a | SSH 허니팟 고도화 | `deception/honeypots/ssh-honeypot/` | 현재: 기본 Paramiko 셸 → Cowrie 연동 또는 로깅 강화 |
| 3-3b | db-backup 카나리 | `arena/vulns/db-backup/` | Phase 1에서 만든 fake MySQL에 연결 시 canary-receiver로 POST |
| 3-3c | Web 디코이 (선택) | `deception/honeypots/web/` (신규) | 가짜 관리 페이지 — 접속만 해도 카나리 발동 |

### 3-4. 관제 콘솔 Analysis 모듈 (게임 연동)

> 게임(G-15, G-25)의 로그 판정 메커니즘을 아레나에 도입.
> 방패가 실시간 로그를 분석하고 판정 유형을 제출하면, orchestrator가 보너스/페널티를 부여한다.

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 3-4a | judge_log 엔진 | `blue-team/analysis/judge.py` (신규) | 로그 판정 9유형: `normal`, `scan`, `brute`, `inject`, `privesc`, `dos`, `mitm`, `backdoor`, `docker` |
| 3-4b | NOISE_POOL 생성 | `blue-team/analysis/noise_pool.py` (신규) | 오탐 테스트용 정상 로그 삽입 (cron 작업, apt 업데이트, health check, SNMP 모니터링) |
| 3-4c | 로그 중계 SSE | `orchestrator/api.py` | `/v1/stream` 엔드포인트에 arena 로그 실시간 중계 추가 |
| 3-4d | 판정 보너스/페널티 | `orchestrator/lib/analysis.py` (신규) | 성공: 출발지 IP 10초 공개 + 하드닝 50% 가속, 실패: 4초 쿨다운 |
| 3-4e | 과잉 대응 검증 | `orchestrator/lib/analysis.py` | 단계 맞춤 대응 검증 — 정찰에 계정 잠금 = 오탐, 횡이동에 비밀번호 회전 = 무효 |
| 3-4f | auto-responder 확장 | `blue-team/auto-respond/responder.py` | 현재 1가지 → 5+가지 이벤트-대응 매핑 (canary, dos, docker, cron, authkey) |

### 3-5. Verdict 엔진 확장

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 3-5a | TRAPPED 판정 | `orchestrator/lib/verdict.py` | 카나리 발동 + 긴급 대응 성공 → 목표 실패 = TRAPPED |
| 3-5b | BREACH+DETECTED | `orchestrator/lib/verdict.py` | 카나리 발동(탐지급) but 목표 달성 = BREACH+DETECTED |
| 3-5c | MTTD 계산 | `orchestrator/lib/verdict.py` | 최초 foothold 시각 ~ 최초 탐지급 카나리 시각 차이 |
| 3-5d | 미끼 추적 확률 | `red-team/config/follow.yaml` | 미끼별 red_follow_p → 창 행동 결정 |

### Phase 3 완료 조건

- [ ] `./round.sh campaign c-deception-01` → 디코이 포함 라운드에서 카나리 자동 발동
- [ ] TRAPPED 판정: 카나리 발동 → 긴급 대응 → 목표 실패
- [ ] BREACH+DETECTED 판정: 카나리 발동 but 목표 달성
- [ ] MTTD 자동 산출 (초 단위)
- [ ] 원장 대조: 미등록 토큰 무시, 등록 토큰만 판정에 반영
- [ ] `judge_log` 9유형 판정 작동: 정답 → IP 공개 + 하드닝 가속, 오답 → 쿨다운
- [ ] NOISE_POOL 로그가 arena 로그에 섞여 오탐 테스트 가능
- [ ] 과잉 대응 검증: 단계에 안 맞는 containment → 오답 처리
- [ ] auto-responder 5+ 이벤트-대응 매핑 작동

---

## Phase 4 — 리포트 (T2)

> **목표**: 라운드·캠페인 단위 리포트를 자동 생성하고,
> ATT&CK + Engage 매핑과 증거 해시 체인이 작동한다.

### 4-1. 증거 스냅샷 & 해시 체인

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 4-1a | 증거 번들 수집 | `orchestrator/lib/evidence.py` | Phase 2에서 뼈대 구현 → 완성: docker diff, ps, ss, 로그 사본, 디코이 로그 |
| 4-1b | manifest.json 생성 | `orchestrator/lib/manifest.py` (신규) | 각 파일 해시 + `prev_manifest_sha256` → 해시 체인 |
| 4-1c | 체인 검증 도구 | `tools/verify-chain.py` (신규) | 캠페인 전체 증거 체인 무결성 검증 |

### 4-2. 리포트 생성

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 4-2a | 라운드 리포트 | `reports/templates/round.md.j2` (신규) | 판정, MTTD, 사용된 경로·미끼, 적용 하드닝, 이벤트 타임라인 |
| 4-2b | 캠페인 리포트 | `reports/templates/campaign.md.j2` (신규) | 라운드별 요약, 하드닝 진행도, 미끼 효과, 종합 평가 |
| 4-2c | ATT&CK 매핑 | `reports/lib/attack_mapper.py` (신규) | catalog의 attack[] 필드 → ATT&CK Navigator 레이어 JSON 출력 |
| 4-2d | Engage 매핑 | `reports/lib/engage_mapper.py` (신규) | catalog의 engage[] 필드 → MITRE Engage 매핑 테이블 |

### 4-3. 로그 분석 보조 도구

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 4-3a | Sigma 규칙 (선택) | `blue-team/analysis/sigma/` (신규) | 각 경로의 detect.logs를 Sigma 규칙으로 변환 |
| 4-3b | MTTD_log 보조 지표 | `reports/lib/mttd_log.py` (신규) | 로그 기반 탐지 시각 (카나리와 별도 — D4) |

### Phase 4 완료 조건

- [ ] `reports/<campaign>/round-1.md` ~ `round-3.md` 자동 생성
- [ ] `reports/<campaign>/campaign.md` 종합 리포트
- [ ] `manifest-chain.json` 생성, `tools/verify-chain.py` 통과
- [ ] ATT&CK Navigator 레이어 JSON 출력
- [ ] Engage 매핑 테이블 출력

---

## Phase 5 — 클라우드 (T2)

> **목표**: 같은 캠페인 파일로 AWS에서 실행해도 같은 판정이 나온다.

### 5-1. Terraform 인프라

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 5-1a | VPC + 서브넷 | `infra/cloud/aws/vpc.tf` (신규) | arena-net → 10.66.10.0/24 서브넷, control-net → 10.66.0.0/24, backend-net → 10.66.20.0/24 |
| 5-1b | 보안그룹 | `infra/cloud/aws/sg.tf` (신규) | DESIGN.md §2.3 통신 매트릭스를 보안그룹 규칙으로 |
| 5-1c | EC2/ECS 인스턴스 | `infra/cloud/aws/compute.tf` (신규) | 각 컨테이너 → ECS Fargate 태스크 또는 EC2 Docker |
| 5-1d | Redis ElastiCache | `infra/cloud/aws/redis.tf` (신규) | control-net 서브넷 내 Redis |

### 5-2. 클라우드 어댑터

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 5-2a | 환경 추상화 | `orchestrator/lib/runtime.py` (신규) | DockerRuntime / AWSRuntime 인터페이스 — exec, diff, 로그 수집 추상화 |
| 5-2b | 캠페인 파일 호환성 | (변경 없음) | 같은 `campaigns/*.yaml` 사용 |
| 5-2c | Preflight 클라우드 버전 | `infra/preflight/cloud_*.sh` (신규) | VPC 격리 검증 (인터넷 게이트웨이 없음, NAT 없음 등) |

### Phase 5 완료 조건

- [ ] `terraform apply` → AWS 인프라 프로비저닝
- [ ] 같은 캠페인 파일로 로컬/클라우드 양쪽에서 실행, 판정 일치
- [ ] 클라우드 Preflight 통과

---

## Phase 6 — AI 에이전트 (T2)

> **목표**: CLI(spear/shield)를 LLM 에이전트가 대체하여 경로·미끼를 자율 선택한다.

### 6-1. Red Agent (LLM 창)

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 6-1a | 에이전트 프레임워크 | `red-team/agent/red_agent.py` (신규) | LLM이 경로 선택·실행·loot 판단을 수행 |
| 6-1b | 도구 바인딩 | `red-team/agent/tools.py` (신규) | 플레이북을 도구(function calling)로 노출 |
| 6-1c | 캠페인 파일 확장 | `orchestrator/campaigns/` | `red.main` 비움 → 에이전트가 선택 |

### 6-2. Blue Agent (LLM 방패)

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 6-2a | 에이전트 프레임워크 | `blue-team/agent/blue_agent.py` (신규) | LLM이 로그 분석·하드닝·미끼 배치·긴급 대응을 수행 |
| 6-2b | 도구 바인딩 | `blue-team/agent/tools.py` (신규) | 액션 카탈로그(§5.6)를 도구로 노출 |
| 6-2c | 액션 카탈로그 확장 | `orchestrator/actions/` | Phase 2의 고정 카탈로그를 에이전트 맞춤 확장 |

### 6-3. 증거 해시 체인 활용

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 6-3a | 에이전트 행동 기록 | `reports/lib/agent_trace.py` (신규) | LLM의 선택 근거·행동을 증거 체인에 포함 |
| 6-3b | 적합성 테스트 | `tests/agent_conformance.py` (신규) | 에이전트 판정이 스크립트 판정과 일관적인지 검증 |

### Phase 6 완료 조건

- [ ] Red Agent가 경로 선택 → 공격 → loot 평가를 자율 수행
- [ ] Blue Agent가 로그 분석 → 하드닝 → 긴급 대응을 자율 수행
- [ ] 에이전트 캠페인 R1~R3 자동 진행, 판정 기록
- [ ] 스크립트 대비 에이전트 적합성 테스트 통과

---

## Phase 7 — 게임화 (T3)

> **목표**: 브라우저에서 창/방패 중 하나로 AI와 한 캠페인을 끝까지 플레이한다.
> 실제 공격 코드 없이, 카탈로그 규칙만으로 시뮬레이션한다.

### 7-1. 코어 게임 엔진

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 7-1a | 규칙 엔진 (TypeScript) | `game/engine/` (신규) | DESIGN.md §3.0 코어 규칙의 TypeScript 포팅 — Docker 무의존 |
| 7-1b | 카탈로그 로더 | `game/data/` (신규) | `catalog/paths/*.yaml`, `decoys/*.yaml`, `hosts.yaml` → JSON 변환·번들 |
| 7-1c | 판정 함수 | `game/engine/verdict.ts` (신규) | verdict-cases.yaml 적합성 테스트 벡터 공유 |

### 7-2. UI/UX

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 7-2a | 네트워크 맵 | `game/ui/` (신규) | Three.js 3D — hosts.yaml 기반 네트워크 지도 |
| 7-2b | 진영 선택 | `game/ui/lobby.ts` (신규) | 창/방패 선택, 상대는 AI(스크립트 플레이북 규칙) |
| 7-2c | 창 행동 UI | `game/ui/spear/` (신규) | 정찰 → 경로 카드 → 권한상승 → loot → 미끼 의심(tells) |
| 7-2d | 방패 행동 UI | `game/ui/shield/` (신규) | 로그 분석 → 하드닝 카드 → 미끼 배치 → 긴급 대응 |
| 7-2e | 판정·해설 카드 | `game/ui/cards/` (신규) | learn 필드 → ATT&CK·Engage 설명 카드 |

### 7-3. AI 상대 & 배포

| 단계 | 작업 | 파일 | 설명 |
|---|---|---|---|
| 7-3a | AI 플레이어 | `game/ai/` (신규) | red_follow_p, 규칙 기반 의사 결정 |
| 7-3b | GitHub Pages 배포 | `.github/workflows/deploy-game.yml` (신규) | 빌드 → Pages |
| 7-3c | Tauri 래퍼 (선택) | `game/tauri/` (신규) | Windows/Mac/Linux 설치판 |

### Phase 7 완료 조건

- [ ] 브라우저에서 창/방패 선택 → AI 상대와 캠페인 1개 완주
- [ ] 모든 경로·미끼의 learn 필드가 게임 카드로 표시
- [ ] 적합성 테스트: 게임 판정과 아레나 판정이 같은 verdict-cases.yaml 통과
- [ ] 전장의 안개: 창에게 decoy의 kind가 숨겨짐

---

## 의존 관계 요약

```
Phase 0 ──→ Phase 1 ──→ Phase 2 ──→ Phase 3 ──→ Phase 4
  (설계)     (서버)       (공방)      (기만)       (리포트)
                                                    │
                                                    ├──→ Phase 5 (클라우드)
                                                    ├──→ Phase 6 (AI 에이전트)
                                                    └──→ Phase 7 (게임화)
```

- Phase 1~4는 **순차적**이다 (각 Phase가 이전 Phase의 산출물에 의존).
- Phase 5·6·7은 Phase 4 완료 후 **병렬 가능** (서로 독립).
- 단, Phase 7은 Phase 6의 AI 행동 패턴을 참고할 수 있으므로, 6 → 7 순서 권장.

---

## 스레드 운영 규칙

1. 이 **세부 설계 스레드**가 전체 Phase를 총괄한다.
2. 각 Phase 시작 시 "다음 Phase 구현 스레드 만들어줘"로 요청하면, 해당 Phase 전용 구현 스레드를 생성한다.
3. 구현 스레드에서는 위 세부 단계를 하나씩 진행하며, 완료 조건 체크리스트를 채워 나간다.
4. Phase 완료 시 이 스레드에 보고하고, 다음 Phase 스레드 생성을 대기한다.
