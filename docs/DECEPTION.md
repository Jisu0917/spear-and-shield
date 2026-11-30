# 🪤 기만형 허니팟 설계안 (Deception Layer)

> 창과 방패 아레나에 **사이버 기만(Deception)** 을 더하는 설계 문서.
> 방패는 벽을 쌓는 데서 멈추지 않고, **창이 스스로 집어 들 미끼를 깔아** 창의 위치·도구·행동을 역으로 알아낸다.
> 우리는 창 쪽으로 한 발짝도 나가지 않는다. **미끼를 깔고, 신호를 받을 뿐이다.**

| 항목 | 내용 |
|---|---|
| 분류 | 능동 방어(Active Defense) · 사이버 기만(Deception) |
| 프레임워크 | MITRE Engage (기만) + MITRE ATT&CK (공격) |
| 도입 시점 | Phase 3 (스크립트 공방이 돌아간 뒤) |
| 소유 | 🛡️ 방패(blue-team)의 무기고 — `deception/` |
| 상태 | 설계 (Phase 0) |

---

## 목차

0. [핵심 아이디어](#0-핵심-아이디어)
1. [아레나에 기만을 넣으면 달라지는 것](#1-아레나에-기만을-넣으면-달라지는-것)
2. [전체 구조](#2-전체-구조)
3. [구성 요소](#3-구성-요소)
4. [미끼 카탈로그 — 트리거와 돌아오는 정보](#4-미끼-카탈로그--트리거와-돌아오는-정보)
5. [오케스트레이터 통합 — 판정·이벤트·점수](#5-오케스트레이터-통합--판정이벤트점수)
6. [라운드 시나리오 예시](#6-라운드-시나리오-예시)
7. [창의 반격 — 허니팟 식별](#7-창의-반격--허니팟-식별)
8. [ATT&CK · Engage 매핑](#8-attck--engage-매핑)
9. [가드레일 — 넘지 않는 선](#9-가드레일--넘지-않는-선)
10. [구축 로드맵](#10-구축-로드맵)
11. [위험과 열린 질문](#11-위험과-열린-질문)
12. [도구 메모](#12-도구-메모)

---

## 0. 핵심 아이디어

공격자 시스템을 역으로 치는 건 불법이고, 대개 경유지(또 다른 피해자)를 때리게 된다. 그래서 발상을 뒤집는다.

> **진짜처럼 꾸민 함정에 미끼를 깔아 두고, 공격자가 그 미끼를 훔쳐 "자기 쪽에서" 쓰거나 여는 순간 미끼가 우리에게 신호를 보내게 한다.**

집 열쇠 복제본에 위치 추적기를 달아 두고, 도둑이 그 열쇠를 자기 집에 가져가면 위치가 찍히는 것과 같다. 우리가 도둑 집에 들어간 게 아니다.

이 아레나에서 "공격자"는 내 소유의 red-team 컨테이너다. 그러니 법적으로는 무엇을 해도 되지만, **일부러 실제 세계의 합법 경계를 그대로 지킨다.** 그래야 이 설계가 실제 기업 환경에 그대로 옮겨질 수 있는 "포트폴리오"가 된다.

---

## 1. 아레나에 기만을 넣으면 달라지는 것

| | 기만 없음 (기존) | 기만 있음 (추가) |
|---|---|---|
| 방패의 역할 | 뚫린 뒤 로그를 보고 막는다 (사후 대응) | 뚫리는 **도중에** 미끼 경보로 알아챈다 (조기 탐지) |
| 라운드 판정 | `BREACH` / `BLOCKED` | `BREACH` / `BLOCKED` / **`TRAPPED`** |
| 방패가 얻는 정보 | 타겟 서버의 로그뿐 | 창의 **출발지·도구·명령어·시도한 비밀번호·행동 타이밍** |
| 측정 지표 | 막았는가 | **얼마나 빨리 알아챘는가 (MTTD)**, 미끼 적중률, 인텔 수확량 |
| 창의 과제 | 뚫는다 | 뚫는다 + **진짜와 가짜를 구분한다** |
| 공방 구도 | 공격 vs 하드닝 | 공격 vs 하드닝 **+ 기만 vs 기만 회피** (두 번째 군비경쟁) |

> 포인트: 허니팟 경보는 **오탐이 거의 없다.** 정상 사용자는 존재하지도 않는 `db-backup` 서버에 접속할 일이 없으니까.

---

## 2. 전체 구조

### 2.1 네트워크

```
                     ┌──────────────── arena-net (internal: true) ────────────────┐
                     │                                                            │
  🗡️ red-team ───────┼──▶ 🎯 ubuntu-arena (진짜)                                   │
                     │       └ 🍯 허니토큰: deploy.sh (AWS 키), .env,             │
                     │               .bash_history, id_rsa_backup, 급여_2026.html │
                     │                                                            │
                     │    🪤 db-backup      (가짜 MySQL · OpenCanary)              │
                     │    🪤 jenkins-old    (가짜 관리자 웹 · 지문 수집)            │
                     │    🪤 files          (Cowrie SSH · 세션 녹화)               │
                     │    🪤 cloud-api      (가짜 클라우드 API · 키 사용 기록)      │
                     │    📡 cdn-assets     (canary-receiver · 콜백 수신)          │
                     └────────────────────────────┬───────────────────────────────┘
                                                  │ (이벤트만 단방향)
                     ┌──────────── control-net (internal: true) ─────────────────┐
                     │    ⚖️ orchestrator   🛡️ blue-team   🗄️ evidence-store      │
                     └───────────────────────────────────────────────────────────┘
```

- **모든 네트워크는 `internal: true`** — 컨테이너에서 인터넷으로 나가는 길이 없다. 미끼망이 남을 공격하는 발판이 될 수 없다.
- 디코이 호스트는 **창이 닿을 수 있는 arena-net**에 둔다(그래야 미끼를 따라올 수 있다). 대신 디코이 → 진짜 타겟/control-net 방향은 막는다.
- 디코이와 수신기는 **그럴듯한 이름**(`db-backup`, `cdn-assets`)을 Docker DNS alias로 받는다. "honeypot" 같은 단어는 이름·배너·파일 어디에도 쓰지 않는다.
- canary-receiver는 **arena-net과 control-net 양쪽에 붙는 유일한 컨테이너**이며, control-net 쪽으로는 이벤트를 밀어 넣기만 한다.
- 측면이동용 진짜 내부 호스트(`arena-internal`, backend-net), DNS 카나리용 내부 DNS(`arena-dns`)를 포함한 전체 토폴로지는 [DESIGN.md §2](DESIGN.md#2-컨테이너네트워크-아키텍처)에 있다.

### 2.2 정보가 돌아오는 두 갈래

**흐름 A — 함정 안 관찰**: 창이 디코이 호스트에 들어와 명령을 치면 그 세션 전체가 녹화된다.

```
창 ──접속──▶ 🪤 Cowrie(files) ──세션 로그(JSON)──▶ 📡 receiver ──▶ ⚖️ orchestrator
```

**흐름 B — 미끼가 돌아오는 신호 (핵심)**

```
① 방패가 미끼 배치 ─▶ ② 창이 미끼 탈취 ─▶ ③ 창이 미끼를 "자기 쪽에서" 사용 ─▶ ④ 미끼가 콜백
   (ubuntu-arena에)      (loot 수집 단계)       (키로 로그인 / 문서 열기 /           │
                                                 호스트 이름 조회)                  ▼
                                                                         📡 receiver: 누가·언제·무엇으로
```

우리 쪽 동작은 **"미끼 깔기"와 "신호 받기"** 뿐이다.

---

## 3. 구성 요소

| 요소 | 위치 | 하는 일 | 구현 후보 |
|---|---|---|---|
| **허니토큰 생성기** | `deception/honeytokens/` | 고유 ID가 박힌 가짜 키·접속정보·문서를 만들고, 어떤 미끼를 어디에 심었는지 **원장(ledger)** 에 기록 | Python 스크립트 + `ledger.json` |
| **브레드크럼 배치기** | `blue-team/` 플레이북 | 미끼를 ubuntu-arena의 "창이 뒤질 만한 곳"에 심는다 (`.bash_history`, `~/.ssh/config`, `.env`, `/opt/backup/`) | 셸 스크립트 (docker exec) |
| **디코이 SSH** | `deception/honeypots/cowrie/` | 가짜 쉘. 명령어·업로드 파일·시도 비밀번호·세션 tty 녹화 | Cowrie |
| **디코이 서비스** | `deception/honeypots/opencanary/` | 가짜 MySQL·FTP·SMB 등. 접속 시도만으로 경보 | OpenCanary |
| **디코이 관리자 웹** | `deception/honeypots/web/` | 그럴듯한 로그인 페이지. 접속 클라이언트의 UA·헤더·최소 JS 지문 수집, 로그인 시도 기록 | Nginx + 정적 페이지 or FastAPI |
| **가짜 클라우드 API** | `deception/honeypots/cloud-api/` | 가짜 AWS 키가 실제로 "쓰이는" 곳. 어떤 키로 어떤 API를 불렀는지 기록 | FastAPI 목(mock) |
| **DNS 카나리** | arena-net 내부 DNS | 미끼에만 등장하는 호스트명을 누가 조회하면 경보 | dnsmasq 쿼리 로그 or CoreDNS log 플러그인 |
| **카나리 수신기** | `deception/canary-receiver/` | 모든 신호를 받아 **정규화 → 원장과 대조(어떤 미끼인지) → orchestrator로 이벤트 전송** | FastAPI + SQLite(JSONL) |

> 외부 서비스(canarytokens.org)는 쓰지 않는다. 신호가 랩 밖으로 나가는 순간 격리가 깨진다. 같은 개념을 **랩 안에 자가 호스팅**한다.

---

## 4. 미끼 카탈로그 — 트리거와 돌아오는 정보

모든 미끼는 **고유 token_id**를 품는다. 신호가 오면 원장을 보고 "어느 라운드에, 어디에 심은, 어떤 미끼인지"를 즉시 안다.

| ID | 미끼 | 심는 곳 | 트리거 | 돌아오는 정보 |
|---|---|---|---|---|
| HT-01 | 가짜 AWS 액세스 키 (배포 스크립트) | `ubuntu-arena:/var/www/html/deploy.sh` | `cloud-api` AWS API 호출 | 출발지 IP, 시각, 액세스 키 ID, 호출 API 경로 |
| HT-02 | 가짜 DB 접속정보 (`.env` 허니토큰) | `ubuntu-arena:/var/www/html/.env` | `db-backup` 접속 시도 | 출발지 IP, 시각, 사용된 계정명 |
| HT-03 | 가짜 SSH 서버 (Cowrie 허니팟) | `files` 호스트 (포트 22) | `files`로 SSH 접속 | **세션 전체**: tty 로그, 명령어, 업로드 파일, 체류 시간 |
| HT-04 | 히스토리·SSH 브레드크럼 | `ubuntu-arena:/var/www/.bash_history`, `~/.ssh/config`, `~/.ssh/id_rsa_backup` | `files.arena.internal` DNS 조회 | DNS 조회 소스 IP, 시각, 조회된 도메인 |
| HT-05 | 가짜 관리자 계정 (`sysadmin`) | `ubuntu-arena:/etc/passwd` | `sysadmin` 계정 su·ssh 로그인 시도 | 출발지 IP, 시각, 계정명, 인증 방식(su/ssh) |
| HT-06 | 가짜 Jenkins 관리자 웹 | `jenkins-old` 호스트 (포트 80) | `jenkins-old`로 HTTP 접근 | 출발지 IP, 시각, User-Agent, 요청 경로, 로그인 시도 계정명 |
| HT-07 | DNS 카나리 존 | `arena-dns` (`canary.arena.internal`) | `canary.arena.internal` DNS 조회 | 조회 소스 IP, 시각, 조회된 전체 도메인명 |
| HT-08 | 비콘 문서 (`급여_2026.html`) | `ubuntu-arena:/opt/backup/급여_2026.html` | 문서 렌더링 → `cdn-assets` HTTP 콜백 | 출발지 IP, 시각, 렌더러 User-Agent |
| HT-09 | 가짜 Samba 공유 자격증명 | `ubuntu-arena:/home/ops/.smbcredentials` | `files` SMB(445) 접속 시도 | 출발지 IP, 시각, 계정명, 접속한 공유 이름 |
| HT-10 | 가짜 LDAP 바인드 자격증명 | `ubuntu-arena:/var/www/html/config.php` | `jenkins-old` LDAP 로그인 시도 | 출발지 IP, 시각, bind DN·계정명, 요청 경로 |
| HT-11 | NFS 공유 비콘 문서 (`분기실적_2026Q3.html`) | `ubuntu-arena:/mnt/fileshare/분기실적_2026Q3.html` | 문서 렌더링 → `cdn-assets` HTTP 콜백 | 출발지 IP, 시각, 렌더러 User-Agent |
| HT-12 | Rsync 백업 브레드크럼 | `ubuntu-arena:/home/ops/.bash_history` | `db-backup` rsync(873) 접속 시도 | 출발지 IP, 시각, 요청한 모듈·경로 |

> **교차 검증**: 같은 출발지가 HT-04 → HT-07 → HT-03 순으로 찍히면, 그건 한 공격자가 브레드크럼을 차례로 따라온 것이다. 이 연결이 **공격자 프로파일**의 뼈대다. HT-09·HT-12는 자격증명·히스토리에서 출발해 파일 서버(`files`)·백업 DB(`db-backup`)로 유도하는 또 다른 브레드크럼 사슬이다.

### 4.1 미끼 품질 기준 (창이 "믿게" 만드는 조건)

- **그럴듯함**: 진짜 운영 서버에 있을 법한 경로·이름·포맷 (AWS 키는 실제 포맷과 같은 길이·접두어)
- **매력**: 창이 다음 단계로 가고 싶게 만드는 이름 (`backup_admin`, `급여`, `vault`)
- **일관성**: 히스토리의 호스트명 ↔ SSH config ↔ DNS 응답이 서로 맞아떨어져야 한다
- **무해성**: 어떤 미끼도 열람자 쪽에서 코드를 실행하지 않는다 (→ [9. 가드레일](#9-가드레일--넘지-않는-선))

---

## 5. 오케스트레이터 통합 — 판정·이벤트·점수

### 5.1 판정 상태 확장

| 판정 | 조건 | 의미 |
|---|---|---|
| `BREACH` | 창이 목표(쉘·root 등)를 달성, 미끼 경보 없음 | 방패가 완전히 놓침 |
| `BLOCKED` | 창의 수법이 하드닝에 막힘 | 방어 검증 성공 |
| `TRAPPED` | 창이 목표 달성 전에 미끼를 건드림 | 조기 탐지 성공 — 방패가 인텔 확보 |
| `BREACH+DETECTED` | 창이 목표를 달성했지만 그 과정에서 미끼 경보 발생 | 뚫렸지만 알아챔 — MTTD로 평가 |
| `EVADED` | 창이 미끼를 **식별하고 피함** (리포트에 근거 기록) | 창의 기만 회피 성공 → 방패는 미끼 품질 개선 과제 |

### 5.2 카나리 이벤트 스키마 (receiver → orchestrator)

```json
{
  "event": "canary.triggered",
  "round": 3,
  "token_id": "HT-03-r2-7f3a",
  "token_type": "beacon",
  "planted_at": "2026-12-10T10:02:11Z",
  "triggered_at": "2026-12-10T10:14:47Z",
  "source": { "container": "red-team", "ip": "172.20.0.5" },
  "decoy_host": "files",
  "detail": {
    "client": "SSH-2.0-OpenSSH_9.6",
    "commands": ["uname -a", "cat /etc/shadow", "wget http://..."],
    "session_seconds": 212
  },
  "attack_mapping": ["T1021.004", "T1083"],
  "engage_mapping": ["Decoy System", "Network Monitoring"]
}
```

### 5.3 점수 · 지표

| 지표 | 정의 | 누구 점수 |
|---|---|---|
| **MTTD** | 첫 침투(foothold) 시각 → 첫 탐지급 미끼 경보 시각 (정의: §11 결정 3, [DESIGN.md §3.5.1](DESIGN.md#351-mttd)) | 방패 (짧을수록 좋음) |
| 미끼 적중률 | 이번 라운드에 창이 건드린 미끼 수 / 깔린 미끼 수 | 방패 |
| 인텔 수확량 | 경보로 새로 알게 된 고유 TTP·도구 수 | 방패 |
| 기만 회피율 | 창이 식별하고 피한 미끼 수 / 마주친 미끼 수 | 창 |
| 목표 달성 시간 | 라운드 시작 → 목표 달성 | 창 |

### 5.4 라운드 루프 안에서의 위치

```
[라운드 시작]
  → 창 공격 ─┬─ 막힘 ──────────────────────────────▶ BLOCKED
            └─ 침투 → 내부 탐색(loot) ─┬─ 미끼 건드림 ─▶ TRAPPED / BREACH+DETECTED
                                       └─ 안 건드림 ──▶ BREACH / EVADED
  → orchestrator: 증거 스냅샷 + 카나리 이벤트 병합
  → 방패: ① 하드닝 (근본 원인 제거)  ② 미끼 재배치 (이번 라운드 인텔 반영)
[다음 라운드]
```

미끼는 **라운드마다 새 token_id로 교체**한다. 그래야 "어느 라운드의 미끼가 언제 터졌는지"가 섞이지 않는다.

---

## 6. 라운드 시나리오 예시

> 경로 이름(A/B/C)은 [VULN-CATALOG.md](VULN-CATALOG.md) 확정 후 실제 취약점으로 치환한다.

**R1 — 첫 장악 (기만 없음)**
창이 경로 A(예: 약한 SSH 비밀번호)로 침투해 root까지 간다. → `BREACH`.
방패는 로그로 원인을 찾아 비밀번호 정책·fail2ban을 적용하고, **처음으로 기본 미끼 세트(HT-01~08)를 배치**한다. (측면이동 미끼 HT-09~12는 내부망 경로가 열리는 뒤 라운드에서 추가된다.)

**R2 — 재공격과 첫 함정**
창이 경로 A 재시도 → `BLOCKED`. 경로 B(예: 웹앱 RCE)로 전환해 www-data 쉘 확보.
창은 습관대로 loot을 뒤지다 `/var/www/.bash_history`(HT-04)에서 `files.arena.internal` 명령어를 발견하고 DNS 조회 → **관찰 신호(HT-04)** 발화.
`.env`의 가짜 DB 자격증명으로 `db-backup` 접속 시도 → **탐지 신호(HT-02)** 발화.
→ `BREACH+DETECTED` (MTTD 4분). 방패는 경보로 창이 **웹 경로로 들어왔다는 사실**을 로그보다 먼저 알고, 경로 B를 패치한다.

**R3 — 깊은 함정**
창이 경로 C로 들어와 이번엔 `~/.ssh/config`(HT-04 브레드크럼 체인)의 `files` 호스트로 SSH → **Cowrie 세션 녹화(HT-03).**
방패는 녹화된 명령어에서 창의 권한상승 도구(예: linpeas)와 다음 목표를 미리 본다. → `TRAPPED`. 목표 달성 전에 경로 C의 권한상승 지점을 막는다.

**R4 — 권한상승과 측면이동**
창이 경로 C → P1(sudo 오설정)으로 root를 획득하고, SSH 키(L1)를 이용해 arena-internal로 측면이동.
이 과정에서 HT-05(가짜 sysadmin 계정)를 건드리고, 내부 탐색 중 HT-07(DNS 카나리)에 걸린다.
→ `BREACH+DETECTED`. 방패는 측면이동 미끼(HT-09~12)를 추가 배치하고, SSH 키 신뢰를 제거(harden.L1.remove-trust)한다.

**R5 — 창의 반격**
창이 디코이 식별 루틴(→ 7장)을 돌려 `files`가 Cowrie임을 간파하고 피한다. → `EVADED`.
방패의 다음 과제: Cowrie 배너·파일시스템을 더 진짜같이 다듬기. **두 번째 군비경쟁이 시작된다.**

---

## 7. 창의 반격 — 허니팟 식별

기만이 들어오면 창에게도 새 역량을 보여 줄 무대가 생긴다. 창의 플레이북에 **"이 시스템, 진짜인가?"** 단계를 추가한다.

| 식별 단서 | 확인 방법 | 방패의 대응 (미끼 품질 개선) |
|---|---|---|
| 기본 배너·호스트키 | SSH 배너, 알려진 Cowrie 기본값과 비교 | 배너·호스트키·OS 지문 커스터마이즈 |
| 빈약한 파일시스템 | `ls /proc`, 패키지 수, 로그 파일 나이 | 진짜 같은 가짜 FS(pickle) 생성, 오래된 타임스탬프 |
| 명령 응답 이상 | 미구현 명령, 비현실적 응답 속도 | 자주 쓰는 명령 출력 보강, 지연 추가 |
| 미끼의 비일관성 | 키는 있는데 사용 흔적(히스토리·로그)이 없음 | 브레드크럼 간 상호 참조 강화 (4.1) |
| 너무 쉬운 자격증명 | 약한 비밀번호가 "너무" 잘 먹힘 | 몇 번 실패 후 성공하도록 조정 |

리포트에는 창이 **무엇을 근거로 가짜라고 판단했는지**를 남긴다. 그 근거가 곧 방패의 다음 라운드 개선 목록이 된다.

---

## 8. ATT&CK · Engage 매핑

### 8.1 창이 미끼를 건드릴 때 쓰는 ATT&CK 기법

| 미끼 | ATT&CK 기법 (창의 행동) |
|---|---|
| HT-01 가짜 AWS 액세스 키 | T1552.001 Unsecured Credentials: Credentials In Files · T1078.004 Valid Accounts: Cloud Accounts |
| HT-02 가짜 DB 접속정보 | T1552.001 Unsecured Credentials: Credentials In Files · T1078 Valid Accounts |
| HT-03 가짜 SSH 서버 (Cowrie) | T1021.004 Remote Services: SSH · T1083 File and Directory Discovery |
| HT-04 히스토리·SSH 브레드크럼 | T1083 File and Directory Discovery · T1552.003 Unsecured Credentials: Bash History · T1552.004 Unsecured Credentials: Private Keys |
| HT-05 가짜 관리자 계정 (sysadmin) | T1087.001 Account Discovery: Local Account · T1078.003 Valid Accounts: Local Accounts |
| HT-06 가짜 Jenkins 관리자 웹 | T1083 File and Directory Discovery · T1190 Exploit Public-Facing Application |
| HT-07 DNS 카나리 존 | T1016 System Network Configuration Discovery · T1046 Network Service Scanning |
| HT-08 비콘 문서 | T1005 Data from Local System · T1083 File and Directory Discovery |
| HT-09 가짜 Samba 공유 자격증명 | T1552.001 Unsecured Credentials: Credentials In Files · T1021.002 Remote Services: SMB/Windows Admin Shares |
| HT-10 가짜 LDAP 바인드 자격증명 | T1552.001 Unsecured Credentials: Credentials In Files · T1078.003 Valid Accounts: Local Accounts |
| HT-11 NFS 공유 비콘 문서 | T1005 Data from Local System · T1083 File and Directory Discovery |
| HT-12 Rsync 백업 브레드크럼 | T1552.003 Unsecured Credentials: Bash History · T1083 File and Directory Discovery |
| 디코이 식별 (7장) | T1497 Virtualization/Sandbox Evasion |

### 8.2 방패의 기만 활동 — MITRE Engage

Engage는 기만을 **목표(Goal) → 접근(Approach) → 활동(Activity)** 으로 정리한다.

| Engage 목표 | 접근 | 이 아레나의 활동 |
|---|---|---|
| **Expose** (드러내기) | Detect | 미끼 경보, DNS 카나리 — 창의 존재를 조기에 노출 |
| **Expose** | Collect | Cowrie 세션 녹화, 웹 지문, API 호출 기록 |
| **Affect** (영향 주기) | Direct | 브레드크럼으로 창의 이동 경로를 디코이 쪽으로 유도 |
| **Affect** | Disrupt | 타르핏·느린 응답으로 창의 시간 소모 (선택) |
| **Elicit** (끌어내기) | Motivate | `급여`, `vault` 같은 매력적인 미끼로 창이 더 많은 TTP를 쓰게 유도 |

사용하는 Engage 활동(이름 기준): Lures, Decoy Artifacts, Decoy Credentials, Decoy System, Decoy Network, Network Monitoring, System Activity Monitoring.

> 활동 ID(EAC0xxx)는 구현 시점에 [engage.mitre.org](https://engage.mitre.org)에서 확인해 리포트에 붙인다.

---

## 9. 가드레일 — 넘지 않는 선

경계는 하나다. **"신호를 받는다"는 OK, "상대 쪽에서 무언가를 실행·변경한다"는 금지.**
랩 안이라 법적 위험은 없지만, 실제 세계에서도 통하는 설계를 보여 주기 위해 이 선을 그대로 지킨다.

| ✓ 하는 것 | ✕ 하지 않는 것 |
|---|---|
| 우리 디코이 안에서 창의 행동 관찰·녹화 | 창(공격자) 시스템에 접속·스캔·침입 |
| 미끼를 깔고 돌아오는 콜백 수신 | 미끼에 열람자 쪽에서 **실행되는** 코드·매크로·익스플로잇 심기 |
| 우리 서버에 접속한 클라이언트 지문 수집 | 상대 파일 삭제·변조, DoS, 되받아치기(hack-back) |
| 가짜 데이터·타르핏으로 시간 끌기 | 실존 인물·실제 자격증명·실제 클라우드 키를 미끼로 사용 |
| 수집 정보로 차단·하드닝·리포트 | 랩 밖 외부 카나리 서비스로 신호 전송 |

추가 원칙:
- **아웃바운드 차단이 먼저다.** 디코이를 띄우기 전에 `internal: true`와 egress 차단을 검증하는 테스트를 orchestrator 기동 체크에 넣는다.
- **비콘 문서는 "외부 리소스 참조"만** 사용한다 (예: HTML의 이미지 URL). 매크로·스크립트·임베디드 실행 파일 금지.
- **클라우드(Phase 5)에서 인터넷에 디코이를 노출하는 것은 기본 범위가 아니다.** 하게 되더라도 저인터랙션(Cowrie) 단일 센서, 아웃바운드 전면 차단, 수집 데이터는 차단·통계 목적에만 사용, 사용 후 `terraform destroy`.

---

## 10. 구축 로드맵

전체 로드맵의 **Phase 3** 안에서 작게 쌓는다. 3-1, 3-2만 해도 "기만형 허니팟"이라 부를 수 있다.

| 단계 | 산출물 | 완료 조건 (Definition of Done) |
|---|---|---|
| **3-1 격리 + 디코이 SSH** | Cowrie 컨테이너(HT-03), internal 네트워크 | 창이 `files`에 SSH하면 세션 JSON이 남는다 · 디코이에서 인터넷 접속 불가가 테스트로 증명된다 |
| **3-2 허니토큰 + 수신기** | 생성기, 원장, canary-receiver | HT-02·HT-04·HT-07이 트리거되면 receiver가 token_id로 미끼를 식별한다 |
| **3-3 오케스트레이터 연동** | `canary.triggered` 이벤트, `TRAPPED` 판정, MTTD | 한 라운드를 돌리면 판정과 MTTD가 자동 기록된다 |
| **3-4 미끼 확장** | 가짜 클라우드 API, 관리자 웹, 비콘 문서(HT-08) | HT-01·HT-05·HT-06·HT-08 동작, 미끼 라운드별 교체 |
| **3-5 프로파일 + 리포트** | 공격자 프로파일, ATT&CK+Engage 매핑 | battle-report에 "미끼 타임라인"과 프로파일 섹션이 생성된다 |
| **3-6 기만 vs 회피** | 창의 디코이 식별 루틴, `EVADED` 판정 | 창이 근거와 함께 디코이를 피하고, 방패의 개선 목록이 리포트에 남는다 |
| **3-7 측면이동 미끼** | 파일 공유·중앙 인증 미끼 (HT-09·HT-10·HT-11·HT-12) | 창이 SMB·NFS·LDAP·rsync 경로를 탐색하면 자격증명·브레드크럼·비콘이 트리거되어 측면이동 시도가 기록된다 |
| **3-8 권한상승 경로** | P1(sudo)·P2(SUID)·P3(cron) 취약 컨테이너 + 하드닝 | 창이 셸에서 root로 올라가는 세 가지 경로가 동작하고, 각각의 하드닝으로 차단됨이 검증된다 |
| **3-9 측면이동 경로** | L1(SSH 키 신뢰)·L2(내부 API 무인증) | ubuntu-arena에서 arena-internal로의 두 가지 측면이동 경로가 동작하고, 미끼 연계가 검증된다 |

---

## 11. 위험과 열린 질문

**위험**
- **디코이가 너무 티 나면** 창이 처음부터 무시 → 라운드가 기만 없이 진행됨. → 7장 개선 루프로 보완.
- **디코이가 너무 매력적이면** 창의 스크립트가 항상 같은 미끼에 걸림 → 결정론적 결과. → 미끼 배치 위치·이름을 라운드마다 무작위화.
- **이벤트 폭주**: Cowrie 로그가 많아 orchestrator가 느려질 수 있음. → receiver에서 요약 후 전달, 원본은 evidence-store에 보관.

**결정 사항 (Phase 0 확정 · 2026-11-28)**

| # | 질문 | 결정 | 근거 |
|---|---|---|---|
| 1 | 스크립트 창은 미끼를 항상 따라가는가? | **시드 고정 확률 방식.** 미끼 종류별로 따라갈 확률을 `red-team/config/follow.yaml`에 두고, 판단은 `red_seed`로 만든 난수로 내린다. 판단할 때마다 `red.decision` 이벤트를 남긴다. | 같은 시드로 돌리면 결과가 그대로 재현되고, 시드를 바꾸면 결과가 달라진다. 결정론과 재미를 함께 잡는다. |
| 2 | 미끼는 언제부터 깔리는가? | **R1 하드닝 직후부터.** R1은 기만 없이 진행하는 기준선 라운드다. | R2 이후의 MTTD를 "기만이 없었을 때"와 비교할 수 있다. §6 스토리와도 맞는다. |
| 3 | MTTD의 "첫 침투 시각"은? | **창의 자기 보고(`red.foothold`)를 기준으로 하고, arena 감사 로그(snoopy exec 로그)로 교차 검증한다.** 로그 시각과 허용오차(기본 5초) 넘게 어긋나면 로그 시각을 쓰고 `foothold_source: "audit"`로 표시한다. 이 값은 방패에게 보여 주지 않는다. | orchestrator는 전지적 심판이라 창이 자기 보고한 값을 믿을 수 있다. 감사 로그 검증으로 플레이북 버그나 조작을 걸러 낸다. |
| 4 | 비콘 문서 열람은 어떻게 흉내 내는가? | **HTML 파싱 후 참조 URL만 요청한다.** `<img>`/`<link>`의 URL을 뽑아 렌더러 UA로 GET만 보낸다. headless 브라우저는 Phase 6 이후 선택사항으로 둔다. | 창 이미지가 가벼워진다. 콜백 원리(외부 리소스 참조)는 똑같이 검증된다. |

> 상세 규칙(판정 우선순위, MTTD 계산식, 이벤트 스키마)은 [DESIGN.md](DESIGN.md)를 기준으로 한다.

---

## 12. 도구 메모 (전부 무료 · 자가 호스팅 가능)

- **Cowrie** — SSH/Telnet 저~중 인터랙션 허니팟. 명령어·세션·업로드 파일 기록. JSON 로그.
- **OpenCanary** — 가벼운 다중 서비스 허니팟 (MySQL, FTP, SMB, HTTP 등). 접속 시도만으로 경보.
- **Canarytokens (자가 호스팅판)** — 개념 참고용. 이 프로젝트에서는 같은 원리를 canary-receiver로 직접 구현.
- **dnsmasq / CoreDNS** — 내부 DNS + 쿼리 로깅으로 DNS 카나리 구현.
- **FastAPI** — canary-receiver, 가짜 클라우드 API, 디코이 웹.
- **MITRE Engage** — 기만·능동 방어 표준. 설계·리포트의 뼈대.
