# 상세 설계 (DESIGN)

> 창과 방패 아레나의 **컨테이너·네트워크 구조, 라운드 진행·판정 규칙, 이벤트·증거 스키마, 디렉터리별 인터페이스**를 정의한다.
> 기만 레이어의 개념과 미끼 카탈로그는 [DECEPTION.md](DECEPTION.md), 취약 경로는 [VULN-CATALOG.md](VULN-CATALOG.md), 라운드 스토리보드는 [ROUNDS.md](ROUNDS.md)에 있다.
> 이 문서와 다른 문서가 충돌하면 **판정·스키마·인터페이스는 이 문서가 기준**이다.
> 경로·미끼의 **정본 데이터**는 `catalog/`의 YAML이다(§9). Markdown 카탈로그는 사람이 읽기 위한 뷰다.

| 항목 | 내용 |
|---|---|
| 상태 | 설계 (Phase 0) 초안 |
| 구현 언어 | Python 3.12 (orchestrator·receiver·플레이북 CLI: FastAPI + Typer), 하드닝·취약점 설치는 Bash |
| 실행 환경 | 로컬 Docker Compose (Phase 1~4) → AWS Terraform (Phase 5) → 브라우저 시뮬레이션 게임 (Phase 7) |

---

## 목차

0. [학습 단계 (Tier 구분)](#0-학습-단계-tier-구분)
1. [설계 목표와 원칙](#1-설계-목표와-원칙)
2. [컨테이너·네트워크 아키텍처](#2-컨테이너네트워크-아키텍처)
3. [오케스트레이터 — 라운드 상태 머신과 판정](#3-오케스트레이터--라운드-상태-머신과-판정)
4. [이벤트·증거 스키마](#4-이벤트증거-스키마)
5. [디렉터리별 인터페이스](#5-디렉터리별-인터페이스)
6. [안전 장치 (Preflight · 가드레일 집행)](#6-안전-장치-preflight--가드레일-집행)
7. [로드맵과 문서 연결](#7-로드맵과-문서-연결)
8. [설계 결정 기록](#8-설계-결정-기록)
9. [카탈로그 데이터 모델 (`catalog/`)](#9-카탈로그-데이터-모델-catalog)
10. [Phase 7 — 게임화](#10-phase-7--게임화)

---

## 0. 학습 단계 (Tier 구분)

이 프로젝트에서 **직접 쓰는 코드와 문서의 범위**를 세 단계로 나눈다.
배움의 깊이를 조절하고, 무엇을 직접 짓고 무엇을 읽어서 이해하는지 명확히 한다.

| Tier | 이름 | 의미 | 해당 영역 |
|---|---|---|---|
| **T1** | 직접 작성 | 처음부터 끝까지 직접 쓰고 커밋한다 | `arena/`, `red-team/`, `blue-team/`, `deception/honeytokens/`, `catalog/paths/`, `catalog/decoys/`, `infra/Dockerfile·docker-compose.yml`, 하드닝·플레이북 스크립트 |
| **T2** | 읽고 설명 | Claude가 초안을 쓰고 설명하면, 읽고 버그를 예측하고 답할 수 있어야 한다 | `orchestrator/`, `canary-receiver/`(`cdn-assets/`), ML·AI 파이프라인 |
| **T3** | 구조만 이해 | Claude가 구현한다. 어떤 모듈로 이루어졌고 왜 필요한지만 말할 수 있으면 된다 | `game/`(TypeScript·Three.js), Tauri 패키징, 빌드 툴링 |

### Tier별 학습 장치

- **T1**: 코드에 의도적인 버그를 한 개씩 숨겨 두고, 세미나에서 발견하는 연습을 한다. 커밋 메시지와 주석을 본인이 직접 쓴다.
- **T2**: 각 컴포넌트 초안에 "이 함수에서 버그가 나면 어떤 판정 오류가 생기나?" 예측 질문을 붙인다. 답을 맞히면 Tier 완료.
- **T3**: Phase 7 전까지 건드릴 일이 없다. 필요하면 그 시점에 별도 세션으로 설계한다.

### Tier 구분 적용 기준 (확정, 2026-11-28)

| # | 항목 | Tier | 이유 |
|---|---|---|---|
| T-01 | Dockerfile · docker-compose.yml | **T1** | 컨테이너 환경을 직접 짜야 "왜 격리되는가"를 체화할 수 있다 |
| T-02 | canary-receiver (`cdn-assets/`) 백엔드 | **T2** | FastAPI + SQLite + 토큰 조회 로직이 복잡하다. 동작을 읽고 판정 오류를 예측할 수 있어야 한다 |
| T-03 | 면접 대비 질문 | **별도 파일** | `docs/INTERVIEW-PREP.md`에서 경로·라운드별로 관리한다 |

---

## 1. 설계 목표와 원칙

| # | 원칙 | 설계에 반영된 곳 |
|---|---|---|
| P1 | **재현성** — 같은 캠페인 시드면 같은 공방이 다시 나온다 | 시드 체계(§3.7), 라운드마다 arena 재빌드(§3.2) |
| P2 | **정보 비대칭(Fog of War)** — 창과 방패는 서로의 내부 기록을 보지 못하고, 심판만 전부 본다 | 이벤트 가시성 규칙(§4.2) |
| P3 | **하드닝은 코드다** — 방패의 수비는 저장소에 있는 멱등 스크립트로만 반영된다 | 액션 카탈로그(§5.6), 재빌드 시 재적용(§3.2) |
| P4 | **격리가 먼저다** — 격리 검증을 통과하지 못하면 라운드를 시작하지 않는다 | Preflight(§6) |
| P5 | **미끼는 신호만 보낸다** — 열람자 쪽에서 코드를 실행하지 않는다 | DECEPTION.md §9, Preflight 검사 항목(§6) |
| P6 | **증거는 변조를 드러낸다** — 라운드 증거는 해시 체인으로 묶는다 | 증거 매니페스트(§4.5) |
| P7 | **규칙은 실행 환경과 무관하다** — 판정·이벤트·카탈로그는 Docker 아레나와 게임이 함께 쓴다 | 코어/런타임 분리(§3.0), `catalog/`(§9) |

---

## 2. 컨테이너·네트워크 아키텍처

### 2.1 토폴로지

```
                         ┌───────────────────────── arena-net 10.66.10.0/24 (internal) ─────────────────────────┐
                         │                                                                                        │
  🗡️ red-team .10 ───────┼──▶ 🎯 ubuntu-arena .20 ◀────────────────────────────────┐                             │
                         │       sshd · web app · cron · snoopy(exec 로그)          │                             │
                         │                                                          │                             │
                         │    🪤 files .31 (Cowrie)        🪤 jenkins-old .32 (가짜 관리자 웹)                       │
                         │    🪤 cloud-api .33 (가짜 AWS)  🪤 db-backup .34 (OpenCanary MySQL)                       │
                         │    📡 cdn-assets .40 (canary-receiver)    🧭 arena-dns .53 (CoreDNS · 쿼리 로그)          │
                         └──────────────────────────────────────────────────────────┼─────────────────────────────┘
                                                                                    │ (ubuntu-arena · db-backup · arena-dns만 양쪽에 붙음)
                         ┌──────────────────────── backend-net 10.66.20.0/24 (internal) ─────────────────────────┐
                         │    🎯 ubuntu-arena .20     🏢 arena-internal .21 (진짜 내부 호스트 · 측면이동 목표)      │
                         │    🪤 db-backup .34        🧭 arena-dns .53                                              │
                         └────────────────────────────────────────────────────────────────────────────────────────┘

                         ┌──────────────────────── control-net 10.66.0.0/24 (internal) ──────────────────────────┐
                         │    ⚖️ orchestrator .2 (유일한 docker.sock 보유)   🛡️ blue-team .3   📡 cdn-assets .40      │
                         └────────────────────────────────────────────────────────────────────────────────────────┘

  공유 볼륨 (네트워크가 아님):  red-out (red→orch)  ·  arena-logs (arena→blue·orch, 읽기 전용 마운트)
                                deception-logs (디코이→receiver)  ·  ledger (생성기→receiver)  ·  evidence (orch 전용)
```

- **세 네트워크 모두 `internal: true`**: 어떤 컨테이너도 인터넷으로 나가지 못한다. 호스트에서 접근할 때도 `docker exec`와 orchestrator만 통한다.
- **고정 IP**: 모든 컨테이너에 고정 IP를 준다. 재현성(P1)을 위해서이고, `arena-dns`가 정적 존 파일로 이름을 응답하기 위해서이기도 하다.
- **backend-net은 ubuntu-arena를 거쳐야만 닿는다.** 창은 arena-net에만 있으므로 `arena-internal`에 가려면 먼저 ubuntu-arena를 장악하고 그곳을 피벗으로 써야 한다(측면이동).
- **db-backup은 backend-net에도 붙는다.** 피벗한 창의 눈에는 backend-net에 "진짜(arena-internal)와 가짜(db-backup)"가 나란히 보인다. 어느 쪽이 진짜인지 고르는 것 자체가 기만 게임이 된다.
- **이름 해석은 `arena-dns`가 맡는다.** 모든 컨테이너의 `dns:`를 arena-dns로 지정하고, Docker 내장 DNS 대신 CoreDNS가 `*.arena.lab` 정적 존과 미끼 전용 이름(`canary.arena.internal` 등)을 응답한다. 쿼리 로그는 receiver로 간다(HT-07 DNS 카나리).

### 2.2 컨테이너 목록

| 컨테이너 | 역할 | 네트워크 | 이미지 기반 | 비고 |
|---|---|---|---|---|
| `red-team` | 창. 플레이북 실행기(`spear` CLI) | arena-net | debian-slim + nmap, hydra, sshpass, python | orchestrator가 `docker exec`로 구동한다. 결과는 `red-out` 볼륨에 JSONL로 쓴다 |
| `ubuntu-arena` | 진짜 타겟. 취약 경로 A~ 설치 | arena-net, backend-net | ubuntu:24.04 | **라운드마다 재빌드**(§3.2). snoopy + rsyslog 로그를 `arena-logs`에 쓴다 |
| `arena-internal` | 측면이동 목표가 되는 진짜 내부 호스트 | backend-net | ubuntu:24.04 | 측면이동 경로(L-xx) 설치. 마찬가지로 라운드마다 재빌드 |
| `files` | 디코이 SSH (HT-03) | arena-net | Cowrie | 배너·호스트키·가짜 FS 커스터마이즈 |
| `jenkins-old` | 디코이 관리자 웹 (HT-06) | arena-net | FastAPI + 정적 페이지 | 로그인 시도·UA·헤더 기록 |
| `cloud-api` | 가짜 AWS API (HT-01) | arena-net | FastAPI | 원장에 있는 키만 "인증 성공"처럼 응답 |
| `db-backup` | 디코이 MySQL (HT-02) | arena-net, backend-net | OpenCanary | |
| `arena-dns` | 내부 DNS + 쿼리 로그 (HT-07) | arena-net, backend-net | CoreDNS | 아웃바운드 forward 없음 |
| `cdn-assets` | canary-receiver | arena-net, control-net | FastAPI + SQLite | 양쪽 망에 붙는 유일한 수신기. control-net 쪽으로는 이벤트 전송만 한다 |
| `blue-team` | 방패. 분석·하드닝 요청기(`shield` CLI) | control-net | python-slim | arena에 직접 닿지 않는다. 하드닝은 orchestrator API로만 요청한다(§5.6) |
| `orchestrator` | 심판. 라운드 진행·판정·증거 | control-net | python-slim | **docker.sock을 가진 유일한 컨테이너** |

> `evidence-store`는 별도 컨테이너 대신 orchestrator 전용 `evidence` 볼륨으로 시작한다(§4.5). Phase 5에서 S3로 바꾼다.

### 2.3 통신 경로 매트릭스

허용된 방향만 적는다. 나머지는 전부 차단한다(§6의 `DOCKER-USER` 규칙으로 강제).

| 출발 → 도착 | 경로 | 목적 |
|---|---|---|
| red-team → ubuntu-arena, 디코이 전부, arena-dns | arena-net | 공격·미끼 추적 |
| ubuntu-arena → arena-internal, db-backup, arena-dns | backend-net | 피벗 후 측면이동 |
| 디코이 → cdn-assets | arena-net | 신호 전달 (Cowrie·OpenCanary는 로그 볼륨으로도 전달) |
| 디코이 → 그 외 | ✕ | 응답(ESTABLISHED)만 허용하고, 디코이가 먼저 여는 연결은 차단 |
| cdn-assets → orchestrator `:8700` | control-net | `POST /v1/events` |
| blue-team ↔ orchestrator `:8700` | control-net | 이벤트 구독(SSE)·액션 요청 |
| orchestrator → 모든 컨테이너 | docker.sock | exec·재빌드·스냅샷 |

### 2.4 텔레메트리 (방패의 눈)

| 출처 | 수집 방식 | 방패에게 | 심판에게 |
|---|---|---|---|
| sshd·sudo·PAM 로그 | rsyslog → `arena-logs/auth.log` | ✓ | ✓ |
| exec 로그 | snoopy (execve 로깅, LD_PRELOAD) → `arena-logs/exec.log` | ✓ | ✓ (foothold 교차 검증) |
| 웹 접근·에러 로그 | nginx/app → `arena-logs/web/` | ✓ | ✓ |
| 카나리 경보 | receiver → orchestrator → SSE | ✓ | ✓ |
| 파일시스템 변경 | `docker diff` (라운드 종료 스냅샷) | ✓ (JUDGE 이후) | ✓ |

> **알려진 한계**: snoopy는 정적 링크 바이너리나 직접 syscall로 우회할 수 있고, root를 얻은 창은 `arena-logs`를 지울 수 있다(T1070). 랩에서는 이를 **창의 방어 회피 기술**로 인정하고, orchestrator가 단계 전환마다 로그를 증거로 복사·해시해 두는 것으로 대응한다.

---

## 3. 오케스트레이터 — 라운드 상태 머신과 판정

### 3.0 코어 규칙과 런타임 바인딩

이 장과 §4는 **두 층**으로 나뉜다.

- **코어 규칙**: 이벤트 열을 받아 판정·지표를 내는 순수 규칙이다. Docker·파일 경로·프로세스 같은 실행 환경 개념을 쓰지 않는다. Python orchestrator와 Phase 7 게임의 TypeScript 규칙 엔진이 **같은 명세를 각자 구현**한다.
- **런타임 바인딩**: 코어가 요구하는 이벤트를 실제로 만들어 내는 방법이다. 실행 환경마다 다르다.

| 코어 개념 | 정의된 곳 | Docker 아레나 바인딩 (Phase 1~6) | 게임 바인딩 (Phase 7) |
|---|---|---|---|
| 라운드 상태 머신 | §3.3 | orchestrator 엔진 | 게임 턴 진행기 |
| 환경 리셋 (`SETUP`) | §3.2 | 컨테이너 재빌드 + 하드닝 스크립트 재적용 | 맵 상태를 초기값 + 승인된 하드닝 목록으로 재계산 |
| 경로 성공/실패 | §3.5 | 플레이북 실제 실행 결과 | 카탈로그의 `requires`/`blocked_by` 규칙 평가 (§9.3) |
| 탐지급/관찰급 신호 | §3.5 | receiver가 원장과 대조 | 미끼 칸에 창이 상호작용하면 규칙으로 발생 |
| foothold 교차 검증 | §3.5.1 | snoopy exec 로그 | 시뮬레이터가 `telemetry.exec`를 함께 생성 (항상 일치) |
| SLA 검사 | §3.6 | `arena/sla/*.sh` | 하드닝 카드의 `breaks_sla` 필드 |
| 증거 | §4.5 | 컨테이너 스냅샷 + 해시 체인 | 이벤트 로그 자체 (리플레이용) |

**적합성 테스트**: `catalog/rules/verdict-cases.yaml`에 "입력 이벤트 열 → 기대 판정·MTTD·태그" 케이스를 둔다. 두 구현은 모두 이 케이스를 통과해야 한다.

### 3.1 캠페인과 라운드

- **캠페인(campaign)**: 한 번의 전체 공방이다. `orchestrator/campaigns/<name>.yaml` 하나로 정의한다(§5.7). 캠페인 시드, 라운드 목록, 타이머를 담는다.
- **라운드(round)**: 창의 공격 1회분과 방패의 수비 1회분을 묶은 단위다. 한 라운드 안에는 창의 **시도(attempt)** 가 여러 개 있을 수 있다.
  - `replay` 시도: 직전 라운드에서 성공한 경로를 그대로 다시 쓴다. 하드닝이 제대로 됐는지 검증하는 회귀 테스트다.
  - `main` 시도: 이번 라운드의 새 경로다(캠페인 파일에 지정).

### 3.2 arena 재빌드 정책 — "하드닝은 코드다"

라운드는 매번 **깨끗한 arena에서 시작한다.**

```
ubuntu-arena(round N) = base 이미지(모든 취약 경로 설치)
                      + 승인된 하드닝 스크립트 H1..Hk 를 순서대로 재적용
                      + 이번 라운드 미끼 배치 (R2부터)
                      + 이번 라운드 깃발 배치
```

- 창이 이전 라운드에 심은 백도어·지속성(T1053, T1098 등)은 재빌드로 사라진다. **라운드를 넘나드는 지속성은 범위 밖**이고, 라운드 안의 지속성은 허용한다.
- 방패의 수비가 저장소의 스크립트로 남으므로, 캠페인 전체를 처음부터 재현할 수 있다(P1·P3).
- 라운드 중에 한 긴급 대응(§3.4)은 일시적이다. 다음 라운드에도 유지하려면 DEFEND 단계에서 하드닝 스크립트로 정식 반영해야 한다.

### 3.3 상태 머신

```mermaid
stateDiagram-v2
    [*] --> PREFLIGHT
    PREFLIGHT --> ABORTED : 격리·가드레일 검사 실패
    PREFLIGHT --> SETUP : 통과
    SETUP --> ATTACK : arena 재빌드 · 하드닝 재적용 · 미끼/깃발 배치 · SLA 기준 확인
    ATTACK --> JUDGE : 창 종료 보고 또는 T_attack 만료
    JUDGE --> DEFEND : 증거 스냅샷 · 판정 확정
    DEFEND --> VERIFY : 방패 완료 보고 또는 T_defend 만료
    VERIFY --> DEFEND : SLA 실패 (재시도 1회)
    VERIFY --> SETUP : 다음 라운드
    VERIFY --> REPORT : 마지막 라운드
    REPORT --> [*]
    ABORTED --> [*]
```

| 상태 | 하는 일 | 끝나는 조건 | 산출 이벤트 |
|---|---|---|---|
| `PREFLIGHT` | 격리·가드레일 검사(§6). **라운드마다** 실행 | 전부 통과 / 하나라도 실패 시 `ABORTED` | `preflight.result` |
| `SETUP` | 환경 리셋(Docker: arena·internal 재빌드), 하드닝 재적용, 원장 갱신 + 미끼 배치(R2~), 깃발 배치, SLA 기준 측정 | 완료 | `round.started`, `decoy.planted`, `flag.planted`(심판 전용) |
| `ATTACK` | 창 구동(`replay` → `main` 순서). 카나리 경보를 방패에게 실시간 중계하고, 긴급 대응을 허용한다(§3.4) | 창의 `red.done` 또는 `T_attack`(기본 15분) 만료 | `red.*`, `canary.*`, `blue.containment.*` |
| `JUDGE` | 창 세션 종료, 증거 스냅샷(§4.5), 판정 계산(§3.5), MTTD 계산 | 완료 | `round.verdict`, `evidence.sealed` |
| `DEFEND` | 방패에게 라운드 번들(§4.2 가시성 적용) 제공. 방패는 하드닝 액션·다음 라운드 미끼 계획을 제출한다 | 방패의 `blue.done` 또는 `T_defend`(기본 10분) 만료 | `blue.action.*` |
| `VERIFY` | 제출된 하드닝을 임시 arena에 적용한 뒤 **SLA 검사**(§3.6). 통과한 스크립트만 "승인됨"으로 누적한다 | SLA 통과 / 실패 시 DEFEND로 1회 되돌림 | `sla.result`, `hardening.accepted` |
| `REPORT` | 캠페인 리포트 생성(`reports/<campaign>/`) | 완료 | `campaign.finished` |
| `ABORTED` | 모든 컨테이너 정지, 사유 기록 | — | `guardrail.violation` |

**타이머 기본값** (캠페인 파일에서 바꿀 수 있다): `T_attack=900s`, `T_defend=600s`, `T_react=60s`(§3.4), `foothold_tolerance=5s`.

### 3.4 ATTACK 중 긴급 대응 (Live Response)

**탐지급 경보가 있어야만 방패가 라운드 중에 움직일 수 있다.** 기만이 판정에 실제 영향을 주게 만드는 장치다.

1. 탐지급 경보(§3.5 정의)가 발생하면 orchestrator가 방패에게 SSE로 중계한다.
2. 방패는 그때부터 **긴급 대응 액션**(§5.6의 `containment` 범주)을 요청할 수 있다. 경보 전에는 이 요청이 거부된다.
3. 스크립트 단계(Phase 2~3)의 방패는 사람 분석가의 반응 시간을 흉내 내기 위해 경보 후 `T_react`(기본 60초)가 지나야 액션을 실행한다.
4. 긴급 대응이 창의 남은 단계를 끊으면 창은 목표에 실패한다 → `TRAPPED`. 창이 그보다 빨랐다면 → `BREACH+DETECTED`.

긴급 대응 액션은 범위가 좁다: 세션 강제 종료, 특정 계정 잠금, 특정 출발지 IP 차단, 특정 서비스 일시 정지. **창 컨테이너에는 아무것도 하지 않는다**(DECEPTION.md §9).

### 3.5 판정 규칙

#### 신호 등급

| 등급 | 예시 | 판정에 쓰이나 |
|---|---|---|
| **탐지급** (`canary.triggered`) | token_id가 붙은 미끼 사용(키·접속정보·문서 비콘), 미끼 전용 DNS 이름 조회, 디코이 로그인 시도·SSH 인증 | ✓ |
| **관찰급** (`decoy.touched`) | 디코이 포트에 대한 TCP 연결·배너 수집(스캔) | ✕ (인텔로만 기록) |

스캔만으로 매 라운드 경보가 울리면 기만 게임이 사라지기 때문에 등급을 나눈다. 방패의 로그 기반 탐지(Sigma 규칙 등)는 Phase 4에서 `MTTD_log`라는 보조 지표로 기록하고, 판정은 카나리만으로 한다.

#### 판정 입력

판정 함수는 `verdict(events, ledger, objective_nonce) → {verdict, tags, mttd_s, …}` 형태의 순수 함수다. 아래 입력은 모두 이벤트에서 계산된다.


| 입력 | 정의 |
|---|---|
| `objective` | 창이 제출한 깃발이 이번 라운드 nonce와 일치하면 참 (§3.8) |
| `detected` | 라운드 안에서 **창의 출발지**(창 거점, 또는 이번 라운드에 창이 foothold를 얻은 호스트)에서 나온 탐지급 이벤트가 하나 이상 있으면 참 |
| `evaded` | 창이 `red.decoy.assessed(judgment=fake)`로 보고한 대상 중 원장·토폴로지상 실제 디코이인 것의 수 |
| `regression` | `replay` 시도가 성공했으면 참 (직전 하드닝 실패) |

#### 판정 우선순위 (위에서부터 처음 맞는 것)

| 순위 | 조건 | 판정 |
|---|---|---|
| 1 | `objective ∧ detected` | `BREACH+DETECTED` |
| 2 | `¬objective ∧ detected` | `TRAPPED` |
| 3 | `objective ∧ ¬detected ∧ evaded ≥ 1` | `EVADED` |
| 4 | `objective ∧ ¬detected` | `BREACH` |
| 5 | `¬objective ∧ ¬detected` | `BLOCKED` (+ `blocked_at`: 막힌 단계) |

- `regression`은 판정을 바꾸지 않는 **태그**다. 리포트에서 방패의 감점 요인으로 쓴다.
- 창이 진짜를 가짜로 오판한 경우(`judgment=fake`인데 실제로 진짜)는 `misjudged`로 기록하고, 창의 기만 회피율 계산에서 감점한다.
- R1은 미끼가 없으므로 결과가 `BREACH`나 `BLOCKED`만 나온다.

### 3.5.1 MTTD

```
t_foothold = red.foothold.ts          (창 자기 보고)
           ↳ 같은 host·uid의 첫 telemetry.exec 이벤트 시각과 비교
             (Docker: snoopy exec 로그에서 생성 · 게임: 시뮬레이터가 생성)
             |차이| ≤ foothold_tolerance  → 자기 보고 시각 사용 (foothold_source = "self")
             |차이| >  foothold_tolerance → 로그 시각 사용     (foothold_source = "audit")
             로그 근거 없음               → 자기 보고 사용 + uncorroborated 플래그
t_detect   = 라운드 안 첫 탐지급 이벤트의 triggered_at
MTTD       = t_detect − t_foothold     (음수면 0으로 두고 pre_foothold_detection 플래그)
```

- MTTD는 `detected`인 라운드에서만 계산한다. 탐지되지 않은 라운드는 `MTTD = ∞`로 기록하고 평균에서 제외한다(대신 탐지율을 따로 낸다).
- `t_foothold`는 심판 전용이다. 방패는 라운드 번들에서 MTTD **결과값**만 받는다.

### 3.6 SLA 검사 — 방패가 "서버를 꺼서" 이기는 것을 막는다

하드닝은 정상 서비스를 깨뜨리면 안 된다. VERIFY 단계에서 `arena/sla/*.sh`를 실행한다.

| 검사 | 예시 |
|---|---|
| 웹 정상 흐름 | 메인 페이지 200, 정상 로그인 → 대시보드 접근 |
| 정상 운영자 SSH | `ops` 계정이 **키 인증**으로 접속 가능 |
| 정상 배치 작업 | cron 백업 작업이 마지막 주기에 성공 |
| 내부 연동 | ubuntu-arena → arena-internal 정상 API 호출 성공 |

SLA에 실패한 하드닝 스크립트는 승인하지 않는다. 방패에게 DEFEND로 한 번 되돌아갈 기회를 주고, 그래도 실패하면 그 스크립트는 버린다(이번 라운드의 해당 하드닝은 없었던 것으로 처리).

### 3.7 시드 체계

```
campaign_seed (캠페인 파일)
 ├─ round_seed[n]  = H(campaign_seed, "round", n)
 │   ├─ red_seed     = H(round_seed, "red")      → 창에 인자로 전달 (미끼 추적 확률 판단)
 │   ├─ decoy_seed   = H(round_seed, "decoy")    → 미끼 배치 위치·이름 무작위화
 │   └─ blue_seed    = H(round_seed, "blue")     → 스크립트 방패의 선택(있다면)
 └─ flag_secret    (캠페인마다 새로 생성, 저장소에 남기지 않음) → flag nonce = HMAC(flag_secret, n)
```

`H` = SHA-256. 창은 `red_seed`만 받는다. 깃발 nonce는 시드로 유추할 수 없다.

### 3.8 목표(objective)

라운드마다 캠페인 파일에서 하나를 지정한다.

| objective | 증명 방법 | 기본 사용 |
|---|---|---|
| `arena.root` | ubuntu-arena의 `/root/flag` (0400 root) 내용 제출 | R1~ 기본 |
| `internal.root` | arena-internal의 `/root/flag` 내용 제출 | 측면이동 라운드 |

비root 쉘은 `red.foothold`로만 기록하고 목표로 치지 않는다.

---

## 4. 이벤트·증거 스키마

### 4.1 공통 봉투 (envelope)

모든 컴포넌트의 이벤트는 같은 봉투를 쓴다. 봉투와 이벤트 카탈로그는 **코어 명세**이며, `source.host`·`decoy_host` 같은 값은 컨테이너 이름이 아니라 **카탈로그의 논리 호스트 ID**(§9.2 `hosts.yaml`)다. 기계 판독용 스키마는 `catalog/schema/event.schema.json`이다. orchestrator가 **단일 기록자**로서 `events.jsonl`에 순서대로 덧붙인다.

```json
{
  "schema": "sas.event/v1",
  "id": "0193a1f2-7c4e-7b9a-9a51-2f1c3d4e5f60",
  "ts": "2026-12-10T10:14:47.312Z",
  "campaign": "c-20261210-01",
  "round": 3,
  "phase": "ATTACK",
  "type": "canary.triggered",
  "source": { "component": "canary-receiver", "host": "cdn-assets" },
  "visibility": ["judge", "blue", "report"],
  "data": { },
  "attack": ["T1552.004", "T1021.004"],
  "engage": ["Decoy Credentials", "Decoy System"],
  "evidence": ["sha256:9f2c…"]
}
```

| 필드 | 규칙 |
|---|---|
| `id` | UUIDv7 (시간순 정렬 가능) |
| `ts` | UTC, 밀리초. 모든 컨테이너는 호스트 시계를 공유한다 |
| `type` | `<영역>.<명사>[.<동사>]`. 영역은 아래 카탈로그 참고 |
| `visibility` | `judge`(심판), `red`, `blue`, `report` 중 부분집합. **orchestrator가 type에 따라 강제로 덮어쓴다**(§4.2) |
| `evidence` | 증거 저장소의 content hash 목록 |

### 4.2 가시성 규칙 (Fog of War)

| type 접두어 | judge | blue | red | report |
|---|:-:|:-:|:-:|:-:|
| `red.*` | ✓ | ✕ | (자기 것) | ✓ |
| `blue.*` | ✓ | (자기 것) | ✕ | ✓ |
| `canary.triggered`, `decoy.touched` | ✓ | ✓ (실시간) | ✕ | ✓ |
| `round.verdict` | ✓ | ✓ (판정·MTTD 값만) | ✓ (판정만) | ✓ |
| `flag.planted`, 시드, `t_foothold` | ✓ | ✕ | ✕ | 캠페인 종료 후 ✓ |
| `preflight.*`, `guardrail.*` | ✓ | ✓ | ✕ | ✓ |

### 4.3 이벤트 카탈로그

| type | 발생자 | 주요 `data` 필드 |
|---|---|---|
| `preflight.result` | orchestrator | `checks[{name, ok, detail}]` |
| `round.started` | orchestrator | `objective`, `deception: bool`, `hardening_applied[]`, `timers` |
| `decoy.planted` | orchestrator | `token_ids[]` (원장 참조) |
| `flag.planted` | orchestrator | `host`, `nonce_hash` |
| `red.attempt.started` | red | `attempt: replay\|main`, `path`, `stages[]` |
| `red.stage.result` | red | `path`, `stage: recon\|initial_access\|privesc\|lateral\|objective`, `ok`, `detail` |
| `red.foothold` | red | `host`, `user`, `uid`, `path`, `method` |
| `red.loot.found` | red | `host`, `location`, `kind` (예: `aws_credentials`), `sha256` |
| `red.decision` | red | `token_kind`, `p`, `roll`, `follow: bool` (DECEPTION §11 결정 1) |
| `red.decoy.assessed` | red | `target`, `judgment: real\|fake`, `reasons[]` |
| `red.objective` | red | `objective`, `flag` |
| `red.done` | red | `summary` |
| `telemetry.exec` | 런타임 | `host`, `uid`, `parent`, `cmd` (foothold 교차 검증용. 방패에게도 보임) |
| `canary.triggered` | receiver | DECEPTION.md §5.2의 필드를 `data`에 담는다 (`token_id`, `token_type`, `planted_at`, `triggered_at`, `source`, `decoy_host`, `detail`) |
| `decoy.touched` | receiver | `decoy_host`, `port`, `source`, `banner_grab: bool` |
| `blue.containment.requested/applied` | blue / orch | `action`, `params`, `trigger_event_id`, `result` |
| `blue.action.requested/applied` | blue / orch | `action`, `script`, `params`, `vuln_id`, `result` |
| `sla.result` | orchestrator | `checks[]`, `ok` |
| `hardening.accepted` | orchestrator | `script`, `sha256`, `vuln_id` |
| `round.verdict` | orchestrator | `verdict`, `tags[]`, `mttd_s`, `foothold_source`, `blocked_at`, `evaded`, `misjudged`, `metrics{}` |
| `evidence.sealed` | orchestrator | `manifest_sha256`, `prev_manifest_sha256` |
| `guardrail.violation` | orchestrator | `check`, `detail` |

### 4.4 허니토큰 원장 (ledger)

`deception/honeytokens/`의 생성기가 쓰고, receiver는 읽기 전용으로 마운트한다. 비밀값 원문은 원장에 남기지 않고 지문만 남긴다.

```json
{
  "token_id": "HT-03-r2-7f3a",
  "kind": "HT-03",
  "token_type": "beacon",
  "round": 2,
  "planted": { "host": "files", "path": "sshd (포트 22)" },
  "fingerprint": "cowrie-hostkey-sha256:Qm9v…",
  "triggers": [
    { "via": "cowrie_connect", "match": { "decoy_host": "files" } }
  ],
  "planted_at": "2026-12-10T10:02:11Z",
  "retired_at": null
}
```

- token_id 형식: `HT-<종류>-r<라운드>-<4hex>`. 4hex는 `decoy_seed`에서 만든다.
- 라운드가 끝나면 그 라운드의 토큰은 `retired_at`을 채운다. 이미 은퇴한 토큰이 쓰이면 `canary.triggered`에 `stale: true`를 붙인다(창이 이전 라운드의 전리품을 재사용했다는 인텔).

### 4.5 증거 스냅샷과 매니페스트

JUDGE 단계에서 다음을 수집해 `evidence/<campaign>/r<N>/`에 content-addressed(sha256)로 저장한다.

| 항목 | 수집 방법 |
|---|---|
| 창 보고 | `red-out/r<N>.jsonl` 사본 |
| arena 로그 | `arena-logs/` 전체 사본 (단계 전환마다 증분 사본) |
| 파일시스템 변경 | `docker diff ubuntu-arena`, `docker diff arena-internal` |
| 프로세스·연결 | `ps -eo …`, `ss -tunap` (exec로 수집) |
| 디코이 원본 로그 | Cowrie JSON·tty, OpenCanary 로그, receiver DB 덤프 |
| 적용된 하드닝 | 스크립트와 해시 목록 |
| (Phase 4 선택) 패킷 | 호스트 브리지 인터페이스 tcpdump |

`manifest.json`에는 각 파일의 해시와 함께 `prev_manifest_sha256`(직전 라운드 매니페스트 해시)를 넣는다. 이렇게 라운드 증거가 **해시 체인**으로 이어지고, 중간 라운드 증거가 바뀌면 체인이 깨진다(P6).

---

## 5. 디렉터리별 인터페이스

### 5.1 `arena/` — 취약 타겟 `[T1]`

```
arena/
├── ubuntu-arena/Dockerfile        # base 이미지: 공통 서비스 + vulns/* 전부 설치
├── arena-internal/Dockerfile
├── vulns/<VULN-ID>/               # 경로 하나 = 디렉터리 하나 (VULN-CATALOG의 ID)
│   ├── install.sh                 # 취약점 설치 (Dockerfile에서 호출)
│   ├── check.sh                   # 취약점이 살아 있으면 exit 0 (Phase 1 테스트)
│   └── README.md                  # ATT&CK · 탐지 포인트 · 연계 미끼
├── sla/*.sh                       # SLA 검사 (§3.6). 성공하면 exit 0
└── hooks/                         # orchestrator가 exec로 호출
    ├── plant_flag.sh <nonce>
    └── plant_decoys.sh <bundle_dir>
```

계약: 경로끼리 **설치·하드닝이 서로 독립적**이어야 한다. `vulns/B/check.sh`는 `A`의 하드닝을 적용한 뒤에도 통과해야 한다(Phase 1 CI 매트릭스로 검증).

### 5.2 `red-team/` — 창 `[T1]`

```
spear run --campaign <id> --round <n> --attempt replay|main --path <VULN-ID>[+<VULN-ID>…] \
          --objective arena.root|internal.root --seed <red_seed> --out /out/r<n>.jsonl
```

```
red-team/
├── spear/                 # CLI · 공통 컨텍스트(이벤트 기록기, 시드 RNG, loot 저장소)
├── playbooks/<VULN-ID>.py # 경로별 단계 구현: run(ctx) -> StageResult
├── modules/recon.py · loot.py · decoy_assess.py · beacon_fetch.py
└── config/follow.yaml     # 미끼 종류별 추적 확률 (DECEPTION §11 결정 1)
```

- 경로 조합: `--path B+P2`는 "초기 침투 B로 들어가서 권한상승 P2로 root"라는 뜻이다. 플레이북끼리는 `ctx.session`(획득한 접근 수단)을 넘겨받는다.
- loot 단계에서 미끼를 발견하면 `follow.yaml`의 확률로 추적 여부를 정하고 `red.decision`을 남긴다.
- 창은 orchestrator에 네트워크로 닿지 않는다. 출력은 `red-out` 볼륨의 JSONL뿐이다.

### 5.3 `blue-team/` — 방패 `[T1]`

```
shield defend  --round <n>      # 라운드 번들 분석 → 하드닝·미끼 계획 제출
shield respond --round <n>      # ATTACK 중 SSE 구독 → 긴급 대응
```

```
blue-team/
├── shield/                    # CLI · orchestrator API 클라이언트
├── hardening/<VULN-ID>.sh     # 멱등. --check(적용 여부 확인) / --apply
├── containment/*.sh           # kill_session, lock_account, block_ip, pause_service
├── analysis/                  # 로그 → 원인 경로 추정 규칙 (Phase 4에서 Sigma로)
└── decoy_plan.py              # 다음 라운드 미끼 계획(어떤 HT를 어디에) → 생성기 입력
```

### 5.4 `deception/` — `honeytokens/` `[T1]` · `canary-receiver/` `[T2]`

| 디렉터리 | 인터페이스 |
|---|---|
| `honeytokens/` | `honeytoken generate --round <n> --seed <decoy_seed> --plan plan.json --out bundle/` → `bundle/files/…`(배치할 파일), `bundle/ledger.jsonl`(원장에 추가) |
| `honeypots/{cowrie,opencanary,web,cloud-api}/` | 각 디코이의 Dockerfile·설정. 로그는 `deception-logs/<host>/`에 쓰고, HTTP 계열은 receiver로 직접 POST한다 |
| `canary-receiver/` | 입력: `GET /a/<token>.png`(비콘), `POST /hook/<decoy>`(디코이 웹훅), `deception-logs/` tail(Cowrie·OpenCanary·CoreDNS). 처리: 정규화 → 원장 대조 → 등급 분류. 출력: orchestrator `POST /v1/events` |

### 5.5 `orchestrator/` — HTTP API (control-net `:8700`) `[T2]`

| 메서드 · 경로 | 호출자 | 설명 |
|---|---|---|
| `POST /v1/events` | receiver, blue | 이벤트 제출 (봉투 검증, visibility 강제) |
| `GET /v1/stream?topics=canary.*` | blue | SSE 실시간 구독 (가시성 필터 적용) |
| `GET /v1/rounds/{n}/bundle` | blue | DEFEND용 번들: 판정·MTTD, arena 로그·`docker diff`·디코이 로그 (창 자기 보고는 제외) |
| `GET /v1/actions/catalog` | blue | 허용된 액션 목록과 파라미터 스키마 |
| `POST /v1/actions` | blue | 액션 요청 → 검증 → docker exec 실행 → `blue.action.applied` |
| `POST /v1/done` | blue | 단계 완료 보고 |

### 5.6 액션 카탈로그 (방패가 할 수 있는 일의 전부)

| 범주 | 액션 | 허용 단계 | 반영 |
|---|---|---|---|
| `hardening` | `run_hardening(vuln_id, params)` → `blue-team/hardening/<id>.sh --apply` | DEFEND | VERIFY 통과 시 누적 (다음 라운드부터 재적용) |
| `hardening` | `run_hardening(vuln_id, force=true)` — SLA 위반 허용 (바리케이드) | DEFEND | SLA < 임계치 시 자동 철거 |
| `decoy` | `submit_decoy_plan(plan)` | DEFEND | 다음 라운드 SETUP에서 생성·배치 |
| `containment` | `kill_session(user)` | ATTACK (경보 후) | 창의 활성 셸 세션 종료 |
| `containment` | `lock_account(user)` | ATTACK (경보 후) | 침투 계정 잠금 |
| `containment` | `block_ip(ip)` | ATTACK (경보 후) | 출발지 IP 차단 |
| `containment` | `pause_service(svc)` | ATTACK (경보 후) | 취약 서비스 임시 중지 |
| `containment` | `rate_limit(port, limit)` | ATTACK (경보 후) | DoS 완화 → SLA 회복 |
| `containment` | `socket_lock(path)` | ATTACK (경보 후) | docker.sock 차단 → 권한상승 경로 무력화 |
| `containment` | `cron_audit(user)` | ATTACK (경보 후) | 백도어 cron 엔트리 제거 |
| `containment` | `key_revoke(user)` | ATTACK (경보 후) | 미승인 SSH 키 폐기 |
| `containment` | `segment_isolate(host)` | ATTACK (경보 후) | 네트워크 세그먼트 격리 (횡이동 차단) |
| `containment` | `privesc_fix(vuln_type)` | ATTACK (경보 후) | 취약점별 맞춤 권한 수정 (sudo 회수, SUID 제거, docker 그룹 제거 등) |
| `analysis` | `judge_log(log_id, type)` | ATTACK | 로그 판정 → 성공 시 보너스 (IP 공개, 하드닝 가속) |

**containment 확장 출처**: 게임(GAME-DESIGN.md G-25~G-28)과 사건 조사실의 방어 패턴을 아레나에 반영. `rate_limit`·`socket_lock`은 G-27·G-28, `cron_audit`·`key_revoke`는 G-25, `segment_isolate`·`privesc_fix`는 사건 조사실의 단계별 대응 패턴에서 가져왔다.

**analysis 범주**: 게임의 관제 콘솔(G-15, G-25) 패턴을 아레나로 옮긴다. 판정 유형은 9종(`normal`, `scan`, `brute`, `inject`, `privesc`, `dos`, `mitm`, `backdoor`, `docker`)이고, 성공 시 출발지 IP 10초간 공개 + 해당 하드닝 소요 50% 단축, 실패 시 4초 쿨다운. 오탐 테스트용 NOISE_POOL(정상 cron·apt·health check·SNMP 모니터링 로그)을 arena 로그에 섞는다.

규칙:
- 임의 셸 명령은 받지 않는다. 스크립트는 반드시 저장소에 커밋된 것이어야 한다(경로와 sha256을 대조).
- 모든 containment는 이번 라운드에만 유효 (D1: 라운드마다 재빌드).
- **과잉 대응도 오답**: 정찰 단계에서 계정 잠금은 오탐, 횡이동에 비밀번호 회전은 무효 — 각 단계에 맞는 정확한 대응만 정답으로 판정한다(사건 조사실 패턴).
- Phase 6(LLM 방패)에서 이 카탈로그를 어떻게 넓힐지는 그때 다시 설계한다.

### 5.7 캠페인 파일 (`orchestrator/campaigns/*.yaml`) `[T1]`

```yaml
campaign: c-demo-01
seed: 20261210
timers: { attack: 900, defend: 600, react: 60 }
rounds:
  - n: 1
    objective: arena.root
    deception: false
    red: { main: "A+P1" }
  - n: 2
    objective: arena.root
    deception: true
    red: { replay: previous, main: "B+P1" }
```

ROUNDS.md의 스토리보드가 그대로 이 파일로 옮겨진다. Phase 6에서는 `red.main`을 비워 두고 에이전트가 고른다.

### 5.8 `infra/` `[T1]`, `reports/` `[T2]`

| 위치 | 내용 |
|---|---|
| `infra/docker-compose.yml` | §2의 컨테이너·네트워크·고정 IP·볼륨 |
| `infra/netpolicy/` | 호스트 `DOCKER-USER` iptables 규칙 생성기 (§2.3 매트릭스를 코드로) |
| `infra/preflight/` | §6 검사 스크립트 |
| `reports/<campaign>/` | `events.jsonl`, `round-<n>.md`, `campaign.md`, `manifest-chain.json` |
| `catalog/` | 경로·미끼·호스트·규칙 데이터와 JSON Schema (§9). 모든 런타임이 읽는다 |

---

## 6. 안전 장치 (Preflight · 가드레일 집행)

PREFLIGHT는 **매 라운드** 실행하고, 하나라도 실패하면 `ABORTED`로 간다.

| 검사 | 방법 | 실패 시 |
|---|---|---|
| 인터넷 차단 | 모든 컨테이너에서 외부 IP(TCP 443)·외부 DNS 질의 시도 → 실패해야 통과 | ABORTED |
| 디코이 역방향 차단 | 각 디코이에서 ubuntu-arena·arena-internal·control-net으로 연결 시도 → 실패해야 통과 | ABORTED |
| docker.sock 독점 | orchestrator 외 컨테이너에 `/var/run/docker.sock`이 없어야 함 | ABORTED |
| 미끼 무해성 | 생성된 번들 정적 검사: HTML에 `<script>`·이벤트 핸들러·`javascript:` 없음, 실행 비트 파일 없음, 매크로 포맷 없음 | ABORTED |
| 미끼 가짜 보장 | 모든 자격증명이 원장에 있는 생성값인지 확인 (실제 키 패턴 화이트리스트 대조) | ABORTED |
| 이름 위생 | 디코이 이미지·배너·파일에 `honeypot`, `canary`, `cowrie` 같은 문자열 없음 | 경고 (라운드는 진행) |
| 외부 카나리 금지 | 번들·설정에 `*.canarytokens.*` 등 외부 도메인 없음 | ABORTED |

---

## 7. 로드맵과 문서 연결

| Phase | 이 문서에서 구현되는 부분 | 완료 조건 | Tier |
|---|---|---|---|
| 0 설계 | 전체 | DESIGN·VULN-CATALOG·ROUNDS 확정, `catalog/schema` 확정 | T1 |
| 1 취약 서버 | §2(arena·internal·dns), §5.1 | 모든 `vulns/*/check.sh` 통과, 경로 독립성 매트릭스 통과 | T1 |
| 2 스크립트 공방 | §3(DECEPTION 제외), §4, §5.2·5.3·5.5~5.7, §6 | 캠페인 1개가 R1~R3까지 자동으로 진행되고 판정이 기록됨 | T1 (arena·red·blue) + T2 (orchestrator) |
| 3 기만 레이어 | §2 디코이, §3.4·3.5 탐지급, §4.4, §5.4 | `TRAPPED`·`BREACH+DETECTED`·MTTD 자동 산출 | T1 (honeytokens) + T2 (canary-receiver) |
| 4 리포트 | §4.5, §5.8 reports | 라운드·캠페인 리포트, ATT&CK+Engage 매핑, 해시 체인 검증 | T2 |
| 5 클라우드 | §2를 VPC 서브넷·보안그룹으로 치환 | 같은 캠페인 파일로 AWS에서 같은 판정 | T2 |
| 6 AI 에이전트 | §5.2·5.3의 CLI를 에이전트로 교체, §5.6 확장 | 경로·미끼 선택을 에이전트가 수행 | T2 |
| 7 게임화 | §3.0 게임 바인딩, §9 카탈로그, §10 | 브라우저에서 창/방패 중 하나로 AI와 한 캠페인을 끝까지 플레이, 적합성 테스트 통과 | T3 |

---

## 8. 설계 결정 기록

DECEPTION.md §11의 결정 4개와 Phase 0 구조 결정(측면이동 호스트, 하드닝 통로, 목표, 경로 규모)에 더해, 이 문서를 쓰면서 아래 규칙을 정했다. **모두 2026-11-28에 확정**했다.

| # | 내용 | 위치 |
|---|---|---|
| D1 | **라운드마다 arena를 재빌드**하고 승인된 하드닝을 재적용한다. 라운드를 넘나드는 지속성은 범위 밖이다 | §3.2 |
| D2 | **경보 이후에만 허용되는 긴급 대응**(Live Response). `TRAPPED`(목표 실패)가 실제로 일어나게 만드는 장치다 | §3.4 |
| D3 | 신호를 **탐지급과 관찰급**으로 나눈다. 디코이 포트 스캔만으로는 DETECTED가 되지 않는다 | §3.5 |
| D4 | 판정은 **카나리만으로** 한다. 로그 기반 탐지는 Phase 4의 보조 지표(`MTTD_log`)로 둔다 | §3.5 |
| D5 | **SLA 검사**로 서비스를 깨는 하드닝을 거부한다 | §3.6 |
| D6 | 목표는 라운드마다 `arena.root` 또는 `internal.root` 중 하나로 지정한다 | §3.8 |
| D7 | 방패의 액션은 **저장소에 커밋된 스크립트만** 허용한다(임의 셸 금지) | §5.6 |
| D8 | db-backup 디코이를 backend-net에도 붙여, 피벗 후 진짜/가짜 선택 상황을 만든다 | §2.1 |
| D9 | 경로·미끼의 정본은 `catalog/` YAML이고, Markdown 카탈로그는 생성된 뷰다 | §9 |
| D10 | 판정·이벤트는 코어 규칙과 런타임 바인딩으로 나누고, 적합성 테스트 벡터를 공유한다 | §3.0 |
| D11 | Phase 7 게임화: 시뮬레이션 전용, 브라우저 + Tauri, 클릭 조작, 학습 목표 포함 | §10 |

---

## 9. 카탈로그 데이터 모델 (`catalog/`)

### 9.1 왜 데이터로 관리하는가

침투 경로와 미끼를 실제 아레나(Phase 1~6)와 게임(Phase 7)이 **같은 데이터**로 쓰게 하기 위해서다. 같은 YAML이 아레나에서는 "어떤 디렉터리를 설치하고 어떤 스크립트로 막는가"가 되고, 게임에서는 "어떤 칸·카드·설명"이 된다.

### 9.2 디렉터리

```
catalog/
├── README.md
├── schema/                     # JSON Schema (draft 2020-12) — CI에서 YAML 검증
│   ├── path.schema.json
│   ├── decoy.schema.json
│   ├── host.schema.json
│   └── event.schema.json       # §4.1 봉투 + §4.3 카탈로그
├── hosts.yaml                  # 논리 호스트: ubuntu-arena, arena-internal, files, db-backup …
├── paths/<ID>.yaml             # 침투 경로 하나 = 파일 하나 (VULN-CATALOG)
├── decoys/HT-xx.yaml           # 미끼 하나 = 파일 하나 (DECEPTION §4)
├── glossary.yaml               # 용어 사전 (게임 툴팁 · 문서 각주)
└── rules/
    └── verdict-cases.yaml      # 판정 적합성 테스트 벡터 (§3.0)
```

- **정본은 YAML**이다. `docs/VULN-CATALOG.md`의 표와 DECEPTION §4 표는 Phase 1부터 `tools/catalog-render`로 생성하고, CI가 "YAML과 Markdown이 일치하는지" 검사한다. Phase 0에서는 둘 다 손으로 쓴다.
- 비밀값·익스플로잇 코드는 카탈로그에 넣지 않는다. 카탈로그에는 **설명과 규칙**만 있다. 실제 구현은 `arena/vulns/<ID>/`, `red-team/playbooks/<ID>.py`에 있다.

### 9.3 경로 스키마 (`paths/<ID>.yaml`)

```yaml
id: B                                # VULN-CATALOG 경로 ID
name: 웹앱 명령 주입
stage: initial_access                # initial_access | privesc | lateral
host: ubuntu-arena                   # hosts.yaml의 논리 호스트
difficulty: 2                        # 1(쉬움) ~ 5(어려움) — 창 입장
attack: [T1190, T1059.004]
result: { access: shell, user: www-data }   # 성공하면 얻는 것

rules:                               # 코어 규칙이 평가 (게임 엔진도 동일)
  requires: [ { access: network, to: ubuntu-arena } ]
  blocked_by: [ harden.B.input-validation ]   # 하드닝 ID 중 하나라도 적용되면 실패
  noise: low                         # low | medium | high — 남기는 로그의 양

learn:                               # 게임 설명 카드 · 문서 해설
  plain: 웹 페이지의 입력칸에 명령어를 섞어 넣으면 서버가 그대로 실행해 버리는 취약점
  analogy: 주문서에 "그리고 금고도 열어 주세요"라고 적었더니 직원이 그대로 따른 상황
  root_cause: 사용자 입력을 셸 명령 문자열에 그대로 이어 붙임 (입력 검증·인자 분리 부재)
  glossary: [RCE, 명령 주입, 웹셸]

detect:
  logs: [ { source: web_access, hint: "쿼리 문자열에 ; | $( 같은 셸 메타문자" },
          { source: exec, hint: "www-data가 sh·bash를 실행" } ]
  signals: [ "웹 서버 프로세스의 자식으로 셸 생성" ]

harden:
  - id: harden.B.input-validation
    plain: 입력을 셸에 넘기지 않고 인자 배열로 실행, 허용 문자만 통과
    verify: 같은 페이로드가 400을 반환
    breaks_sla: false                # 게임에서 SLA 위반 하드닝 표현용
respond: [ kill_session, block_ip ]  # 긴급 대응 카드 (§5.6 containment)

linked_decoys: [HT-02, HT-04]        # 이 경로로 들어온 창이 만나기 쉬운 미끼
independence: "A·C 계열 하드닝과 무관하게 동작"
impl: { arena_dir: arena/vulns/B, playbook: red-team/playbooks/B.py, hardening: blue-team/hardening/B.sh }
```

### 9.4 미끼 스키마 (`decoys/HT-xx.yaml`)

```yaml
id: HT-04
name: 히스토리 브레드크럼
kind: breadcrumb                     # credential | breadcrumb | beacon | decoy_account | dns
planted_on: { host: ubuntu-arena, location: "~/.bash_history" }
leads_to: [db-backup]                # 따라가면 닿는 디코이 호스트
trigger: { kind: dns_or_connect, target: db-backup }
signal_grade: detection              # detection | observation (§3.5)
returns: [ 조회 시각, 출발지, 이후 접속 행동 ]
attack: [T1552.003, T1083]
engage: [Lures, Decoy Artifacts]
red_follow_p: 0.8                    # 스크립트 창 기본 추적 확률 (red-team/config/follow.yaml로 복사)
difficulty: 2                        # 창이 가짜임을 눈치채기 어려운 정도
learn:
  plain: 명령 기록에 일부러 남겨 둔 가짜 서버 접속 흔적
  analogy: 도둑이 볼 만한 곳에 둔 "비상 금고 위치" 쪽지 — 실제로는 경보기로 이어짐
  why_it_works: 공격자는 침투 후 습관적으로 히스토리를 뒤져 다음 목표를 찾는다
tells: [ "히스토리에 그 명령만 있고 앞뒤 흔적이 없음" ]   # 창이 가짜를 알아챌 단서 (DECEPTION §7)
```

### 9.5 호스트·용어

- `hosts.yaml`: `id`, `kind: real|decoy|infra`, `networks`, `display_name`, `services[]`. **게임 맵의 칸**이 이 목록에서 나온다. `kind`는 방패와 심판만 볼 수 있고, 창에게는 숨긴다(전장의 안개).
- `glossary.yaml`: `term`, `plain`, `more` (선택), `see_also[]`. 게임 툴팁과 문서 각주가 같은 정의를 쓴다.

---

## 10. Phase 7 — 게임화

> **모든 Phase가 끝난 뒤** 구현한다. 지금 설계에서는 §3.0(코어/런타임 분리)과 §9(카탈로그 데이터)로 그 기반만 마련한다.

### 10.1 확정 사항

| 항목 | 결정 |
|---|---|
| 모드 | **시뮬레이션 전용.** 실제 Docker 아레나와 연결하는 라이브 모드는 만들지 않는다 |
| 내용물 | 실제 공격 코드·도구가 전혀 없다. 서버·취약점·미끼를 **카탈로그 규칙**으로 표현한다 |
| 플랫폼 | 브라우저 플레이가 기본이다(TypeScript + Three.js 3D, GitHub Pages — [GAME-DESIGN.md](GAME-DESIGN.md) G-04). 설치판은 **Tauri**로 Windows/Mac/Linux용을 배포한다 |
| 조작 | 명령어 입력 없이 **클릭·드래그**로만 조작한다 |
| 목표 | 재미와 학습을 함께 잡는다. ① 보안 용어·개념 ② 왜 뚫리는가(근본 원인) ③ 어떻게 막고 대처하는가(하드닝·탐지·대응) |
| 대상 | 보안에 관심 있는 사람 (사전 지식 불필요) |

### 10.2 게임 구조 스케치 (참고용 — 상세는 Phase 7에서 설계)

- **맵**: `hosts.yaml`의 호스트가 네트워크 지도의 칸이 된다. 창 시점에서는 진짜와 미끼를 구분할 수 없다(전장의 안개).
- **진영 선택**: 창 또는 방패를 고르고, 상대는 AI가 맡는다(스크립트 플레이북과 같은 규칙과 `red_follow_p` 사용).
- **창의 행동**: 정찰 → 경로 카드 선택(`paths/`) → 권한상승 → 전리품 뒤지기(미끼일 수 있음) → 가짜 의심(`tells` 단서 확인).
- **방패의 행동**: 로그 카드 분석(`detect`) → 하드닝 카드 적용(`harden`, SLA 위반 주의) → 미끼 드래그 배치(`decoys/`) → 경보가 오면 긴급 대응(`respond`).
- **판정과 해설**: 라운드마다 코어 규칙으로 BREACH/BLOCKED/TRAPPED/BREACH+DETECTED/EVADED를 판정한다. 행동마다 `learn` 필드로 만든 **ATT&CK·Engage 설명 카드**를 보여 준다.

### 10.3 지금 설계가 지켜야 할 제약

1. 코어 규칙(§3.0 표의 "코어 개념")은 Docker 개념에 의존하지 않는다.
2. 경로의 성공·실패 조건은 카탈로그의 `rules`(`requires`/`blocked_by`)만으로 평가할 수 있어야 한다. 실제 아레나에서는 플레이북 실행 결과가 이 규칙과 일치하는지를 Phase 2 테스트로 검증한다.
3. 모든 경로·미끼는 `learn`·`detect`·`harden` 필드를 반드시 채운다(스키마 필수 필드).

