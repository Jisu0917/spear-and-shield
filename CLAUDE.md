# Project: Spear & Shield (창과 방패)

## Game Design Philosophy
이 게임은 단순히 중학생이나 고등학생이 패턴만 익히면 풀리는 게임이 아니다.
보안 전공자, 화이트 해커 지망생, 모의 침투 직무 현직 실무자까지 모두 스릴 있게 즐길 수 있어야 한다.
실무 레드팀 모의 침투에 가깝게 정교화하고, 다양한 도구와 전술(킬체인)을 지속적으로 추가하여 실제 환경에 가깝게 만든다.
최대한 디자인을 실제 Kali와 유사하게 맞추고, 실무 모의 해킹 환경과 유사하게 만들어 현직자도 실감나게 즐기게 한다.

## Hard Constraints
- Simulation only: 절대 실제 공격 코드/도구를 생성하지 않는다.
- 저작권: Kali 드래곤 로고는 OffSec 상표. 원본 드래곤 SVG 디자인 사용 가능.

## Model Usage Policy
1. 사이버 보안 관련 코드/문서 작성은 Opus 4.8 또는 Opus 4.6 모델로 한다.
2. 그 외 작업은 시작 전에 사용자에게 "어떤 모델로 작업할까요?" 라고 묻고 답을 받은 뒤 진행한다.
3. 보안 관련인지 애매하면 물어본다.

## Multi-Session Rule
- "이미지 및 텍스트 편집기" 세션(session_01XZDvweKwJsFajUBj6DTZQu)이 게임 코드를 편집할 수 있음.
- 게임 코드 작업 전 get_session으로 해당 세션이 활성 작업 중인지 확인.
- 활성 작업 중이면: "다른 세션에서 게임 코드를 수정 중이므로 작업을 진행할 수 없습니다."

## Commit Attribution
```
Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XZDvwc8WuudhA73zYBHEv9
```

## PR Footer
```
🤖 Generated with [Claude Code](https://claude.com/claude-code)
https://claude.ai/code/session_01XZDvwc8WuudhA73zYBHEv9
```
