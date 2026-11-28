# 📚 catalog — 정본 데이터

침투 경로·미끼·호스트·판정 규칙을 **기계가 읽을 수 있는 데이터**로 관리한다.
실제 아레나(Phase 1~6)와 시뮬레이션 게임(Phase 7)이 같은 데이터를 읽는다. 설계 근거는 [docs/DESIGN.md §9](../docs/DESIGN.md#9-카탈로그-데이터-모델-catalog).

| 위치 | 내용 | 스키마 |
|---|---|---|
| `hosts.yaml` | 논리 호스트 (게임 맵의 칸) | `schema/host.schema.json` |
| `paths/<ID>.yaml` | 침투 경로 하나 = 파일 하나 | `schema/path.schema.json` |
| `decoys/HT-xx.yaml` | 미끼 하나 = 파일 하나 | `schema/decoy.schema.json` |
| `glossary.yaml` | 용어 사전 | — (Phase 1에서 추가) |
| `rules/verdict-cases.yaml` | 판정 적합성 테스트 벡터 | `schema/event.schema.json` (입력 이벤트) |

규칙:
- **YAML이 정본**이다. `docs/VULN-CATALOG.md`의 표와 DECEPTION §4 표는 이 데이터의 뷰다.
- 비밀값·익스플로잇 코드는 넣지 않는다. **설명과 규칙만** 넣는다.
- 모든 경로·미끼는 `learn`·`detect`·`harden`(미끼는 `learn`·`tells`)을 반드시 채운다.
