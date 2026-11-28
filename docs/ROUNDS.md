# 라운드 스토리보드 (ROUNDS)

> 캠페인 `c-demo-01`의 R1~R4 라운드별 시나리오를 정의한다.
> 판정 규칙의 정본은 [DESIGN.md §3](DESIGN.md), 경로·미끼의 정본은 `catalog/`의 YAML이다.
> 이 문서는 **세미나 운영자용** 사전 준비 자료다. 수강생(방패 역)에게는 각 라운드 시작 전에 "방패 브리핑"만 배포한다.

| 항목 | 내용 |
|---|---|
| 캠페인 ID | `c-demo-01` |
| 대상 세미나 | 금요 세미나 (IT 비전공자 3인) |
| 총 라운드 | 4 |
| 목표 경로 | 세션 3 초기 침투(A·B·C) → 세션 4 권한상승(P1~P3) → 세션 5 측면이동(L1·L2) |
| 상태 | Phase 0 초안 (P·L 경로 구현 전. R3·R4 세부는 Phase 1 이후 보완) |

---

## 목차

- [캠페인 개요](#캠페인-개요)
- [R1 — 입문: SSH 무차별 대입](#r1--입문-ssh-무차별-대입)
- [R2 — 방어 검증 + 웹 취약점 도입](#r2--방어-검증--웹-취약점-도입)
- [R3 — 조용한 침투: 탐지의 한계](#r3--조용한-침투-탐지의-한계)
- [R4 — 복합 체인: 기만 총동원](#r4--복합-체인-기만-총동원)
- [방패 전략 가이드 (운영자 참고)](#방패-전략-가이드-운영자-참고)

---

## 캠페인 개요

```yaml
campaign: c-demo-01
seed: 20261210
timers:
  attack: 900     # 창 제한 시간 15분
  defend: 600     # 방패 준비 시간 10분
  react: 60       # 경보 후 긴급 대응 시간 1분
rounds:
  - n: 1
    objective: arena.root
    deception: false
    red: { main: "A" }
  - n: 2
    objective: arena.root
    deception: true
    red: { replay: previous, main: "B" }
  - n: 3
    objective: arena.root
    deception: true
    red: { main: "C" }
  - n: 4
    objective: arena.root
    deception: true
    red: { main: "B+P1" }    # Phase 1 경로 P1 구현 후 활성화
```

| R | 목표 | 창의 경로 | 기만 | 핵심 교훈 |
|---|---|---|---|---|
| R1 | arena.root | A (SSH 무차별 대입) | ✗ | 비밀번호 강도의 중요성 |
| R2 | arena.root | B (웹 명령 주입) + A 재연 | ✓ HT-04·HT-06 | 하드닝 지속성, 웹 취약점 |
| R3 | arena.root | C (설정 파일 노출·재사용) | ✓ HT-01·HT-02 | 소음 낮은 공격, 탐지의 어려움 |
| R4 | arena.root | B+P1 (명령 주입→권한상승) | ✓ HT-02·HT-04·HT-05·HT-06 | 연쇄 체인, 기만 종합 |

---

## R1 — 입문: SSH 무차별 대입

**목적**: 아레나 첫 경험. 가장 소음이 큰 공격을 보고, 로그에서 직접 찾아보고, 하드닝 스크립트를 적용해 본다.

### 창 시나리오

경로 A — SSH 약한 비밀번호(deploy/deploy1234). `hydra` 계열 무차별 대입으로 `deploy` 계정 셸 획득 시도. 목표: `arena.root` 플래그 획득.

### 기만 설정

없음. 기만 없이 순수하게 "공격과 방어"에 집중한다.

### 방패 브리핑 (수강생 배포)

```
라운드 1 임무
- 아레나 서버(ubuntu-arena)에 SSH로 로그인을 시도하는 공격이 들어올 예정입니다.
- 10분 안에 아래 질문에 답하고, 하드닝 스크립트를 제출하세요.

질문:
1. /var/log/auth.log에서 무차별 대입 공격이 시작된 시각은?
2. 공격을 막을 하드닝 ID를 하나 이상 고르세요: harden.A.strong-password / harden.A.rate-limit / harden.A.mfa

제출: shield defend --round 1
```

### 판정 조건

| 상황 | 판정 |
|---|---|
| 방패가 `harden.A.strong-password` 적용 → 무차별 대입 실패 | **BLOCKED** |
| 방패가 `harden.A.rate-limit`만 적용 → 차단되지만 오래 걸리면 돌파 가능 | **BREACH** 또는 **BLOCKED** (시드에 따라) |
| 하드닝 미적용 → 창이 비밀번호 획득 → 플래그 탈취 | **BREACH** |

### 세미나 토크 포인트

- auth.log에서 "Failed password … repeated" 패턴 직접 보여 주기
- `fail2ban` 없이 rate-limit이 없으면 15분 안에 뚫릴 수 있음
- **질문**: "공개키 인증으로 바꾸면 무차별 대입이 왜 의미 없어지나?"

---

## R2 — 방어 검증 + 웹 취약점 도입

**목적**: R1 하드닝이 실제로 유지되는지 확인하고, 완전히 다른 공격 경로(웹)를 경험한다. 처음으로 미끼가 등장한다.

### 창 시나리오

1. **재연(replay)**: 경로 A를 다시 시도해 R1 하드닝이 유효한지 검증한다.
2. **주력(main)**: 경로 B — 웹앱 명령 주입으로 `www-data` 셸 획득. 셸을 얻으면 `/var/www/.bash_history`(HT-04)를 발견하고 50% 확률로 `files.arena.internal`에 접근 시도한다.

### 기만 설정

| 미끼 ID | 종류 | 위치 | 발화 조건 | 신호 등급 |
|---|---|---|---|---|
| HT-04 | 브레드크럼 | `/var/www/.bash_history` | `files.arena.internal` DNS 조회 | observation |
| HT-06 | 비컨 | `jenkins-old:80` | 가짜 관리자 웹 로그인 시도 | detection |

HT-04는 SETUP에서 자동 배치. HT-06은 방패가 `submit_decoy_plan`으로 선택하면 배치된다.

### 방패 브리핑 (수강생 배포)

```
라운드 2 임무
- 지난 라운드에서 적용한 SSH 하드닝이 유지되는지 확인하세요.
- 이번엔 웹 서비스에 대한 공격도 들어옵니다.

힌트:
- 웹 접근 로그(access.log)에서 쿼리 문자열에 셸 메타문자(; | $)가 있으면 의심하세요.
- 미끼를 배치할 수 있습니다. 미끼 계획서를 제출하면 다음 라운드에 반영됩니다.

제출: shield defend --round 2
```

### 판정 조건

| 상황 | 판정 |
|---|---|
| A 차단 성공 + B도 하드닝 적용 | **BLOCKED** |
| A 차단 성공, B는 뚫림, HT-04 발화(DNS 조회) | **BREACH+DETECTED** |
| A 차단 성공, B는 뚫림, 탐지 신호 없음 | **BREACH** |
| HT-06 발화 (jenkins-old 로그인 시도) | **TRAPPED** (목표 달성 여부 무관) |

### 세미나 토크 포인트

- "지난 라운드 하드닝이 오늘도 살아 있나?" — 재빌드 후 재적용 개념 설명
- HT-04 발화 → "공격자가 bash history를 뒤지는 습관이 경보를 울렸다"
- **질문**: "명령 주입을 막는 가장 근본적인 방법이 셸을 쓰지 않는 것인 이유는?"

---

## R3 — 조용한 침투: 탐지의 한계

**목적**: 로그인 시도가 단 한 번뿐인 "조용한 침투"를 경험하고, 왜 탐지하기 어려운지 체감한다.

### 창 시나리오

경로 C — 웹 서버 `/var/www/html/.env` 직접 HTTP GET → DB 비밀번호 평문 발견 → 그 비밀번호로 SSH 로그인 1회 성공. 로그에는 "Failed password" 한 줄도 없다.

### 기만 설정

| 미끼 ID | 종류 | 위치 | 발화 조건 | 신호 등급 |
|---|---|---|---|---|
| HT-02 | 자격증명 | `/var/www/html/.env` | db-backup에 접속 시도 | detection |
| HT-01 | 자격증명 | `/var/www/html/deploy.sh` | cloud-api에 AWS API 호출 | detection |

HT-02는 SETUP 자동 배치. HT-01은 방패가 선택하면 추가 배치된다.

**핵심 긴장**: HT-02의 가짜 자격증명과 실제 `.env`의 진짜 자격증명이 같은 파일에 공존한다. 창이 HT-02를 먼저 쓰면 함정에 빠지고, 진짜 비밀번호를 가려내면 조용히 침투한다. `red_follow_p: 0.7` — 70%는 가짜를 먼저 써 본다.

### 방패 브리핑 (수강생 배포)

```
라운드 3 임무
- 이번 공격은 로그인 실패 반복 없이 조용하게 들어옵니다.
- 웹 접근 로그를 집중적으로 보세요.

힌트:
- /.env, /backup/, /config/ 경로에 직접 HTTP GET이 있으면 의심하세요.
- 그 직후 평소에 없던 계정으로 SSH 로그인 성공이 이어지면 연결 지어 보세요.

제출: shield defend --round 3
```

### 판정 조건

| 상황 | 판정 |
|---|---|
| `harden.C.no-expose` 적용 → `.env` HTTP 접근 차단 | **BLOCKED** |
| `.env` 노출, 창이 HT-02 사용 → db-backup 접속 시도 | **TRAPPED** |
| `.env` 노출, 창이 진짜 비밀번호 식별, SSH 로그인 성공, 방패가 웹 로그로 탐지 | **BREACH+DETECTED** |
| `.env` 노출, 창이 진짜 비밀번호 식별, SSH 로그인 성공, 탐지 없음 | **BREACH** |

### 세미나 토크 포인트

- R1·R2와 auth.log 비교: 실패 반복 패턴이 없어 "정상 로그인처럼" 보임
- HT-02 발화 여부에 따라 판정이 갈리는 긴장감 — 70% 확률로 함정에 빠짐
- **질문**: "웹 서버에서 `.env` 접근을 차단하는 방법 두 가지는?"
- **질문**: "비밀번호를 파일에 평문으로 넣지 않으려면 어떻게 해야 하나?"

---

## R4 — 복합 체인: 기만 총동원

**목적**: 여러 경로가 연쇄되는 실전 체인을 경험한다. 창이 미끼를 의심하기 시작하고, 방패는 경보를 받은 뒤 긴급 대응까지 해야 한다.

> **주의**: R4는 경로 P1(권한상승)이 구현된 Phase 1 이후에 활성화한다. 현재는 스토리보드만 확정.

### 창 시나리오

경로 B+P1 — 명령 주입으로 `www-data` 셸 획득 → P1(SUID/sudo 오설정)으로 `root` 권한상승. 셸 획득 직후 `HT-04`(bash history), 권한상승 직후 `HT-05`(가짜 관리자 계정)에 노출된다.

### 기만 설정

| 미끼 ID | 종류 | 위치 | 발화 조건 | 신호 등급 |
|---|---|---|---|---|
| HT-04 | 브레드크럼 | `/var/www/.bash_history` | files DNS 조회 | observation |
| HT-05 | 계정 미끼 | `/etc/passwd` (가짜 관리자 계정 sysadmin) | su/ssh 로그인 시도 | detection |
| HT-06 | 비컨 | `jenkins-old:80` | 로그인 시도 | detection |
| HT-02 | 자격증명 | `/var/www/html/.env` | db-backup 접속 | detection |

### 방패 브리핑 (수강생 배포)

```
라운드 4 임무
- 이번엔 초기 침투 후 권한을 올리는 2단계 공격입니다.
- 경보가 오면 1분 안에 긴급 대응(containment)을 써야 합니다.

경보가 오면 즉시 쓸 수 있는 대응:
  kill_session / lock_account / block_ip

제출: shield defend --round 4 (DEFEND)
       shield respond --round 4 (ATTACK 중 경보 도착 시)
```

### 판정 조건

| 상황 | 판정 |
|---|---|
| B 차단 (harden.B.input-validation) → 체인 시작 불가 | **BLOCKED** |
| B 뚫림, P1 뚫림, 미끼 미발화, 탐지 없음 | **BREACH** |
| B 뚫림, P1 뚫림, HT-05 발화 | **TRAPPED** |
| B 뚫림, P1 뚫림, 방패가 경보 후 `kill_session` 실행 | **BREACH+DETECTED** |

### 세미나 토크 포인트

- 연쇄 체인: "초기 침투가 막히면 권한상승도 없다" — 경로 독립성 개념
- `detection` 등급 미끼(HT-05)가 발화하면 목표와 무관하게 `TRAPPED` — 기만의 가치
- **질문**: "운영 환경에서 root 로그인을 아예 막는 방법은?"

---

## 방패 전략 가이드 (운영자 참고)

> 수강생이 막히면 아래 힌트를 단계별로 준다. 답을 직접 주지 않는다.

### 로그 분석 순서

1. `auth.log` → 반복 실패 패턴 확인 (경로 A 신호)
2. `access.log` → 비정상 경로(`.env`, `/backup/`, `/?cmd=`) 직접 접근 확인 (경로 B·C 신호)
3. 두 로그의 타임스탬프 연결 — 웹 비정상 접근 직후 SSH 로그인 성공이면 경로 C

### 하드닝 선택 우선순위

| 우선순위 | 하드닝 ID | 이유 |
|---|---|---|
| 1순위 | `harden.A.strong-password` | 경로 A를 완전히 차단 |
| 2순위 | `harden.C.no-expose` | 경로 C의 시작점 차단 |
| 3순위 | `harden.B.input-validation` | 경로 B 차단 (R2 이후) |
| 추가 | `harden.A.rate-limit` | A를 느리게 만들어 시간 벌기 |

### 미끼 배치 원칙

- **R2**: HT-06(jenkins-old)을 먼저 배치한다. 창이 웹 셸 이후 내부를 스캔할 때 걸릴 확률이 높다.
- **R3**: HT-02는 자동 배치되어 있으므로 별도로 제출할 필요 없다. HT-01을 추가하면 AWS 키 탈취 시도도 탐지할 수 있다.
- **R4**: HT-05(계정 미끼)를 반드시 배치한다. `detection` 등급이라 발화하면 `TRAPPED` 판정이 나온다.

### 긴급 대응 사용 타이밍

경보가 `detection` 등급이면 1분 타이머가 시작된다. 이 안에:
- `kill_session`: 현재 셸 세션을 강제 종료 (창이 이미 root를 땄다면 무의미)
- `lock_account`: 사용된 계정을 잠금 (다음 로그인 시도 차단)
- `block_ip`: 소스 IP 차단 (창이 IP를 바꾸면 무의미)

가장 빠른 대응 = `kill_session` + `lock_account` 조합. 하나만 써야 하면 `lock_account`.
