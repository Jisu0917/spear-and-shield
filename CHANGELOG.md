# 변경 기록 (CHANGELOG)

이 프로젝트의 주요 변경을 기록한다.

- 형식: [Keep a Changelog 1.1.0](https://keepachangelog.com/ko/1.1.0/)
- 버전: [SemVer](https://semver.org/lang/ko/) 0.x를 로드맵 Phase에 맞춘다 — `v0.1.0` = Phase 0(설계) 완료 … `v1.0.0` = Phase 7(게임화) 완료. 자세한 규칙은 [docs/BRANCH-STRATEGY.md §6](docs/BRANCH-STRATEGY.md#6-태그와-릴리스).
- 분류: `추가`(Added) · `변경`(Changed) · `폐기 예정`(Deprecated) · `제거`(Removed) · `수정`(Fixed) · `보안`(Security)

## 기록 규칙

- **PR마다** 사용자에게 보이는 변경이 있으면 `[Unreleased]` 아래 해당 분류에 한 줄 추가한다. 끝에 PR 번호를 단다: `(#12)`
- 컴포넌트를 앞에 굵게 적는다: **arena** · **red** · **blue** · **deception** · **orchestrator** · **infra** · **reports** · **catalog** · **online** · **studio** · **docs** · **repo**
- 취약 경로·미끼와 관련된 항목은 ID를 함께 적는다: `경로 C`, `HT-03`
- Phase를 마치면 `[Unreleased]`를 `[0.N.0] - YYYY-MM-DD`로 바꾸고, 그 커밋에 태그를 단다. 맨 아래 비교 링크도 갱신한다.
- 포맷·오타 같은 사소한 변경, CI·내부 리팩터링만 있는 PR은 적지 않아도 된다.

---

## [Unreleased]

### 추가
- **online** 사건 조사실 BurpSuite·Wireshark GUI 창 — 터미널 텍스트 출력에서 별도 드래그 가능 패널로 전환; BurpSuite Proxy(인터셉트·Forward/Drop·Cookie Jar 편집·HTTP History), Wireshark(디스플레이 필터·프로토콜 색상·패킷 상세); 터미널 명령과 GUI 버튼 이중 제어 (#99)
- **online** 이론 퀴즈 12-07 교안 10문항 추가 — OWASP Top 10(2017/2022/2025), BurpSuite 프록시, ZAP 크롤러, 웹 침투 도구; 총 110문항 (#95)
- **online** 이론 퀴즈 모드 — 23개 교안 기반 95문항(4지선다·O/X·빈칸 채우기), 7개 카테고리, 난이도 필터, 타이머, 오답 복습, localStorage 진행률 저장; 메인 메뉴에 퀴즈 버튼 추가 (#94)
- **online** BurpSuite 쿠키 변조 킬체인 — HTTP 프록시 가로채기→쿠키 변조→관리자 패널 접근(T1557/T1539); Wireshark/tshark 패킷 분석 강화 — 디스플레이 필터(-Y)로 HTTP 쿠키·FTP 자격증명 추출(T1040); 전략서 공격 해설 + 방어 카드 추가 (#93)
- **online** 킬체인 전략서 이론 말풍선 — 전술 제목·명령어에 마우스 호버 시 공격/방어 원리 설명 표시 (112개 항목) (#91)
- **online** 외부 사용자 열거 킬체인 2종 — LDAP 익명 바인딩(T1087.002)·웹 로그인 응답 차이(T1087.001); 전략서 공격 해설 + 방어 카드 추가 (#91)
- **online** 킬체인 전략서에 자격증명 수집 4종(네트워크 스니핑·메모리 덤프·SSH 키 탈취·토큰 재사용) 공격 해설 + 방어 대책 카드 추가 (#90)
- **online** 사건 조사실 난이도별 자격증명 전술 다양화 — 쉬움(메모/설정/기록/스크립트), 보통(+네트워크 스니핑/SSH 키 탈취), 어려움(+메모리 덤프/토큰 재사용); 창·방패 양쪽 4종 신규 전술(T1040/T1003/T1552.004/T1550.001) + CODEX·B_SPOT·힌트·파일시스템 (#89)
- **online** 사건 조사실 난이도별 열거 분기 — 쉬움(finger/rusers, 피벗 없음), 보통(FTP/NFS/웹취약점/SQLi), 어려움(SNMP/X11/UNION SQLi/DB 침투, 피벗 80%); 방패 쪽 외부 열거 차단 스테이지(B_EXT_DEF 10종) + ATTACK 항목 3종 추가 (#88)
- **online** 사건 조사실 트로이 목마 킬체인 — 창 r4(트로이 목마 추적: 피싱→위장 스크립트→SUID 백도어→root), 방패 b4(트로이 목마 관제: 3단계 방어) (#87)
- **online** 일시정지·자동 정지(다른 탭·창으로 가면 멈춤), 플레이 기록(통계·CSV 내보내기), 「움직임 줄이기」 — 전투 아레나·사건 조사실 공통 (#59)
- **online** 전투 아레나 작전 다양화 — 킬체인 4종 → 8종, 라운드마다 다른 주 공격 경로와 방어 전략 (#61)
- **online** 전투 아레나 정찰·전리품 창 「시간 멈추고 읽기」(온라인 대전은 시간이 계속 흐른다는 안내), 사건 조사실 터미널 창 크기 조절 (#62)
- **online** 사건 조사실 「DB 침투」 창 작전(r3) — MySQL 킬체인, 데이터는 모두 가짜·마스킹 (#71)
- **online** 사건 조사실 「DB 관제」 방패 작전(b3) — DB 킬체인 4단계 방어 (#72)
- **online** 랜덤 사건에 DB 침투(MySQL) 경로 — 비밀번호 재사용으로 SSH 피벗 (#73), 경로 직접 선택 목록에도 추가 (#74)
- **online** 전투 아레나 「가벼운 모드」 — 그림자·계단 보정 끄기, 해상도·입자·장식 빛 줄이기(첫 화면·일시정지 메뉴, 기본은 고화질), 느린 프레임이 이어지면 한 번만 안내 (#84)
- **docs** T02 제출문 `docs/제출설명.md` (#63)
- **repo** 저작권 표시 — `LICENSE`(All rights reserved, 심사 목적 실행·재현 허용), `THIRD_PARTY_NOTICES.md`, 게임 화면 하단 © 표시, AI 학습 수집 로봇 차단 `robots.txt`, `docs/저작권-보호.md` (#85)

- **studio** 전투 기록 카드 스튜디오 — 게임 화면에 판정 배지·문구를 얹어 1:1·4:5·9:16 카드로 저장하는 정적 편집기. 매직 바이트 검증, 가림 처리, 메타데이터 제거, SHA-256 증적, 템플릿 CRUD·JSON 가져오기, 보안 이벤트 로그, GitHub Pages 배포 워크플로
- **online** 플레이 기록 창에 「최근 기록으로 카드 만들기」 — 최근 기록을 스튜디오로 넘긴다
- **studio** 「사용법」 버튼과 도움말 대화상자(`?` 키), 직접 테스트용 파일 9종(`samples/test-files/`), 버튼 단위 직접 테스트 순서 `TESTING.md`

- **studio** · **online** 게임 하이라이트를 아레나 마지막 16초(초당 8장)로 늘림 — 스튜디오에 길이 고르기(전체 · 마지막 8초 · 마지막 4초), GIF 인코더를 한 장씩 압축하는 스트리밍 방식으로 바꿔 긴 GIF도 메모리 부담 없이, 하이라이트 한도 160장 · 16MB
- **studio** · **online** 게임 하이라이트 GIF — 게임이 플레이 장면을 녹화(아레나 마지막 4초 실제 속도 · 조사실 명령마다 킬체인 슬라이드, 터미널 IP 자동 가림)해 판 2 메시지로 넘기고, 스튜디오는 장마다 검사한 뒤 「게임 하이라이트」 장면 · 장면 미리보기 · 가림 경고 제공
- **studio** 판정 배지 말을 진영 입장으로(창: 침투 성공·실패 · 방패·미끼: 방어 성공·실패 · 미끼에 걸림/미끼 탐지), 미끼 회피(EVADED) 판정 추가 — 진 쪽도 카드를 만들 수 있게
- **studio** · **online** 게임 결과 화면을 카드 배경으로 넘김 — 기록이 남는 순간 결과 화면을 찍고(사건 조사실은 터미널 글자를 직접 그림), 결과 화면 「🎴 이 판으로 카드 만들기」 버튼. 그림은 교차 출처 메시지로 넘기고 스튜디오가 출처·창·일회용 값·형식을 검사(R-11 · R-12)
- **studio** 캡처한 그림을 Ctrl+V로 붙여넣기
- **studio** 자기소개 사이트(0xathena)에서 가져온 요소를 모두 빼고 「창과 방패」 게임 디자인으로 통일 — 게임 색·로고(창 과 방패)·패널·알약 버튼·진영 그라데이션 주 버튼. 아테나 인장·회로망 그림·워드마크·청동/민트 색·아테나 프레임 카드 스타일 제거(예전 JSON의 `frame` 항목은 받아 주되 무시)
- **studio** 화면 애니메이션(인장 고리 회전 · 스캔선 · 회로 점등)과 「움직임 줄이기」 버튼을 모두 뺌 — 화면은 정지 장식만. 움직이는 카드(GIF) 저장 기능은 그대로
- **studio** 화면 전체를 가로지르던 부엉이 비행을 빼고, 머리말 안에서만 도는 「회로 점등」(빛줄기 + 인장 반짝임)으로 바꿈
- **studio** 움직이는 카드(GIF) — 「등장」·「공방 전환」 장면, 직접 만든 GIF89a 인코더(Web Worker), 가림은 모든 프레임에, 저장 후 메타데이터·프레임 자가 확인, GIF 메타데이터(주석·XMP) 검사
- **studio** 공개 전 점검(DLP) — 저장·템플릿 저장·JSON 내보내기 직전에 개인정보·비밀값 10종(D-01~D-10)을 찾아 확인을 받음, 값은 가려서만 표시·기록
- **studio** 그림 크기(50~400%) · 「그림 옮기기」(끌기 · 휠 확대), 가림 사각형을 그림 기준 좌표로 바꿔 확대·이동해도 가린 자리를 계속 덮음
- **studio** 아테나 프레임 카드 스타일 — 청동 이중 틀 · 모서리 장식 · 아테나 인장 · 회로망 배경, 템플릿 선택 항목 `frame`(없으면 `classic`이라 예전 JSON도 그대로 가져옴)
- **studio** 0xathena 디자인 적용 — 아테나 인장(회전 고리), 회로 배경 머리말, 청동·민트 색, 관제 스캔선, 부엉이 비행, 「움직임 줄이기」

### 변경
- **online** 메인 메뉴에서 전투 아레나·사건 조사실을 같은 비중의 메인 게임으로, 보안 공부는 보조 버튼으로 (#60)
- **online** 전투 아레나 렌더링 최적화(화질 그대로) — 프레임 상한(플레이 60·메뉴 30), 일시정지 중 다시 그리기 줄임, 큰 고해상도 창만 픽셀 배율 상한 (#84)

### 수정
- **docs** T03 제출문 초안(`docs/제출설명-T03.md`)을 저장소에서 내림 — 제출문은 저장소 밖에서 관리
- **online** 사건 조사실 열거 명령 출력 현실성(rwho·rusers·wpscan·whatweb·dirb·gobuster), `-h` 옵션이 도움말로 처리되던 문제, 전투 아레나 가상 고객 표 개인정보 마스킹 (#58)
- **online** 전투 아레나 효과(링·아이콘)를 다 쓴 뒤에도 GPU 메모리에서 지우지 않아 오래 할수록 느려지던 문제 (#84)
- **studio** · **online** 휴대폰(세로 화면 · iPhone)에서 게임 결과 화면 그림이 넘어오지 않던 문제 — 하이라이트가 상한을 넘으면 메시지 전체를 버리던 것을 하이라이트만 버리도록, 세로 화면 장면을 긴 변 640px로, 게임은 상한 안으로 줄여 보냄, 잠든 게임 탭을 위해 스튜디오가 3분 동안 「준비」 신호를 다시 보냄
- **studio** 열려 있는 화면에서 게임 기록 링크(`#record=`)를 받지 못하고 검증 없이 지나가던 문제

---

## [0.1.0] - 2026-11-29

> **Phase 0 — 설계 완료.** 완료 조건: [DESIGN §7](docs/DESIGN.md#7-로드맵과-문서-연결) — DESIGN·VULN-CATALOG·ROUNDS 확정, `catalog/schema` 확정. 릴리스: [v0.1.0](https://github.com/Jisu0917/spear-and-shield/releases/tag/v0.1.0)
>
> ⚠️ Phase 7 선행 작업(#6 — GAME-DESIGN, `online/` 실시간 대전)이 Phase 0 마무리(#3)보다 먼저 머지되어 이 버전에 함께 포함된다.

### 추가
- **docs** 라운드 스토리보드 `ROUNDS.md` R1~R4 — 창 시나리오·기만 설정·방패 브리핑·판정 조건·세미나 토크 포인트, 방패 전략 가이드 (#3)
- **catalog** 미끼 정본 HT-01·03·05·06·07·08 추가, HT-04에 SSH 브레드크럼 체인 통합 (#3)
- **catalog** 침투 경로 D(SambaCry, CVE-2017-7494)·E(LDAP 인젝션), 미끼 HT-09~HT-12 (#6)
- **docs** Phase 7 게임 디자인 `GAME-DESIGN.md` — 결정 로그 G-01~G-42, 시안 이력, 강의 노트 커버리지 (#6)
- **online** 실시간 온라인 대전 웹앱 — `ws` 릴레이 서버, 호스트 권위 넷코드, 로비·안개·재대결, E2E 테스트, Render 배포 설정 `render.yaml` (#6)
- **repo** 브랜치 전략 `docs/BRANCH-STRATEGY.md` — 트렁크 중심 운영, 태그 규칙(Phase 릴리스·캠페인 스냅샷·게임 배포판), `main` 보호 권장값 (#4)
- **docs** 기만형 허니팟 설계안 `DECEPTION.md` — 미끼 카탈로그(HT-01~08), 카나리 이벤트 스키마, 판정 확장(`TRAPPED`), ATT&CK·Engage 매핑, 가드레일
- **docs** 상세 설계 `DESIGN.md` — 컨테이너·네트워크(`backend-net`·`arena-internal`·`arena-dns`), 라운드 상태 머신, 판정 우선순위, MTTD, 이벤트·원장·증거 스키마, 디렉터리별 인터페이스, Preflight
- **docs** `DESIGN.md` 설계 결정 기록(D1~D11), 코어 규칙/런타임 바인딩 분리, 카탈로그 데이터 모델, Phase 7 게임화 (#2)
- **docs** `DESIGN.md` 학습 단계(Tier T1·T2·T3) 구분, 디렉터리·로드맵에 Tier 표시 (#2)
- **docs** 세미나 운영 가이드 `SEMINAR.md` — 교육 철학, 회차 흐름, 커리큘럼, 학습 효과 측정, 배포 범위 (#2)
- **docs** 면접 대비 `INTERVIEW-PREP.md` — 경로 A·B·C, 판정 로직·기만 레이어·Docker 아키텍처 질문 (#2)
- **docs** `VULN-CATALOG.md`를 방어 관점으로 재작성 — 경로 색인, 경로 A(SSH 약한 비밀번호)·B(웹 입력을 통한 서버 명령 실행)·C(설정 파일 노출 + 비밀번호 재사용), 미끼 HT-02·HT-04 설명 (#2)
- **catalog** `catalog/` 데이터 모델 신설 — JSON Schema(path·decoy·host·event), `hosts.yaml`, 판정 적합성 테스트 벡터 `rules/verdict-cases.yaml` (#2)
- **catalog** 경로 정본 `paths/A.yaml`·`B.yaml`·`C.yaml`, 미끼 정본 `decoys/HT-02.yaml`·`HT-04.yaml` — 모두 스키마 검증 통과 (#2)
- **catalog** path 스키마에 세미나 필드(회차·방어 교훈·퀴즈) 추가 (#2)
- **repo** 커밋 컨벤션 `docs/COMMIT-CONVENTION.md`, 기여 가이드 `CONTRIBUTING.md`, 커밋 템플릿 `.gitmessage` (#1)
- **repo** 변경 기록 `CHANGELOG.md` (#5)
- **repo** 초기 스캐폴드 — README(아레나 개요·게임 규칙·로드맵·안전 및 윤리), 폴더별 README, `.gitignore`

### 변경
- **docs** 미끼 ID를 `catalog/decoys` 정본 기준으로 `DECEPTION`·`DESIGN`·`VULN-CATALOG`·`ROUNDS`·`verdict-cases`에 통일 — HT-03 Cowrie SSH, HT-05 관리자 계정 `sysadmin`, HT-06 Jenkins 관리자 웹, HT-07 `canary.arena.internal`, HT-08 비콘 문서 (#3)
- **repo** `CONTRIBUTING.md` 브랜치 prefix에 `design/` 추가 (#4)
- **docs** `DECEPTION.md` §11 열린 질문 확정 — 미끼 추적(시드 확률), 배치 시점(R1 후), MTTD 기준(자기 보고 + 감사 로그 검증), 비콘 열람(참조 URL 요청)
- **docs** README 로드맵에 Phase 7(게임화) 추가 (#2)

---

[Unreleased]: https://github.com/Jisu0917/spear-and-shield/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/Jisu0917/spear-and-shield/releases/tag/v0.1.0
