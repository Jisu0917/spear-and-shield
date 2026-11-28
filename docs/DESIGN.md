# 상세 설계 (DESIGN)

> 🚧 Phase 0 작성 예정

## 1. 아키텍처
- 컨테이너: red-team · ubuntu-arena · blue-team · orchestrator · deception(디코이 호스트, canary-receiver)
- 네트워크: arena-net / control-net (모두 `internal: true`) — 상세는 [DECEPTION.md §2](DECEPTION.md#2-전체-구조)

## 2. 오케스트레이터
- 라운드 상태 머신, 판정(BREACH / BLOCKED / TRAPPED / BREACH+DETECTED / EVADED)
- 증거 스냅샷, 이벤트 스키마

## 3. 로드맵
- Phase 0 설계 → 1 취약 서버 → 2 스크립트 공방 → 3 기만 레이어 → 4 리포트 → 5 클라우드 → 6 AI 에이전트
