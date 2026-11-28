# 🪤 deception — 기만 레이어

방패의 무기고. 설계는 [docs/DECEPTION.md](../docs/DECEPTION.md).

- `honeypots/` — 디코이 호스트 (Cowrie SSH · OpenCanary · 가짜 관리자 웹 · 가짜 클라우드 API)
- `honeytokens/` — 미끼 생성기 + 원장(ledger)
- `canary-receiver/` — 콜백 수신기 (FastAPI) → orchestrator 이벤트

⚠️ 미끼는 신호만 보낸다. 열람자 쪽에서 실행되는 코드는 절대 넣지 않는다.
