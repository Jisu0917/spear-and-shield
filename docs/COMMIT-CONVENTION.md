# 커밋 컨벤션 (COMMIT CONVENTION)

> [Conventional Commits 1.0.0](https://www.conventionalcommits.org/ko/v1.0.0/)을 기본으로 하고, 이 저장소의 구성 요소(창·방패·기만 레이어·오케스트레이터)와 **보안 추적성**(경로 ID · 미끼 ID · ATT&CK)에 맞게 확장한 규칙이다.
> 목표: `git log`만 읽어도 **"어느 컴포넌트에서 · 무엇을 · 왜"** 바꿨는지, 그리고 **어떤 취약 경로·미끼와 연결되는지** 보이게 한다.

---

## 1. 형식

```
<type>(<scope>): <subject>

<body>

<footer>
```

- **헤더 한 줄은 필수**, body·footer는 필요할 때만.
- 헤더·body·footer 사이는 **빈 줄 하나**.

### 예시

```
feat(arena): 경로 C — sudo 오설정(find NOPASSWD) 심기

ubuntu-arena에 www-data → root 권한상승 경로를 추가한다.
경로 A·B와 독립적으로 동작하도록 별도 사용자/서비스에 묶었다.

Vuln-ID: C
ATT&CK: T1548.003
Refs: #12
```

```
fix(canary): 중복 콜백이 TRAPPED를 두 번 판정하던 문제 수정
```

```
docs(deception): 미끼 품질 기준(§4.1)에 브레드크럼 일관성 항목 추가
```

---

## 2. type

| type | 언제 쓰나 |
|---|---|
| `feat` | 새 기능 — 취약 경로 추가, 공격/수비 플레이북, 미끼 종류, 판정 규칙 등 |
| `fix` | 버그 수정 (의도와 다르게 동작하던 것) |
| `harden` | 🛡️ 방패의 **하드닝 규칙** 추가·변경 (방화벽·sudoers·권한·패치 스크립트 등) |
| `docs` | 문서만 변경 (`docs/`, README, 주석 보강) |
| `refactor` | 동작 변화 없는 구조 개선 |
| `test` | 테스트·라운드 재현 시나리오 추가/수정 |
| `build` | Dockerfile, 이미지, 의존성, `docker-compose.yml` |
| `ci` | GitHub Actions 등 CI 설정 |
| `infra` | Terraform·클라우드 리소스 (AWS VPC·보안그룹·서브넷 등) |
| `perf` | 성능 개선 (라운드 소요 시간, 수신기 처리량 등) |
| `style` | 포맷·린트만 (로직 변화 없음) |
| `chore` | 그 외 잡무 — `.gitignore`, 스캐폴드, 저장소 설정 |
| `revert` | 이전 커밋 되돌리기 (`revert: <되돌린 커밋 헤더>`) |

> ⚠️ `feat(arena)`로 **취약점을 심는 커밋**과 `harden(blue)`으로 **그것을 막는 커밋**은 서로 다른 커밋으로 나눈다. 한 커밋 안에서 심고 막지 않는다 — 라운드 재현과 리포트 생성이 커밋 단위로 추적되기 때문이다.

---

## 3. scope

폴더 구조와 1:1로 맞춘다. 여러 개에 걸치면 **가장 중심이 되는 하나**를 쓰고, 정말 전역적이면 생략한다.

| scope | 대상 경로 |
|---|---|
| `arena` | `arena/` — ubuntu-arena 취약 서버 |
| `red` | `red-team/` — 창 (공격 플레이북·에이전트) |
| `blue` | `blue-team/` — 방패 (하드닝·미끼 배치) |
| `deception` | `deception/` 전반, 또는 하위 여러 곳에 걸칠 때 |
| `honeypot` | `deception/honeypots/` — Cowrie·가짜 DB·가짜 관리자 웹 |
| `honeytoken` | `deception/honeytokens/` — 미끼 생성기 |
| `canary` | `deception/canary-receiver/` — 콜백 수신기 |
| `orchestrator` | `orchestrator/` — 라운드 진행·판정·증거 수집 |
| `compose` | `infra/docker-compose.yml` |
| `terraform` | `infra/terraform/` |
| `reports` | `reports/` — 리포트 생성기·템플릿 |
| `docs` | `docs/` 중 특정 컴포넌트에 속하지 않는 설계 문서 |
| `online` | `online/` — 브라우저 게임 (전투 아레나 · 사건 조사실) |
| `studio` | `studio/` — 전투 기록 카드 스튜디오 |
| `repo` | 저장소 메타 — CONTRIBUTING, 템플릿, Git 설정 |

---

## 4. subject (제목)

- **50자 안팎**, 최대 72자.
- **한국어 또는 영어** 모두 허용하되 한 커밋 안에서 섞지 않는다. (식별자·도구명은 원문 그대로: `sudoers`, `Cowrie`, `FastAPI`)
- **명령형/현재형**으로: "추가", "수정", "제거" / "add", "fix", "remove". ~~"추가했음"~~, ~~"added"~~
- 끝에 **마침표 없음**.
- 무엇을 했는지가 아니라 **무엇이 바뀌는지**를 쓴다. ~~"코드 수정"~~ → "판정 타임아웃을 30s → 10s로 단축"

---

## 5. body (본문)

- 한 줄 **72자에서 줄바꿈**.
- **왜** 바꿨는지, 그리고 **무엇을 고려했는지**(대안·부작용)를 쓴다. "어떻게"는 diff가 보여준다.
- 라운드 맥락이 있으면 남긴다: *"R2에서 경로 A 재공격이 통과됨 → fail2ban 임계값 조정"*

---

## 6. footer (트레일러)

`Key: value` 형식. 해당될 때만 붙인다.

| 트레일러 | 의미 | 예 |
|---|---|---|
| `Vuln-ID:` | 관련 침투 경로 ID ([VULN-CATALOG](VULN-CATALOG.md)) | `Vuln-ID: B` |
| `Honeytoken-ID:` | 관련 미끼 ID ([DECEPTION §4](DECEPTION.md#4-미끼-카탈로그--트리거와-돌아오는-정보)) | `Honeytoken-ID: HT-03` |
| `ATT&CK:` | 관련 MITRE ATT&CK 기법 | `ATT&CK: T1190` |
| `Engage:` | 관련 MITRE Engage 활동 (이름, ID는 구현 시 확인 — [DECEPTION §8.2](DECEPTION.md#82-방패의-기만-활동--mitre-engage)) | `Engage: Decoy Credentials` |
| `Round:` | 이 변경을 촉발한 라운드 | `Round: R3` |
| `Refs:` / `Closes:` | 이슈·PR 연결 | `Closes: #7` |
| `BREAKING CHANGE:` | 호환성이 깨지는 변경 (아래 참고) | |
| `Co-Authored-By:` | 공동 작성자 (AI 도구 포함) | |

여러 값은 쉼표로: `Honeytoken-ID: HT-02, HT-04`

### Breaking change

카나리 이벤트 스키마, 판정 상태 값, orchestrator ↔ 팀 인터페이스처럼 **다른 컴포넌트가 의존하는 계약**을 바꾸면 표시한다.

```
feat(orchestrator)!: 판정 상태에 DETECTED 추가, BREACH 페이로드 구조 변경

BREAKING CHANGE: BREACH 이벤트의 `evidence` 필드가 문자열 → 객체 배열로 바뀐다.
canary-receiver와 reports 생성기를 함께 갱신해야 한다.
```

---

## 7. 커밋 단위

- **하나의 커밋 = 하나의 논리적 변경.** 리뷰·되돌리기·라운드 재현이 가능한 크기로.
- 포맷 변경과 로직 변경은 **분리**한다.
- 생성물(`reports/output/`, `evidence/`, `ledger.json`, `*.tfstate`)은 커밋하지 않는다 — `.gitignore`에 등록돼 있다.

---

## 8. 🔒 보안 규칙 (커밋 전에 반드시)

이 저장소는 **의도적으로 취약한 코드와 가짜 자격증명**을 다룬다. 그래서 진짜와 가짜를 섞는 사고가 가장 위험하다.

- **실제 자격증명·실제 클라우드 키·실존 인물 정보를 절대 커밋하지 않는다.** 미끼 데이터는 100% 가짜여야 한다.
- 미끼에 들어가는 가짜 키는 **실제 서비스 형식과 구분되는 표식**을 넣거나, 생성기로 런타임에 만들고 커밋하지 않는 쪽을 우선한다.
- 미끼에 **실행 가능한 페이로드를 넣지 않는다** — 콜백(신호)만. ([README · 안전 및 윤리](../README.md#️-안전-및-윤리))
- 외부 카나리 서비스(canarytokens.org 등) URL을 커밋하지 않는다. 수신기는 랩 내부 자가 호스팅.
- `.env`, `*.pem`, `*.key`, `*.tfvars`는 커밋 금지 (`.gitignore` 등록). 실수로 올렸다면 **되돌리기로는 부족하다** — 즉시 해당 키를 폐기(rotate)하고 히스토리에서 제거한다.

---

## 9. 커밋 템플릿 사용

저장소 루트의 [`.gitmessage`](../.gitmessage)를 커밋 템플릿으로 등록하면 `git commit` 시 위 형식이 미리 채워진다.

```bash
git config commit.template .gitmessage
```

---

## 10. 빠른 참조

```
feat(arena): 경로 B — 웹앱 파일 업로드 RCE 추가
harden(blue): sudoers에서 find NOPASSWD 제거
feat(honeytoken): 가짜 AWS 자격증명 미끼(HT-01) 생성기 추가
fix(canary): User-Agent 누락 콜백 파싱 실패 수정
feat(orchestrator): TRAPPED 판정과 MTTD 측정 추가
build(compose): decoy-net을 internal 네트워크로 분리
infra(terraform): 디코이 서브넷 아웃바운드 전면 차단
docs(docs): ROUNDS.md에 R3 시나리오 작성
chore(repo): 커밋 템플릿 추가
```
