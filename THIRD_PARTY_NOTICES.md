# 제3자 저작물 고지 (Third-Party Notices)

이 프로젝트의 고유 저작물은 [LICENSE](LICENSE)(All rights reserved)를 따릅니다.
아래 제3자 저작물은 **그 조건이 아니라 각자의 원래 라이선스**를 따르며, 저작권은 각 원저작자에게 있습니다.

## 저장소에 포함된 것

| 저작물 | 위치 | 저작권자 | 라이선스 |
| --- | --- | --- | --- |
| KayKit Adventurers Character Pack 1.0 (기사·도적·주민 모델, 애니메이션) | `online/public/assets/knight.js`, `rogue.js`, `villager.js` (glTF를 변환해 담음) | Kay Lousberg — <https://www.kaylousberg.com> | CC0 1.0 (퍼블릭 도메인) |
| KayKit Medieval Hexagon Pack 1.0 (성·자연 모델) | `online/public/assets/medieval.js` | Kay Lousberg | CC0 1.0 |
| 위 두 KayKit 팩의 모델을 게임과 같은 조명·팀 색으로 뽑은 그림 (기사·도적·창·성) | `board/img/*.webp` | Kay Lousberg (모델) | CC0 1.0 |
| Black Han Sans | `studio/fonts/` | The Black Han Sans Project Authors (Zess Type) | SIL Open Font License 1.1 — [`studio/fonts/LICENSE-black-han-sans.txt`](studio/fonts/LICENSE-black-han-sans.txt) |
| IBM Plex Sans KR | `studio/fonts/` | IBM Corp. | SIL Open Font License 1.1 — [`studio/fonts/LICENSE-ibm-plex-sans-kr.txt`](studio/fonts/LICENSE-ibm-plex-sans-kr.txt) |
| IBM Plex Mono | `studio/fonts/` | IBM Corp. | SIL Open Font License 1.1 — [`studio/fonts/LICENSE-ibm-plex-mono.txt`](studio/fonts/LICENSE-ibm-plex-mono.txt) |

화면 캡처 이미지(`studio/gallery/`)는 본인이 만든 게임 화면이며, 화면 속 3D 모델만 위 KayKit(CC0)입니다.

## 실행할 때 불러오는 것 (저장소에는 없음)

| 저작물 | 불러오는 곳 | 라이선스 |
| --- | --- | --- |
| three.js r128 (`three.min.js`, `GLTFLoader.js`, `SkeletonUtils.js`) | cdnjs · jsDelivr | MIT — Copyright © 2010-2021 three.js authors |
| Black Han Sans · IBM Plex Sans KR · IBM Plex Mono (게임 화면) | Google Fonts | SIL Open Font License 1.1 |
| `ws` (온라인 대전 서버, npm) | `online/package.json` | MIT |
| `paramiko` · `redis` · `pyyaml` (레드팀 실습 도구, pip) | `red-team/requirements.txt` | 각각 LGPL-2.1 · MIT · MIT |
| `redis:7-alpine` (실습 인프라, Docker) | `infra/docker-compose.yml` | Redis — 7.2 이하 BSD-3-Clause, 7.4 이상 RSALv2/SSPLv1 (로컬 실습용으로만 실행) |

## 참고·인용한 자료

- **MITRE ATT&CK®**: 게임과 문서의 공격 기법 ID·이름(예: T1110 Brute Force)은 MITRE ATT&CK에서 인용했습니다.
  © The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation.
  ATT&CK® is a registered trademark of The MITRE Corporation. <https://attack.mitre.org/resources/legal-and-branding/terms-of-use/>
- **MITRE Engage™**: 기만(Deception) 설계의 분류 체계를 참고했습니다. © The MITRE Corporation.
- 게임 속 명령어 이름(nmap, hydra, john, sqlmap 등)은 해당 도구를 **흉내 낸 시뮬레이션 출력**일 뿐이며, 실제 도구의 코드는 포함하지 않습니다.
