# 브랜치 전략 (BRANCH STRATEGY)

> **GitHub Flow 기반의 트렁크 중심 개발**: `main` 하나만 오래 살고, 모든 작업은 `main`에서 딴 **짧은 브랜치 → PR → Squash merge**로 들어간다.
> 로드맵의 **Phase 완료 시점을 태그(릴리스)로** 찍고, **세미나에서 돌린 캠페인 스냅샷**도 태그로 고정해 언제든 같은 공방을 재현할 수 있게 한다.
>
> 관련 문서: 작업 흐름·PR 템플릿은 [CONTRIBUTING.md](../CONTRIBUTING.md), 커밋 메시지는 [COMMIT-CONVENTION.md](COMMIT-CONVENTION.md).

---

## 1. 왜 이 전략인가

| 고려한 점 | 결정 |
|---|---|
| 1인 개발 + 여러 AI 작업 스레드(설계·Git 등)가 동시에 브랜치를 만든다 | 오래 사는 브랜치(`develop`, `release/*`)를 두지 않는다. 브랜치가 적을수록 충돌·혼선이 줄어든다 |
| 배포 대상이 "서비스"가 아니라 **재현 가능한 저장소**다 | 배포 브랜치 대신 **태그**로 시점을 고정한다 |
| 라운드·캠페인은 **커밋 단위로 재현**돼야 한다 (DESIGN P1 재현성) | Squash merge로 `main`을 PR당 한 커밋으로 유지 → 태그·`git bisect`가 깔끔하다 |
| 미완성 기능(예: R4는 Phase 1 이후 활성화)이 있다 | 기능 브랜치를 오래 끌지 않고, **카탈로그·캠페인 설정으로 비활성화한 채 머지**한다 (§5) |

> Git Flow는 `develop`·`release`·`hotfix` 브랜치를 상시 운영해야 해서 1인 포트폴리오에는 과하다. 대신 GitHub Flow에 **태그 기반 릴리스**만 얹는다.

---

## 2. 브랜치 종류

```
main ─────●─────────●──────────●─────────●──────▶   (항상 동작 가능 · 보호됨)
           \       / \        /           \
            feat/12-arena-path-c          design/phase1-arena
                     \      /
                      fix/canary-dup
```

| 브랜치 | 수명 | 누가 만드나 | 머지 대상 |
|---|---|---|---|
| `main` | 영구 | — | — |
| `<type>/<설명>` | **짧게** (목표: 며칠, 최대 1~2주) | 작업하는 사람/스레드 | `main` (PR) |

### `main`
- **항상 문서가 깨지지 않고, 구현이 생긴 뒤로는 `docker compose up`과 CI가 통과하는 상태**를 유지한다.
- **직접 커밋·푸시 금지.** PR로만 들어간다.
- 히스토리는 **Squash merge**로 PR당 한 줄. (예외: 단계별 커밋이 의미 있는 큰 PR은 Rebase merge — CONTRIBUTING §4)

### 작업 브랜치 — `<type>/<설명>`
- 항상 **최신 `main`에서** 딴다.
- 이름 규칙은 [CONTRIBUTING §2](../CONTRIBUTING.md#2-브랜치-이름). `type`은 커밋 type과 같고, 여기에 **`design`** 을 더한다.

| prefix | 용도 | 예 |
|---|---|---|
| `design/` | 설계 문서 묶음 작업 (Phase 0 중심, 이후 Phase별 설계 갱신) | `design/phase0-rounds`, `design/phase1-arena` |
| `feat/` `fix/` `harden/` | 구현 · 버그 · 하드닝 | `feat/12-arena-path-c-sudo` |
| `docs/` | 단일 문서 수정 | `docs/branch-strategy` |
| `build/` `ci/` `infra/` | 컨테이너 · CI · Terraform | `infra/decoy-subnet-egress-deny` |
| `refactor/` `test/` `chore/` | 그 외 | `chore/repo-labels` |

> 긴급 수정(hotfix)용 브랜치는 따로 두지 않는다. `fix/`로 따서 바로 PR — 트렁크 하나뿐이라 hotfix와 일반 fix의 경로가 같다.

---

## 3. 생명주기

```
1. git switch main && git pull --ff-only          # 최신 main
2. git switch -c feat/12-arena-path-c-sudo        # 브랜치 생성
3. 작게 커밋 (COMMIT-CONVENTION)                  # 필요하면 여러 개
4. git push -u origin feat/12-arena-path-c-sudo
5. PR 생성 → 템플릿 · 안전 체크리스트            # CONTRIBUTING §4
6. main이 앞서 나갔으면 rebase 후 force-with-lease # 내 브랜치일 때만
7. Squash merge
8. 원격 · 로컬 브랜치 삭제
```

### 최신화 규칙
- **내가 만든 브랜치**: `git rebase origin/main` 후 `git push --force-with-lease`. (`--force` 단독 금지)
- **다른 스레드·사람이 만든 브랜치**: 히스토리를 다시 쓰지 않는다. `git merge origin/main`으로만 따라간다.
- 충돌이 크면 브랜치가 너무 오래 산 것이다 → 쪼개서 먼저 머지할 수 있는 부분부터 넣는다.

### 머지 후 정리
- 저장소 **Settings → General → Pull Requests → "Automatically delete head branches"** 를 켜 둔다. 머지되면 원격 브랜치가 자동 삭제된다.
- 로컬: `git fetch --prune && git branch -d <브랜치>`

---

## 4. 여러 작업 스레드가 함께 쓸 때 (AI 세션 포함)

이 프로젝트는 설계 스레드, Git 스레드처럼 **여러 작업 세션**이 같은 저장소를 만진다. 충돌을 막기 위해:

| 규칙 | 내용 |
|---|---|
| **브랜치 하나 = 소유자 하나** | 브랜치를 만든 스레드만 그 브랜치에 푸시한다. 다른 스레드는 읽기 · 리뷰 · PR 생성만 |
| **역할 분리** | 설계 스레드: `design/*` 브랜치에 문서 커밋·푸시 → Git 스레드: PR 생성 · 리뷰 대응 · 머지 · 태그 |
| **머지는 사람이 결정** | PR 머지·태그 생성·브랜치 삭제는 사용자 확인 후에만 |
| **겹치는 파일은 순서대로** | 두 브랜치가 같은 문서(예: `DESIGN.md`)를 크게 고치면, 먼저 연 PR을 머지한 뒤 다음 브랜치를 `main`에 맞춘다 |
| **같은 ID 체계를 공유** | 경로 ID(A·B·C…) · 미끼 ID(HT-xx)는 `catalog/`가 정본이다. 문서 쪽 ID를 바꾸는 PR은 카탈로그와 같이 고친다 |

---

## 5. 미완성 기능은 "브랜치"가 아니라 "설정"으로 가린다

장기 기능 브랜치는 `main`과 멀어지고 머지 지옥이 된다. 대신 **작게 머지하고, 아직 쓰면 안 되는 부분은 데이터·설정으로 꺼 둔다.**

- 라운드: 아직 돌릴 수 없는 라운드는 캠페인 파일(`orchestrator/campaigns/*.yaml`, DESIGN §5.7)의 `rounds` 목록에 넣지 않은 채 머지한다. 문서(ROUNDS)에는 먼저 써 두고 `Phase N 이후 활성화`로 표시한다. (예: ROUNDS의 R4)
- 경로·미끼: 카탈로그 항목 단위로 비활성화가 필요해지면 `catalog/schema`에 활성 여부(또는 필요 Phase) 필드를 추가하는 PR을 따로 연다. *(현재 스키마에는 없음 — 필요할 때 도입)*
- 문서: 미완성 절은 `> 🚧 Phase N 작성 예정`으로 표시하고 머지한다.
- **취약점을 심는 PR과 막는 PR은 분리**하되(COMMIT-CONVENTION §2), 둘 다 짧은 브랜치로 연달아 머지한다.

---

## 6. 태그와 릴리스

브랜치 대신 **태그로 시점을 고정**한다. 태그는 `main`의 커밋에만 단다.

### 6.1 Phase 릴리스 — `vMAJOR.MINOR.PATCH`

[SemVer](https://semver.org/lang/ko/) 0.x 구간을 로드맵 Phase와 맞춘다.

| 태그 | 시점 |
|---|---|
| `v0.1.0` | Phase 0 (설계) 완료 |
| `v0.2.0` | Phase 1 (취약 서버) 완료 |
| `v0.3.0` | Phase 2 (스크립트 공방) 완료 |
| `v0.4.0` | Phase 3 (기만 레이어) 완료 |
| `v0.5.0` | Phase 4 (리포트) 완료 |
| `v0.6.0` | Phase 5 (클라우드) 완료 |
| `v0.7.0` | Phase 6 (AI 에이전트) 완료 |
| `v1.0.0` | Phase 7 (게임화) 완료 — 포트폴리오 "완성판" |
| `v0.N.1`, `v0.N.2` … | 해당 Phase 안의 수정 릴리스 (문서 정합성 수정, 버그 수정) |

- **annotated 태그**로 만든다: `git tag -a v0.1.0 -m "Phase 0 — 설계 완료"`
- GitHub Release 본문에는 그 Phase의 **완료 조건**([DESIGN §7](DESIGN.md#7-로드맵과-문서-연결) 표의 "완료 조건" 열)과 주요 PR 목록을 적는다. CHANGELOG를 도입하면 같은 내용을 그쪽에도 남긴다.
- 태그는 **옮기거나 지우지 않는다.** 잘못 찍었으면 다음 PATCH 태그를 새로 찍는다.

### 6.2 캠페인 스냅샷 — `campaign/<캠페인명>`

세미나·데모에서 실제로 돌린 공방을 **나중에 똑같이 재현**하기 위한 태그다.

```
campaign/c-demo-01            # 캠페인을 처음 돌린 시점의 main
campaign/c-demo-01-2027-03    # 같은 캠페인을 다른 날 다시 돌렸고 코드가 달라졌다면 날짜를 붙인다
```

- 캠페인 시드는 캠페인 파일에 있으므로, **태그(코드) + 시드(데이터)** 만 있으면 같은 공방이 나온다 (DESIGN P1).
- 캠페인마다 새로 만드는 비밀값(`flag_secret` 등)은 태그에 포함되지 않는다 — 저장소에 남기지 않는다.

### 6.3 게임 배포판 (Phase 7 이후) — `game-vX.Y.Z`

[SEMINAR §5](SEMINAR.md#5-배포-범위와-안전--무엇을-나눠-주고-무엇을-안-주나)에 따라 수강생에게는 **시뮬레이션 게임만** 배포하고 `arena/`·`red-team/`은 배포하지 않는다.

- 게임 배포판은 별도 태그 `game-vX.Y.Z`로 찍고, **릴리스 산출물(빌드 파일)만** 배포한다. 저장소 전체를 배포하지 않는다.
- 릴리스 빌드에 `arena/`·`red-team/`·`deception/` 코드가 들어가지 않았는지 릴리스 체크리스트에서 확인한다.

---

## 7. `main` 보호 설정 (권장)

GitHub 저장소 **Settings → Branches → Branch protection rules** (또는 Rulesets)에서 `main`에 건다.

| 설정 | 값 | 이유 |
|---|---|---|
| Require a pull request before merging | ✅ | 직접 푸시 금지 |
| Required approvals | 0 | 1인 프로젝트 — 셀프 리뷰는 PR 템플릿 체크리스트로 대신 |
| Require status checks to pass | ✅ (CI 도입 후) | 스키마 검증·판정 적합성 테스트(`verdict-cases.yaml`)·린트 |
| Require branches to be up to date | ✅ (CI 도입 후) | 머지 직전 최신 `main` 기준으로 검증 |
| Require linear history | ✅ | Squash/Rebase만 허용, merge commit 금지 |
| Allow force pushes / deletions | ❌ | `main` 히스토리 보호 |
| Automatically delete head branches | ✅ (General 탭) | 머지 후 브랜치 자동 정리 |

> **Settings → General → Pull Requests**에서 "Allow merge commits"를 끄고 "Allow squash merging"·"Allow rebase merging"만 남기면 CONTRIBUTING의 머지 규칙이 UI에서도 강제된다.

---

## 8. 빠른 참조

```bash
# 새 작업 시작
git switch main && git pull --ff-only
git switch -c feat/12-arena-path-c-sudo

# main 따라가기 (내 브랜치)
git fetch origin && git rebase origin/main && git push --force-with-lease

# main 따라가기 (남의 브랜치)
git fetch origin && git merge origin/main

# 머지 후 정리
git switch main && git pull --ff-only && git fetch --prune
git branch -d feat/12-arena-path-c-sudo

# Phase 릴리스 (main에서)
git tag -a v0.1.0 -m "Phase 0 — 설계 완료" && git push origin v0.1.0

# 캠페인 스냅샷
git tag -a campaign/c-demo-01 -m "세미나 1회차 데모 캠페인" && git push origin campaign/c-demo-01
```
