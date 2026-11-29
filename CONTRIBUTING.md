# 기여 가이드 (CONTRIBUTING)

「창과 방패 (Spear & Shield)」는 개인 포트폴리오 프로젝트지만, **실제 팀 프로젝트처럼** 이슈 → 브랜치 → 커밋 → PR → 리뷰 → 머지 흐름을 지킨다.
이 문서는 그 흐름과 규칙을 정리한다. 커밋 메시지 형식은 [docs/COMMIT-CONVENTION.md](docs/COMMIT-CONVENTION.md)에 따로 있다.

---

## 0. ⚠️ 먼저 읽기 — 안전 원칙

이 저장소에는 **의도적으로 심은 취약점**과 **가짜 자격증명(미끼)** 이 들어간다. 어떤 변경이든 아래를 어기면 머지하지 않는다.

1. **격리된 랩에서만 실행한다.** 로컬 Docker `internal` 네트워크 또는 전용 클라우드 VPC. 외부 시스템을 대상으로 한 공격 코드·설정은 받지 않는다.
2. **미끼는 신호만 보낸다.** 허니토큰·디코이에 여는 쪽에서 실행되는 코드나 페이로드를 넣지 않는다.
3. **미끼 데이터는 100% 가짜다.** 실존 인물, 실제 자격증명, 실제 클라우드 키, 실제 조직 이름을 쓰지 않는다.
4. **카나리 수신기는 랩 내부 자가 호스팅.** 외부 카나리 서비스로 신호가 나가는 코드는 받지 않는다.
5. **진짜 비밀값은 저장소에 두지 않는다.** `.env`, `*.pem`, `*.key`, `*.tfvars`는 `.gitignore` 대상이다.
6. **클라우드 리소스는 쓰고 나면 `terraform destroy`.** 외부 인터넷 노출이 없는지 보안그룹을 PR에서 확인한다.

> 이 저장소 밖의 실제 시스템에서 보안 문제를 발견했다면 이슈로 공개하지 말고 저장소 관리자에게 비공개로 알린다.

---

## 1. 작업 흐름

```
이슈 생성 ─▶ 브랜치 생성 ─▶ 커밋 ─▶ PR ─▶ 셀프 리뷰 / CI ─▶ Squash merge ─▶ 브랜치 삭제
```

1. **이슈부터.** 작업 단위를 이슈로 만든다. 제목은 커밋 헤더처럼 `feat(arena): 경로 C 추가`.
2. **`main`에서 브랜치를 딴다.** `main`에 직접 커밋·푸시하지 않는다.
3. **작게 커밋한다.** [커밋 컨벤션](docs/COMMIT-CONVENTION.md)을 따른다.
4. **PR을 연다.** 템플릿(아래 §4)을 채우고 이슈를 연결한다 (`Closes #N`).
5. **머지 후 브랜치를 지운다.**

---

## 2. 브랜치 이름

```
<type>/<짧은-설명>
<type>/<이슈번호>-<짧은-설명>
```

- `type`은 커밋 type과 같은 단어를 쓴다: `feat`, `fix`, `harden`, `docs`, `refactor`, `test`, `build`, `ci`, `infra`, `chore`
- 여기에 설계 문서 묶음 작업용 `design`을 더한다 (예: `design/phase0-rounds`).
- 설명은 **영어 소문자 kebab-case**.

| 예 | 용도 |
|---|---|
| `feat/12-arena-path-c-sudo` | 경로 C 취약점 심기 |
| `harden/blue-sudoers-cleanup` | 방패 하드닝 스크립트 |
| `feat/honeytoken-ht01-aws-key` | 미끼 HT-01 생성기 |
| `fix/canary-duplicate-trapped` | 수신기 버그 |
| `infra/decoy-subnet-egress-deny` | Terraform 변경 |
| `docs/rounds-r3` | 문서 |

> 브랜치 수명·최신화·태그(Phase 릴리스·캠페인 스냅샷)·`main` 보호 설정은 [docs/BRANCH-STRATEGY.md](docs/BRANCH-STRATEGY.md) 참고.

---

## 3. 커밋

- 형식: `<type>(<scope>): <subject>` — 자세한 규칙은 [docs/COMMIT-CONVENTION.md](docs/COMMIT-CONVENTION.md).
- 템플릿 등록을 권장한다:

  ```bash
  git config commit.template .gitmessage
  ```

- 취약 경로·미끼와 관련된 커밋은 트레일러로 추적성을 남긴다: `Vuln-ID:`, `Honeytoken-ID:`, `ATT&CK:`, `Round:`
- **취약점을 심는 커밋과 막는 커밋은 분리한다.** (`feat(arena)` ↔ `harden(blue)`)

---

## 4. Pull Request

### 제목
커밋 컨벤션과 같은 형식. Squash merge 시 이 제목이 `main`의 커밋 헤더가 된다.

```
feat(orchestrator): TRAPPED 판정과 MTTD 측정 추가
```

### 본문 템플릿

```markdown
## 무엇을 / 왜
<!-- 변경 요약과 동기. 라운드 맥락이 있으면 적는다 (예: R2에서 경로 A 재공격 통과). -->

## 변경 사항
-

## 추적성
- Vuln-ID:
- Honeytoken-ID:
- ATT&CK / Engage:
- 관련 이슈: Closes #

## 검증 방법
<!-- 어떻게 확인했는지. 예: `docker compose up` 후 R1 재현 → BREACH, 하드닝 적용 후 → BLOCKED -->

## 🔒 안전 체크리스트
- [ ] 실제 자격증명·키·실존 인물 정보 없음 (미끼는 100% 가짜)
- [ ] 미끼에 실행 가능한 페이로드 없음 — 콜백만
- [ ] 외부 네트워크로 나가는 트래픽 없음 (internal 네트워크 / 아웃바운드 차단 확인)
- [ ] 생성물(`reports/output/`, `evidence/`, `ledger.json`, `*.tfstate`) 커밋 안 함
- [ ] 관련 문서(`docs/`, 폴더 README) 갱신
```

### 머지 규칙
- 기본은 **Squash merge** — `main` 히스토리를 PR 단위 한 줄로 유지한다.
- 커밋 하나하나가 의미 있는 큰 작업(예: 경로 여러 개를 단계별로 심은 PR)은 **Rebase merge** 허용.
- Merge commit은 쓰지 않는다.
- 머지 전 `main` 최신 상태로 rebase 해 충돌을 해결한다.

---

## 5. 문서화 규칙

코드와 문서는 **같은 PR에서** 갱신한다.

| 이런 변경이면 | 이 문서도 갱신 |
|---|---|
| 취약 경로 추가·변경 | [docs/VULN-CATALOG.md](docs/VULN-CATALOG.md) |
| 미끼 추가·변경 | [docs/DECEPTION.md §4](docs/DECEPTION.md#4-미끼-카탈로그--트리거와-돌아오는-정보) |
| 판정 상태·이벤트 스키마 변경 | [docs/DECEPTION.md §5](docs/DECEPTION.md#5-오케스트레이터-통합--판정이벤트점수), [docs/DESIGN.md](docs/DESIGN.md) |
| 라운드 시나리오 추가 | [docs/ROUNDS.md](docs/ROUNDS.md) |
| 폴더 안 구성 변경 | 해당 폴더의 `README.md` |
| 로드맵 Phase 진행 | [README.md](README.md) 로드맵, [docs/DESIGN.md §3](docs/DESIGN.md#3-로드맵) |

---

## 6. 로컬 환경

> 🚧 Phase 1 이후 채운다 — `infra/docker-compose.yml` 기동 방법, 필요한 도구 버전, 라운드 실행 명령.

---

## 7. 이슈 라벨 (권장)

| 라벨 | 의미 |
|---|---|
| `area:arena` `area:red` `area:blue` `area:deception` `area:orchestrator` `area:infra` `area:reports` | 컴포넌트 |
| `phase:0` … `phase:6` | 로드맵 단계 |
| `type:feat` `type:bug` `type:docs` `type:harden` | 작업 종류 |
| `safety` | 안전 원칙(§0)과 관련된 검토 필요 |
