# 🛡️ 방패 상황판 (board/)

> 게임 속 창과 방패를 현실 데이터로 옮긴 상황판.
> **현실에서 실제 공격에 쓰인 것으로 확인된 취약점 수**(CISA KEV 카탈로그)를 날마다 조회해 저장하고,
> 원천이 응답하지 않는 날에도 **마지막 정상값을 지운 적 없이** 「오래된 값」으로 표시한다.

- 결과물: <https://jisu0917.github.io/spear-and-shield/board/> (로그인 없음 · 정적 사이트)
- 추적하는 값은 하나: KEV 누적 건수(단위 `건`). 출처 시각은 CISA가 카탈로그를 낸 시각(`dateReleased`), 조회 시각은 이 상황판이 받아 온 시각.
- 비밀키가 없다. 원천은 키 없이 열리는 공개 자료이고, 개인 기록을 받거나 보여 주지 않는다.

## 구조

```
GitHub Actions (하루 두 번 · 수동 실행 가능)
  └─ board/tools/fetch-daily.mjs ── CISA KEV 조회 → 정규화 → 원장 반영
        └─ board-data 브랜치의 ledger.json  (기록 한 번 = 커밋 한 번)
              └─ board/tools/build-site.mjs ── studio → / · board → /board/ 로 조립 → GitHub Pages
```

| 파일 | 하는 일 |
|---|---|
| `js/core.mjs` | 정규화 검사 · 일별 저장(같은 `signal_id + record_date`는 갱신, 다음 날짜는 새 행) · 실패 처리 · 전일 대비. **실제 조회와 합성 재생이 같은 함수를 쓴다** |
| `js/kev.mjs` | KEV 원본 → 정규화. `count`가 실제 목록 길이와 다르거나 ID가 겹치면 받아들이지 않는다(`schema_error`) |
| `js/transport.mjs` | 요청 한 번을 `http / timeout / offline` 한 가지 모양으로. 제한시간 처리 공용 |
| `js/app.js` | 화면. 실제 상황판과 합성 상황판을 같은 함수로 그린다 |
| `tools/fetch-daily.mjs` | 일별 실제 조회. cisa.gov가 거절하면 CISA 공식 GitHub 미러로 한 번 더 |
| `tools/data-branch.sh` | 원장이 사는 `board-data` 브랜치를 꺼내고 올린다 |
| `img/` | 장면 그림. 게임(`online/`)의 3D 모델(KayKit, CC0)을 게임과 같은 조명·팀 색·외곽선으로 뽑은 것 — 기사(방패)가 마지막 정상값을 지키고, 도적(창)이 던진 창 한 자루가 새로 확인된 취약점 한 건 |
| `fixtures/` | ALEPH T04 공개 합성 fixture 9건과 SHA-256 목록(원본 그대로) |

기준 시간대는 `Asia/Seoul`. 기록 날짜는 조회 시각을 KST로 바꾼 날짜이며 UTC 날짜를 쓰지 않는다.

## 실패 다섯 가지

| 오류 코드 | 화면 이름 | 언제 |
|---|---|---|
| `timeout` | 응답 지연 | 제한시간 안에 응답 없음 |
| `auth` | 원천의 거절 (401/403) | 외부 원천이 거절. 이 상황판의 로그인과 무관 |
| `rate_limit` | 호출 제한 (429) | `Retry-After`를 읽어 대기 시간 안내 |
| `offline` | 연결 끊김 | 네트워크에 닿지 못함 |
| `schema_error` | 응답 형식 변경 | 응답은 왔지만 약속한 형식이 아님 |

어느 경우든 일별 행과 마지막 정상값은 그대로 두고 상태만 `stale / 오류 코드`로 바꾼다.

## 로컬 실행 · 검사

```bash
node board/tools/build-site.mjs _site
```

```bash
python3 -m http.server 8080 -d _site
```

<http://localhost:8080/board/> 을 연다. 실제 조회를 한 번 돌려 넣으려면 `node board/tools/fetch-daily.mjs _data` 뒤에 `node board/tools/build-site.mjs _site _data`.

```bash
node --test board/test/*.test.mjs
```

```bash
node board/test/e2e.js _site
```

첫째는 단위 검사 12건(공개 fixture 9건을 계약의 세 순서로 재생 · KST 자정 경계 · KEV 정규화 · 일별 조회 도구의 실패와 회복), 둘째는 실제 브라우저(Playwright)로 화면을 눌러 보는 검사 47건이다.

## 짧은 확인 방법

1. **어디로:** <https://jisu0917.github.io/spear-and-shield/board/> 를 새 시크릿 창에서 연다.
2. **무엇을(3단계 이내):** ① 「1 오늘의 상황」에서 값·단위·출처·출처 시각·조회 시각·기준 시간대를 본다 → ② 「5 재생 실험실」에서 **오류 뒤 회복**을 누른다 → ③ 「4 일별 기록」에서 날짜별 행과 전일 대비를 본다.
3. **통과하면:** 「2 원본·저장·화면 대조」 네 줄이 모두 `일치`, 재생 기록의 판정이 모두 `일치`, 합성 상황판이 `FRESH · error_code: none` · 행 2건 · 120pt.
4. **안 되면:** 실패 유형 이름(응답 지연 등)과 `STALE · 오래된 값` 표시가 마지막 정상값 옆에 붙고 「다시 시도」 단추가 보인다.
