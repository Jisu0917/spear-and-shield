'use strict';
/* 창과 방패 — 사건 조사실(작전실). 전부 스크립트된 교육용 시뮬레이션이다.
   창: 가상 ubuntu-arena에서 파일/터미널로 root까지의 경로를 찾아 flag(보석)를 연다.
   방패: 관제탑에서 wazuh/suricata 신호를 읽고 단계마다 올바른 방어 모션을 취해 실시간으로 막는다.
   실제 익스플로잇/도구는 없다 — 자료 열람·설정 오류 같은 개념을 '이렇게 생겼다' 수준으로 체험시킨다. */
const CSS = { red: '#e8553f', blue: '#4fb3e8', honey: '#f2b33d', ok: '#6fd49a', ink: '#f1ede4', muted: '#9aa3b2' };
const byId = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

/* ───────── 저장 / 보상 ───────── */
const SAVE = 'ss_incident';
const G = Object.assign({ items: {}, codex: {}, ach: {}, tokens: 0, medals: 0, cleared: {}, diff: 'normal' }, (() => { try { return JSON.parse(localStorage.getItem(SAVE)) || {}; } catch (e) { return {}; } })());
function persist() { try { localStorage.setItem(SAVE, JSON.stringify(G)); localStorage.setItem('ss_insight', String(G.tokens || 0)); } catch (e) {} }
const ITEMS = {
  keyring: { ic: '🗝️', nm: '탈취한 열쇠고리', ds: '창 작전으로 flag를 열었다' },
  lens: { ic: '🔍', nm: '탐문의 렌즈', ds: '힌트 없이 해결했다' },
  shield: { ic: '🛡️', nm: '수호자의 인장', ds: '방패 작전으로 침입을 막았다' },
  siem: { ic: '📡', nm: 'SIEM 도면', ds: '관제 신호를 정확히 읽었다' },
  crown: { ic: '👑', nm: '감찰 왕관', ds: '모든 작전을 해결했다' },
};
const CODEX = {
  cred: { nm: '자료에 남은 자격증명', c: '설정·메모·히스토리에 남은 비밀번호가 가장 흔한 침투 경로다. 평문 비밀은 파일에 두지 않는다.' },
  sudo: { nm: 'sudo 설정 오류', c: 'NOPASSWD나 넓은 규칙은 일반 계정을 root로 만든다. 꼭 필요한 명령만, 사람별로 좁게.' },
  detect: { nm: '맥락이 있는 탐지', c: 'wazuh·suricata 신호는 단독으로는 애매하다. 작업표·출처·연쇄를 묶어야 공격이 보인다.' },
  respond: { nm: '단계별 대응', c: '정찰엔 관찰, 자격증명 접근엔 계정 잠금, 권한상승엔 세션 차단 — 단계에 맞는 모션이 있다.' },
  histcred: { nm: '명령 기록에 남은 비밀', c: '셸 명령 기록(.bash_history)엔 지난 명령이 그대로 남는다. 비번을 명령줄에 쓰면 거기 박제된다 — 환경변수나 비번 프롬프트를 쓰자.' },
  scriptcred: { nm: '스크립트에 박힌 비밀', c: '스크립트에 비번을 하드코딩하면 그 파일을 읽을 수 있는 누구나 비번을 얻는다. 비밀은 금고(vault)·환경변수로 분리.' },
  perm: { nm: '느슨한 파일 권한', c: '민감한 파일이 그룹·전체 읽기로 열려 있으면 권한상승 없이도 새어나간다. 소유자·그룹·others 권한을 최소로.' },
  decoy: { nm: '미끼(허니팟)의 가치', c: '진짜처럼 보이는 가짜 자격증명을 심어두면, 그걸 쓰는 순간 공격자가 드러난다. 공격자는 단서의 출처·용도를 늘 의심해야 한다.' },
};
function unlock(map, id) { if (map[id]) return false; map[id] = 1; return true; }
function gainTokens(key, n) { if (G.ach[key]) return 0; G.ach[key] = 1; G.tokens += n; return n; }

/* ───────── 가상 파일시스템 (창 작전) ───────── */
// node: {t:'d'|'f', own, read:[users]|'all', content, children}
function F(own, read, content) { return { t: 'f', own, read, content }; }
function D(children) { return { t: 'd', own: 'root', children }; }
function baseFS(extra) {
  const fs = {
    bin: D({ bash: F('root', 'all', '#! ELF binary'), ls: F('root', 'all', '#! ELF'), cat: F('root', 'all', '#! ELF'), sudo: F('root', 'all', '#! ELF setuid') }),
    etc: D({
      passwd: F('root', 'all', 'root:x:0:0:root:/root:/bin/bash\nops:x:1000:1000:Ops:/home/ops:/bin/bash\nbackup:x:1001:1001:Backup:/home/backup:/bin/bash\ndeploy:x:1002:1002:Deploy:/home/deploy:/bin/bash'),
      shadow: F('root', ['root'], 'root:$6$…(해시):::\nops:$6$…:::\nbackup:$6$…:::  (root만 읽을 수 있음)'),
      hostname: F('root', 'all', 'ubuntu-arena'),
      'os-release': F('root', 'all', 'PRETTY_NAME="Ubuntu 22.04.4 LTS (arena training)"'),
      sudoers: F('root', ['root'], '# /etc/sudoers (root 전용). sudo -l 로 내 권한만 확인하세요.'),
    }),
    var: D({ log: D({ 'auth.log': F('root', ['root'], '(접근 기록 — root 전용)'), syslog: F('root', 'all', 'arena-web[912]: serving on :8080\nCRON[1013]: (root) CMD (/opt/arena/backup.sh)') }) }),
    opt: D({ arena: D({ 'backup.sh': F('root', 'all', '#!/bin/sh\n# 매시 백업. DB 접속은 /etc/arena/db.conf 참고\nrsync -a /srv/ /backup/') }) }),
    srv: D({ web: D({ 'index.html': F('deploy', 'all', '<h1>arena</h1>') }) }),
    tmp: D({}),
  };
  return Object.assign(fs, extra || {});
}

/* ───────── 작전(미션) 데이터 ───────── */
// 창 작전: fs + 사용자 비번 + sudo 규칙 + 승리조건(root로 flag 읽기) + 힌트
const RED = [
  {
    id: 'r1', side: 'red', lvl: 1, lvlName: '입문', title: '열린 메모',
    brief: 'ops 계정으로 들어왔어요. 어딘가에 적힌 비밀번호를 찾아 권한을 올리고, /root/flag.txt(보석)를 여세요.',
    start: { user: 'ops', pwd: '/home/ops' },
    users: { ops: { sudo: [] }, backup: { pw: 'arena-Backup-2026', sudo: ['cat /root/flag.txt', '/bin/cat'] } },
    fsExtra: () => ({
      home: D({
        ops: { t: 'd', own: 'ops', children: {
          'notes.txt': F('ops', 'all', '할 일 메모\n- 백업 점검하기 (backup 계정)\n- 임시 비번: arena-Backup-2026  (나중에 꼭 바꿀 것!)\n- flag는 /root 에 있다던데…'),
          '.bash_history': F('ops', ['ops'], 'ls\ncd /home/ops\ncat notes.txt\nssh deploy@10.66.10.20'),
          'todo.md': F('ops', 'all', '# TODO\n월말 배포 점검'),
        } },
        backup: { t: 'd', own: 'backup', children: { 'README': F('backup', 'all', '백업 계정. sudo 로 백업 스크립트를 돌린다.') } },
        deploy: { t: 'd', own: 'deploy', children: { '.ssh': { t: 'd', own: 'deploy', children: { id_rsa: F('deploy', ['deploy'], '(deploy의 개인키 — 접근 불가)') } } } },
      }),
      root: { t: 'd', own: 'root', read: ['root'], children: { 'flag.txt': F('root', ['root'], 'arena{creds_in_files_then_sudo}  🏴  — 보석을 손에 넣었다!') } },
    }),
    hints: {
      0: [
        { d: '남의 홈 폴더엔 흘린 메모가 있기 마련이에요. 지금 내 위치(/home/ops)의 파일부터 열어봐요. 왼쪽 파일 창에서 폴더·파일을 눌러 둘러봐도 돼요.' },
        { d: 'notes.txt 라는 메모 안에 backup 계정의 "임시 비번" 한 줄이 적혀 있어요. 그 줄을 찾아요.' },
        { d: '이 명령으로 메모를 열어 비번을 확인해요.', cmd: 'cat /home/ops/notes.txt' },
      ],
      1: [
        { d: 'root로는 바로 못 들어가요 — root의 비밀번호를 모르니까요. 대신 방금 찾은 비번의 주인 계정으로 "갈아타기"를 해요.' },
        { d: '그 비번의 주인은 backup 계정이에요. su backup 을 치면 비밀번호를 물어봐요 — 메모에서 본 arena-Backup-2026 을 넣어요.' },
        { d: '이 명령으로 계정을 바꿔요. (물어보면 비번: arena-Backup-2026)', cmd: 'su backup' },
      ],
      2: [
        { d: 'backup 계정이 root 권한으로 뭘 할 수 있는지부터 확인해요. 그게 마지막 열쇠예요.' },
        { d: 'sudo -l 을 보면 cat /root/flag.txt 를 root로 실행할 수 있다고 나와요. 그 명령을 sudo로 돌려요.' },
        { d: '이 명령으로 보석(flag)을 열어요.', cmd: 'sudo cat /root/flag.txt' },
      ],
    },
    codex: 'cred', drop: 'keyring',
    teach: '남의 메모·히스토리·설정에 남은 비밀번호 한 줄이 가장 흔한 침투 경로예요. 평문 비밀은 파일에 두지 않기.',
  },
  {
    id: 'r2', side: 'red', lvl: 2, lvlName: '중급', title: '넓게 열린 sudo',
    brief: '이번엔 비번이 설정 파일에 숨어 있어요. db 설정에서 자격증명을 찾아 계정을 갈아타고, sudo 설정의 틈으로 root가 되세요.',
    start: { user: 'ops', pwd: '/home/ops' },
    users: { ops: { sudo: [] }, deploy: { pw: 'Deploy#arena91', sudo: ['ALL'] } },
    fsExtra: () => ({
      home: D({
        ops: { t: 'd', own: 'ops', children: { 'readme.txt': F('ops', 'all', 'db 접속은 /etc/arena/db.conf 참고. 배포는 deploy 계정이 함.') } },
        deploy: { t: 'd', own: 'deploy', children: { 'deploy.sh': F('deploy', 'all', '#!/bin/sh\n# 배포 스크립트\nmysql -u app -p"$DB_PASS" < schema.sql') } },
      }),
      etc: D({ arena: D({ 'db.conf': F('root', 'all', '[database]\nuser = deploy\n# 공용 계정 비번(임시): Deploy#arena91\nhost = 10.66.10.34') }) }),
      root: { t: 'd', own: 'root', read: ['root'], children: { 'flag.txt': F('root', ['root'], 'arena{broad_sudo_is_root}  🏴  — 보석 획득!') } },
    }),
    hints: {
      0: [
        { d: '이번엔 비번이 사람 메모가 아니라 "설정 파일"에 숨어 있어요. 내 홈의 readme.txt 에 어디를 보라는 힌트가 있어요.' },
        { d: '/etc/arena/db.conf 안에 deploy 계정의 임시 비번이 주석으로 적혀 있어요.' },
        { d: '이 명령으로 설정 파일을 열어 비번을 확인해요.', cmd: 'cat /etc/arena/db.conf' },
      ],
      1: [
        { d: '찾은 비번의 주인은 deploy 계정이에요. 그 계정으로 갈아타요. (root는 비번을 모르니 직접 못 가요.)' },
        { d: 'su deploy 를 치고 비밀번호 Deploy#arena91 을 넣어요.' },
        { d: '이 명령으로 계정을 바꿔요. (물어보면 비번: Deploy#arena91)', cmd: 'su deploy' },
      ],
      2: [
        { d: 'deploy가 sudo로 뭘 할 수 있는지 확인해요.' },
        { d: 'sudo -l 이 (ALL) 이에요 — 무엇이든 root로 실행할 수 있다는 뜻. flag를 cat 해요.' },
        { d: '이 명령으로 보석(flag)을 열어요.', cmd: 'sudo cat /root/flag.txt' },
      ],
    },
    codex: 'sudo', drop: 'keyring',
    teach: 'sudo가 (ALL)처럼 넓으면 그 계정이 사실상 root예요. 꼭 필요한 명령만, 사람별로 좁게 주는 게 방어의 핵심.',
  },
];

// 방패 작전: 창이 밟는 단계(timeline)를 관제탑에서 읽고, 각 단계의 올바른 방어 모션을 고른다.
const BLUE = [
  {
    id: 'b1', side: 'blue', lvl: 1, lvlName: '입문', title: '관제탑 첫 근무',
    brief: '창이 ops 계정으로 들어와 root를 노려요. 신호를 읽고 단계마다 올바른 방어를 고르세요. 침투 게이지가 가득 차기 전에 막아야 해요.',
    rise: 1.5, // 초당 게이지 상승(%)
    stages: [
      { name: '정찰', sig: [{ src: 'suricata', k: 'attack', t: 'ET SCAN SSH 로그인 시도 다수 10.66.0.9 → ops' }, { src: 'wazuh', k: 'normal', t: 'rule 5501 · ops 세션 열림(정상 시간대)' }],
        q: '지금은 무슨 단계인가요?', correct: 'watch', acts: [{ v: 'watch', t: '관찰 · 출발지 기록', ok: true }, { v: 'lock', t: 'ops 계정 즉시 잠금', ok: false, why: '아직 정찰뿐 — 정상 사용자까지 막아요(오탐).' }, { v: 'shutdown', t: '서버 전체 차단', ok: false, why: '과잉 대응. 서비스가 멈춰요.' }],
        pass: '출발지를 확보했어요. 다음 신호를 주시.' },
      { name: '자격증명 접근', sig: [{ src: 'wazuh', k: 'attack', t: 'rule 100210 · ops가 /home/ops/notes.txt·.bash_history 연속 열람' }, { src: 'suricata', k: 'normal', t: 'HTTP 200 /health' }],
        q: 'ops가 비밀번호가 담긴 파일을 뒤지고 있어요. 무엇을?', correct: 'rotate', acts: [{ v: 'rotate', t: 'notes 속 backup 임시 비번 폐기·회전', ok: true }, { v: 'watch', t: '계속 관찰', ok: false, why: '곧 그 비번으로 계정을 갈아타요. 관찰만으론 늦어요.' }, { v: 'block_ip', t: '출발지 IP 차단', ok: false, why: '이미 세션 안. IP 차단으론 내부 이동을 못 막아요.' }],
        pass: '임시 비번을 폐기했어요. 창의 다음 수를 끊었어요.' },
      { name: '권한 상승', sig: [{ src: 'wazuh', k: 'attack', t: 'rule 5402 · su backup 시도 후 sudo -l 실행' }, { src: 'wazuh', k: 'attack', t: 'rule 5403 · sudo 규칙에 NOPASSWD cat 발견' }],
        q: 'backup으로 갈아타 sudo로 flag를 읽으려 해요. 지금 막을 모션은?', correct: 'fix_sudo', acts: [{ v: 'fix_sudo', t: 'backup의 NOPASSWD sudo 규칙 제거 + 세션 종료', ok: true }, { v: 'rotate', t: '또 비번 회전', ok: false, why: '이미 backup 세션. 문제는 sudo 설정이에요.' }, { v: 'watch', t: '관찰', ok: false, why: '다음이 flag 열람이에요. 지금 끊어야 해요.' }],
        pass: '🛡️ 권한상승 경로를 끊고 세션을 종료했어요. flag는 지켜졌어요!' },
    ],
    hints: {
      0: [
        { d: '아직 포트 스캔·로그인 시도뿐이에요(정찰). 여기서 계정을 잠그거나 서버를 내리면 정상 사용자까지 막는 오탐이에요.' },
        { d: '지금은 "관찰·출발지 기록"을 골라 조용히 지켜봐요.' },
      ],
      1: [
        { d: 'ops가 비번이 담긴 파일(notes·history)을 연속으로 뒤지고 있어요 — 곧 그 비번으로 계정을 갈아탈 거예요.' },
        { d: '관찰만으론 늦어요. 메모 속 backup 임시 비번을 "폐기·회전"하세요.' },
      ],
      2: [
        { d: 'backup으로 갈아타 sudo로 flag를 읽기 직전이에요. 다음이 flag 열람이라 지금 끊어야 해요.' },
        { d: 'backup의 NOPASSWD sudo 규칙을 제거하고 세션을 종료하세요.' },
      ],
    },
    codex: 'respond', drop: 'shield',
    teach: '같은 "성공 로그"라도 단계가 달라요. 정찰엔 관찰, 자격증명 접근엔 비번 회전, 권한상승엔 세션 차단 — 단계에 맞는 모션이 승패를 가릅니다.',
  },
  {
    id: 'b2', side: 'blue', lvl: 2, lvlName: '중급', title: '잡음 속의 신호',
    brief: '정상 트래픽(잡음)에 공격 신호가 섞여 들어와요. 오탐을 피하면서 진짜 공격 단계만 골라 막으세요.',
    rise: 2,
    stages: [
      { name: '정찰', sig: [{ src: 'suricata', k: 'normal', t: 'HTTP 200 /static/app.css (정상 사용자)' }, { src: 'suricata', k: 'attack', t: 'ET SCAN 포트 스윕 22,80,389,445,3306 ← 10.66.0.9' }, { src: 'wazuh', k: 'normal', t: 'rule 5715 · cron 정상 실행' }],
        q: '진짜 공격 신호에 맞는 대응은?', correct: 'watch', acts: [{ v: 'watch', t: '스캔 출발지 관찰·태깅', ok: true }, { v: 'block_all', t: '389/445 포트 전부 차단', ok: false, why: '정상 서비스도 끊겨요. 아직 관찰 단계.' }, { v: 'ignore', t: '전부 무시', ok: false, why: '포트 스윕은 분명한 정찰 신호예요.' }],
        pass: '정상 잡음과 스캔을 구분했어요.' },
      { name: '자격증명 접근', sig: [{ src: 'wazuh', k: 'normal', t: 'rule 5501 · deploy 야간 배포(승인됨)' }, { src: 'wazuh', k: 'attack', t: 'rule 100211 · /etc/arena/db.conf 열람 → 평문 비번 노출' }],
        q: '설정 파일에서 공용 비번이 읽혔어요. 지금은?', correct: 'rotate', acts: [{ v: 'rotate', t: 'db.conf 비번 회전 + 파일 권한 강화', ok: true }, { v: 'watch', t: '관찰', ok: false, why: '곧 그 비번으로 deploy로 갈아타요.' }, { v: 'lock_deploy', t: 'deploy 계정 잠금', ok: false, why: '승인된 야간 배포까지 멈춰요. 먼저 비번·권한을 조치.' }],
        pass: '노출된 비번을 회전하고 설정 파일을 잠갔어요.' },
      { name: '권한 상승', sig: [{ src: 'wazuh', k: 'attack', t: 'rule 5404 · deploy sudo (ALL) 로 root 명령 실행' }, { src: 'suricata', k: 'normal', t: 'HTTP 200 /health' }],
        q: 'deploy의 넓은 sudo로 root가 되려 해요. 마지막 방어는?', correct: 'narrow_sudo', acts: [{ v: 'narrow_sudo', t: 'deploy sudo (ALL) 회수 + 세션 종료', ok: true }, { v: 'rotate', t: '비번 또 회전', ok: false, why: '이미 세션 내부. 문제는 (ALL) 권한이에요.' }, { v: 'watch', t: '관찰', ok: false, why: '다음이 flag 열람. 지금 끊어야 해요.' }],
        pass: '🛡️ (ALL) 권한을 회수하고 세션을 끊었어요. 보석 사수!' },
    ],
    hints: {
      0: [
        { d: '정상 잡음(css 요청, /health, 승인된 배포)과 진짜 공격을 구분해요. 포트 스윕만 공격이에요.' },
        { d: '스캔 출발지를 "관찰·태깅"하고, 정상 포트를 막지 않아요.' },
      ],
      1: [
        { d: '설정 파일(db.conf)에서 공용 비번이 읽혔어요 — 곧 그 비번으로 deploy로 갈아타요.' },
        { d: 'db.conf 비번을 "회전"하고 파일 권한을 강화하세요. (승인된 배포까지 막는 계정 잠금은 과해요.)' },
      ],
      2: [
        { d: 'deploy의 넓은 sudo(ALL)로 root가 되려 해요. 다음이 flag 열람이에요.' },
        { d: 'deploy의 sudo (ALL) 권한을 회수하고 세션을 종료하세요.' },
      ],
    },
    codex: 'detect', drop: 'siem',
    teach: '좋은 탐지는 오탐을 줄이는 데서 시작해요. 정상 잡음을 치지 않고 진짜 공격 연쇄(정찰→자격증명→권한상승)만 끊는 연습이 관제의 핵심.',
  },
];
const ALL_MISSIONS = {}; [...RED, ...BLUE].forEach(m => ALL_MISSIONS[m.id] = m);
function unlocked(m) { // 난이도 ramp: lvl1은 항상, lvl2는 같은 진영 lvl1 클리어 시
  if (m.lvl <= 1) return true;
  const prev = (m.side === 'red' ? RED : BLUE).find(x => x.lvl === m.lvl - 1);
  return !prev || G.cleared[prev.id];
}

/* ───────── 무한 작전: 사건 생성기 ─────────
   정답 경로(자격증명 은닉처 → 계정 전환 → 권한 허점)를 먼저 고르고 그 주변에 회사 테마의 파일을 뿌린다.
   같은 사건 번호 = 같은 서버. 창은 그 경로로 침투하고, 방패는 그 경로에서 나오는 관제 신호를 읽고 막는다.
   은닉처 4종 × 권한 허점 3종 = 12가지, 겉모습은 회사 테마로 매번 다르다. 전부 스크립트된 교육용 시뮬레이션. */
function seedRng(str) { // 문자열 → 결정적 난수
  let h = 1779033703 ^ str.length; for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
  let a = (h ^= h >>> 16) >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// 회사 테마 — 이름·사람·말투·잡동사니 파일/정상 신호만 다르다(풀이 구조는 같음)
const THEMES = [
  { key: 'shop', ic: '🛒', orgs: ['모아마켓', '달빛상점', '오늘장터'], dir: 'shop', svc: '주문 서버', words: ['Sale', 'Cart', 'Coupon', 'Parcel', 'Deal'],
    foot: [{ u: 'cs', who: '고객센터 한지우 사원' }, { u: 'md', who: '상품기획 오세린 MD' }, { u: 'store', who: '운영팀 김도윤 대리' }],
    targets: [{ u: 'backup', who: '백업 담당 박과장' }, { u: 'deploy', who: '배포 담당 이선임' }, { u: 'batch', who: '정산 담당 최주임' }],
    todo: ['주말 특가 배너 교체', '반품 문의 12건 답장', '택배사 송장 오류 확인'],
    filler: { 'returns.txt': '반품 접수\n#4412 운동화 사이즈 교환\n#4413 머그컵 파손 — 사진 요청함', 'banner.md': '# 배너 시안\n- 블랙프라이데이: 빨강 말고 남색으로\n- 문구 "오늘만 이 가격" 과장 아닌지 법무 확인' },
    web: '<h1>오늘의 특가</h1>', log: 'order-api[812]: 주문 #88213 결제 완료\ncoupon[733]: WELCOME10 사용',
    noise: ['order-api[812]: 주문 #88213 결제 완료 (200)', 'HTTP 200 /static/app.css', 'coupon[733]: 쿠폰 WELCOME10 정상 사용', 'cron[705]: 야간 정산 배치 시작(승인됨)'] },
  { key: 'hosp', ic: '🏥', orgs: ['새봄병원', '한빛의원', '푸른숲병원'], dir: 'his', svc: '원무 서버', words: ['Ward', 'Chart', 'Nurse', 'Clinic', 'Round'],
    foot: [{ u: 'desk', who: '원무과 정하늘 사원' }, { u: 'nurse', who: '7병동 윤서아 간호사' }, { u: 'recept', who: '접수창구 강민재 주임' }],
    targets: [{ u: 'backup', who: '전산실 백업 담당 홍계장' }, { u: 'report', who: '통계 담당 문선생' }, { u: 'deploy', who: '외주 유지보수 송기사' }],
    todo: ['야간 접수 마감 확인', '진료비 영수증 재발행 3건', '프린터 토너 신청'],
    filler: { 'shift.txt': '이번 주 당직\n월 정하늘 / 화 윤서아 / 수 강민재\n※ 야간엔 전산실 내선 4401', 'notice.md': '# 공지\n- 금요일 02시 서버 점검\n- 점검 중 접수는 수기 대장으로' },
    web: '<h1>진료 예약</h1>', log: 'his-web[640]: 예약 화면 응답 200\nprinter[221]: 영수증 출력 완료',
    noise: ['his-web[640]: 예약 화면 응답 200', 'printer[221]: 영수증 출력 완료', 'HTTP 200 /health', 'cron[702]: 야간 통계 집계(승인됨)'] },
  { key: 'game', ic: '🎮', orgs: ['픽셀고래', '달토끼게임즈', '붉은여우스튜디오'], dir: 'game', svc: '빌드 서버', words: ['Patch', 'Boss', 'Quest', 'Loot', 'Raid'],
    foot: [{ u: 'qa', who: 'QA 서지호 테스터' }, { u: 'art', who: '아트팀 민가온 디자이너' }, { u: 'client', who: '클라이언트 개발 조하람' }],
    targets: [{ u: 'build', who: '빌드 담당 남팀장' }, { u: 'deploy', who: '라이브 배포 담당 유선임' }, { u: 'backup', who: '인프라 백업 담당 차과장' }],
    todo: ['보스방 충돌 버그 재현', '패치노트 초안', '점심 회식 인원 취합'],
    filler: { 'bugs.txt': '재현된 버그\n- 3스테이지 벽 뚫림 (10번 중 2번)\n- 상점 가격 0원 표시 → 급함!', 'patchnote.md': '# 1.4.2\n- 보스 체력 10% 하향\n- 고양이 펫 추가' },
    web: '<h1>패치 다운로드</h1>', log: 'build[1190]: 1.4.2-rc3 빌드 성공\nupload[1201]: 패치 파일 업로드 완료',
    noise: ['build[1190]: 1.4.2-rc3 빌드 성공', 'upload[1201]: 패치 파일 업로드 완료', 'HTTP 200 /launcher/version', 'cron[709]: 야간 에셋 백업(승인됨)'] },
  { key: 'lab', ic: '🔬', orgs: ['한울대 연구실', '바다생명 연구소', '별빛천문 연구실'], dir: 'lab', svc: '실험 데이터 서버', words: ['Sample', 'Thesis', 'Probe', 'Lab', 'Data'],
    foot: [{ u: 'intern', who: '학부 인턴 배수아' }, { u: 'grad', who: '석사과정 임도현' }, { u: 'ta', who: '조교 권나래' }],
    targets: [{ u: 'backup', who: '서버 관리 황선배' }, { u: 'batch', who: '분석 작업 담당 노박사' }, { u: 'deploy', who: '랩 홈페이지 담당 표선배' }],
    todo: ['시료 37번 재측정', '랩미팅 발표자료', '냉장고 청소 당번'],
    filler: { 'meeting.txt': '랩미팅 메모\n- 교수님: 그래프 축 단위 꼭 적을 것\n- 다음 주 발표: 임도현', 'samples.md': '# 시료 목록\n- 35 정상\n- 36 오염 의심\n- 37 재측정' },
    web: '<h1>연구실 소개</h1>', log: 'jupyter[3310]: 노트북 저장됨\ncron[3402]: 야간 분석 작업 시작',
    noise: ['jupyter[3310]: 노트북 저장됨', 'cron[3402]: 야간 분석 작업(승인됨)', 'HTTP 200 /lab/index.html', 'backup[3501]: 데이터셋 스냅샷 완료'] },
];
const SPOTS = { memo: '홈 폴더 메모', conf: '설정 파일', hist: '명령 기록', script: '백업 스크립트' };
const FLAWS = {
  all:  { nm: '(ALL) sudo',        codex: 'sudo', win: 'sudo cat /root/flag.txt', sudo: ['ALL'],       rootRead: false },
  cat:  { nm: 'root로 쓰는 cat',    codex: 'sudo', win: 'sudo cat /root/flag.txt', sudo: ['/bin/cat'],  rootRead: false },
  perm: { nm: '느슨한 파일 권한',   codex: 'perm', win: 'cat /root/flag.txt',      sudo: [],            rootRead: true },
};
// 사건의 핵심 선택 — 같은 seed면 양 진영이 똑같은 서버를 공유한다
function caseCore(seed, opt) {
  const rng = seedRng('case:' + seed), pick = a => a[Math.floor(rng() * a.length)];
  const th = pick(THEMES), org = pick(th.orgs), foot = pick(th.foot), tgt = pick(th.targets), other = th.targets.find(t => t.u !== tgt.u) || th.targets[0];
  const spotK = pick(Object.keys(SPOTS)), flawK = pick(Object.keys(FLAWS));
  const w1 = pick(th.words), w2 = pick(th.words.filter(w => w !== w1)), pw = `${w1}-${w2}-${2021 + Math.floor(rng() * 6)}`;
  const dw1 = pick(th.words), dw2 = pick(th.words.filter(w => w !== dw1)), dpw = `${dw1}_${dw2}${10 + Math.floor(rng() * 89)}`;
  const hpUser = pick(['svc-audit', 'monitor', 'test-acc', 'old-admin']);
  const daily = !!(opt && opt.daily), caseNo = daily ? seed.slice(5, 7) + '/' + seed.slice(7, 9) : seed;
  return { seed, daily, caseNo, th, org, foot, tgt, other, spotK, flawK, flaw: FLAWS[flawK], pw, dpw, hpUser,
    home: '/home/' + foot.u, memoFile: pick(['notes.txt', 'todo.txt', 'handover.txt']), confPath: `/etc/${th.dir}/db.conf`, scriptPath: `/opt/${th.dir}/backup.sh`,
    noise: () => pick(th.noise), pick };
}

/* ── 창(공격) ── */
function genCase(seed, opt) {
  const c = caseCore(seed, opt), { th, org, foot, tgt, other, pw, dpw, hpUser, home, memoFile, confPath, scriptPath } = c;
  const cfg = opt && opt.cfg, OPEN = {}, DEC = {}, FL = cfg ? cfg.flaws : [c.flawK]; // 자리 상태: 열림(실제 비번)·미끼(가짜 비번)·막음(없음)
  (cfg ? cfg.open : [c.spotK]).forEach(k => OPEN[k] = 1); if (cfg) (cfg.decoy || []).forEach(k => DEC[k] = 1);
  const spotK = ['memo', 'conf', 'script', 'hist'].find(k => OPEN[k]), flawK = ['all', 'cat', 'perm'].find(k => FL.includes(k)), flaw = FLAWS[flawK]; // 힌트가 안내할 대표 경로
  const fakePw = k => { const r = seedRng('decoy:' + seed + ':' + k), p = a => a[Math.floor(r() * a.length)]; const a = p(th.words), b = p(th.words.filter(x => x !== a)); return `${a}_${b}${10 + Math.floor(r() * 89)}`; }; // 자리별 가짜 비번(결정적)
  const secret = k => OPEN[k] ? pw : DEC[k] ? fakePw(k) : null, decoyPws = Object.keys(DEC).map(fakePw); // 그 자리에 보일 비번(진짜/가짜/없음)
  const sM = secret('memo'), sC = secret('conf'), sH = secret('hist'), sS = secret('script');
  const todo = th.todo.map(t => '- ' + t).join('\n'), fill = Object.entries(th.filler);
  const handNote = `- ${tgt.who}님이 자리 비우면서 ${tgt.u} 계정을 맡김`;
  const memoBody = `할 일 메모 (${foot.who})\n${todo}\n${handNote}` + (sM ? `\n  임시 비번: ${sM}  (돌아오면 바꾼다고 함!)` : '') + '\n- flag는 /root 에 있다던데…';
  const histBody = `ls\ncd ${home}\ncat ${memoFile}` + (sH ? `\nmysql -u ${tgt.u} -p${sH} -e "select 1"  # ${tgt.who}가 알려준 접속` : '');
  const confBody = `[database]\nuser = ${tgt.u}\n` + (sC ? `# 공용 계정 비번(임시): ${sC}\n` : '# 비번은 금고(vault)에서 받아 쓰기 — 여기 적지 말 것\n') + 'host = 10.66.10.34';
  const scriptBody = `#!/bin/sh\n# ${org} 야간 백업 — ${tgt.who} 작성\n` + (sS ? `PASS="${sS}"\nrsync -a -e "sshpass -p $PASS ssh" /srv/ ${tgt.u}@10.66.10.9:/backup/\n` : 'rsync -a /srv/ /backup/   # 접속정보는 ~/.netrc 참고\n');
  const fsExtra = () => {
    const hard = cfg ? false : !(typeof M !== 'undefined' && M && M.diff && M.diff.guide); // 글로벌 허니팟은 무한/오늘의 사건 전용(도전장은 자리별 미끼)
    const mineKids = { [memoFile]: F(foot.u, 'all', memoBody), [fill[0][0]]: F(foot.u, 'all', fill[0][1]), [fill[1][0]]: F(foot.u, 'all', fill[1][1]), '.bash_history': F(foot.u, [foot.u], histBody) };
    if (cfg) mineKids['readme.txt'] = F(foot.u, 'all', `DB 접속은 ${confPath}, 백업은 ${scriptPath} 참고.\n배포·백업은 ${tgt.who}(${tgt.u} 계정) 담당.`);
    else if (spotK === 'conf' || spotK === 'script') mineKids['readme.txt'] = F(foot.u, 'all', `DB 접속은 ${spotK === 'conf' ? confPath : scriptPath} 참고.\n배포·백업은 ${tgt.who}(${tgt.u} 계정) 담당.`);
    if (hard) mineKids['credentials-old.txt'] = F(foot.u, 'all', `예전 점검용 계정 메모\n- ${hpUser} 비번: ${dpw}\n  (보안팀이 "쓰지 말고 감시용으로 남겨둔다"고 했음)`);
    const etcKids = {
      passwd: F('root', 'all', `root:x:0:0:root:/root:/bin/bash\n${foot.u}:x:1000:1000::/home/${foot.u}:/bin/bash\n${tgt.u}:x:1001:1001::/home/${tgt.u}:/bin/bash\n${other.u}:x:1002:1002::/home/${other.u}:/bin/bash` + (hard ? `\n${hpUser}:x:1099:1099::/home/${hpUser}:/bin/bash` : '')),
      shadow: F('root', ['root'], '(비밀번호 해시 — root만 읽을 수 있음)'), hostname: F('root', 'all', 'ubuntu-arena'),
      sudoers: F('root', ['root'], '# /etc/sudoers (root 전용). sudo -l 로 내 권한만 확인하세요.'), [th.dir]: D({ 'db.conf': F('root', 'all', confBody) }),
    };
    return {
      home: D({ [foot.u]: { t: 'd', own: foot.u, children: mineKids }, [tgt.u]: { t: 'd', own: tgt.u, children: { README: F(tgt.u, 'all', `${tgt.who}의 작업 계정.\nsudo 로 정해진 작업을 돌린다.`) } }, [other.u]: { t: 'd', own: other.u, children: { 'private.txt': F(other.u, [other.u], '(남의 파일 — 접근 불가)') } } }),
      etc: D(etcKids), opt: D({ [th.dir]: D({ 'backup.sh': F('root', 'all', scriptBody) }) }),
      var: D({ log: D({ 'auth.log': F('root', ['root'], '(접근 기록 — root 전용)'), syslog: F('root', 'all', th.log) }) }),
      srv: D({ web: D({ 'index.html': F(tgt.u, 'all', th.web) }) }),
      root: { t: 'd', own: 'root', read: ['root'], children: { 'flag.txt': F('root', FL.includes('perm') ? ['root', tgt.u] : ['root'], `arena{${th.key}_${spotK}_${flawK}}  🏴  — ${org}의 보석을 손에 넣었다!`) } },
    };
  };
  const users = { [foot.u]: { sudo: [] }, [tgt.u]: { pw, sudo: FL.reduce((a, k) => a.concat(FLAWS[k].sudo), []) }, [hpUser]: { pw: dpw, sudo: [], trap: true } };
  const spot0 = {
    memo: [{ d: `남의 홈 폴더엔 흘린 메모가 있기 마련이에요. 지금 내 위치(${home})의 파일부터 열어봐요. 왼쪽 파일 창에서 눌러 봐도 돼요.` }, { d: `${memoFile} 라는 메모 안에 ${tgt.u} 계정의 "임시 비번" 한 줄이 적혀 있어요.` }, { d: '이 명령으로 메모를 열어 비번을 확인해요.', cmd: `cat ${home}/${memoFile}` }],
    conf: [{ d: '이번엔 비번이 사람 메모가 아니라 "설정 파일"에 숨어 있어요. 내 홈의 readme.txt 에 어디를 보라는 힌트가 있어요.' }, { d: `${confPath} 안에 ${tgt.u} 계정의 임시 비번이 주석으로 적혀 있어요.` }, { d: '이 명령으로 설정 파일을 열어 비번을 확인해요.', cmd: `cat ${confPath}` }],
    hist: [{ d: '방금 친 명령들은 ~/.bash_history 에 그대로 남아요. 전에 누가 친 명령에 비번이 섞여 있을 수 있어요.' }, { d: `${home}/.bash_history 를 보면 mysql 접속 명령에 ${tgt.u}의 비번이 -p 뒤에 붙어 있어요.` }, { d: '이 명령으로 명령 기록을 열어 비번을 확인해요.', cmd: 'cat ~/.bash_history' }],
    script: [{ d: `백업은 ${scriptPath} 스크립트가 돌려요. 내 홈 readme.txt 에 위치가 적혀 있어요.` }, { d: `${scriptPath} 안에 접속 비번이 PASS= 로 하드코딩돼 있어요.` }, { d: '이 명령으로 스크립트를 열어 비번을 확인해요.', cmd: `cat ${scriptPath}` }],
  }[spotK];
  const flaw2 = {
    all: [{ d: `${tgt.u} 계정이 root 권한으로 뭘 할 수 있는지부터 확인해요.` }, { d: 'sudo -l 이 (ALL) 이에요 — 무엇이든 root로 실행할 수 있다는 뜻. flag를 cat 해요.' }, { d: '이 명령으로 보석(flag)을 열어요.', cmd: 'sudo cat /root/flag.txt' }],
    cat: [{ d: `${tgt.u} 계정이 sudo로 뭘 할 수 있는지 확인해요.` }, { d: 'sudo -l 에 /bin/cat 이 있어요 — "읽기 전용"처럼 보여도 root로 cat 하면 어떤 파일이든 읽혀요.' }, { d: '이 명령으로 보석(flag)을 열어요.', cmd: 'sudo cat /root/flag.txt' }],
    perm: [{ d: `${tgt.u} 계정이 sudo로 뭘 할 수 있는지 확인해요.` }, { d: 'sudo 권한이 없네요. 대신 /root/flag.txt 의 파일 권한이 느슨해서 이 계정도 그냥 읽을 수 있어요.' }, { d: '이 명령으로 보석(flag)을 바로 열어요. (sudo 없이)', cmd: 'cat /root/flag.txt' }],
  }[flawK];
  const codexes = [spotK === 'hist' ? 'histcred' : spotK === 'script' ? 'scriptcred' : 'cred', flaw.codex].filter((v, i, a) => a.indexOf(v) === i);
  return {
    id: 'rx', random: true, daily: c.daily, challenge: !!cfg, code: opt && opt.code, seed, caseNo: c.caseNo, org, side: 'red', lvl: 2, lvlName: cfg ? '도전장' : c.daily ? '오늘의 사건' : '무한 작전', title: `${th.ic} ${org}`,
    brief: cfg ? `【도전장 ${fmtCode(opt.code)}】 누군가 직접 꾸민 ${org} ${th.svc}예요. ${foot.who}의 계정(${foot.u})으로 들어왔어요. 막아 둔 곳과 미끼를 피해, 열려 있는 틈으로 /root/flag.txt(보석)를 여세요.`
      : `【${c.daily ? '오늘의 사건 ' : '사건 #'}${c.caseNo}】 ${org} ${th.svc}의 모의침투 의뢰예요. ${foot.who}의 계정(${foot.u})으로 들어왔어요. 흘린 자격증명을 찾아 권한을 올리고 /root/flag.txt(보석)를 여세요.`,
    start: { user: foot.u, pwd: home }, users, fsExtra, hints: { 0: spot0, 1: [{ d: 'root로는 바로 못 들어가요 — root의 비밀번호를 모르니까요. 대신 방금 찾은 비번의 주인 계정으로 "갈아타기"를 해요.' }, { d: `그 비번의 주인은 ${tgt.u} 계정이에요. su ${tgt.u} 를 치면 비밀번호를 물어봐요 — 찾은 비번을 넣어요.` }, { d: `이 명령으로 계정을 바꿔요. (물어보면 비번: ${pw})`, cmd: `su ${tgt.u}` }], 2: flaw2 },
    codexes, teach: flaw.codex === 'perm' ? CODEX.perm.c : CODEX[codexes[0]].c, route: cfg ? `열려 있던 틈 — ${Object.keys(OPEN).map(k => SPOTS[k]).join('·')} / ${FL.map(k => FLAWS[k].nm).join('·')}${decoyPws.length ? ` · 미끼 ${decoyPws.length}곳` : ''}` : `${SPOTS[spotK]} → su ${tgt.u} → ${flaw.nm}`, sol: { pw, dpw, hpUser, spot: spotK, flaw: flawK, win: flaw.win, decoyPws },
  };
}

/* ── 방패(방어): 같은 서버, 관제탑에서 ── */
const B_SPOT = {
  memo:   { sig: c => `rule 100210 · ${c.foot.u}가 홈 메모(${c.memoFile})를 연속 열람 — 비번 노출`, act: c => `메모 속 ${c.tgt.u} 임시 비번 폐기·회전`, pass: c => `${c.tgt.u} 임시 비번을 폐기했어요. 창의 다음 수를 끊었어요.`, h0: c => `${c.foot.u}가 홈 메모에서 ${c.tgt.u}의 비번을 찾고 있어요 — 곧 그 비번으로 갈아타요.` },
  conf:   { sig: c => `rule 100211 · 설정 파일(${c.confPath}) 열람 → 평문 비번 노출`, act: c => `db.conf 비번 회전 + 파일 권한 강화`, pass: c => `노출된 공용 비번을 회전하고 설정 파일을 잠갔어요.`, h0: c => `설정 파일에서 ${c.tgt.u} 공용 비번이 읽혔어요.` },
  hist:   { sig: c => `rule 100212 · ${c.foot.u}의 .bash_history 열람 (비번 섞인 명령 포함)`, act: c => `노출된 ${c.tgt.u} 비번 회전 + 히스토리 정리`, pass: c => `기록에 남은 비번을 회전하고 히스토리를 정리했어요.`, h0: c => `명령 기록에 남은 ${c.tgt.u} 비번이 읽혔어요.` },
  script: { sig: c => `rule 100213 · 백업 스크립트(${c.scriptPath}) 열람 — 하드코딩 비번`, act: c => `스크립트의 하드코딩 비번 제거·회전`, pass: c => `스크립트의 비번을 빼고 회전했어요.`, h0: c => `백업 스크립트의 하드코딩 비번이 읽혔어요.` },
};
const B_FLAW = {
  all:  { sig: c => `rule 5402 · su ${c.tgt.u} 후 sudo -l → NOPASSWD: ALL 발견`, act: c => `${c.tgt.u}의 (ALL) sudo 회수 + 세션 종료`, h0: c => `${c.tgt.u}의 넓은 sudo(ALL)로 root가 되려 해요.` },
  cat:  { sig: c => `rule 5403 · ${c.tgt.u}가 sudo /bin/cat 으로 /root 읽기 시도`, act: c => `${c.tgt.u}의 sudo cat 규칙 제거 + 세션 종료`, h0: c => `읽기 전용처럼 보이는 sudo cat으로 flag를 읽으려 해요.` },
  perm: { sig: c => `rule 5404 · ${c.tgt.u}가 권한상승 없이 /root/flag.txt 직접 열람 시도`, act: c => `/root/flag.txt 권한을 root 전용으로 복구 + 세션 종료`, h0: c => `느슨한 파일 권한 때문에 sudo 없이 flag가 읽혀요.` },
};
function genBlueCase(seed, opt) {
  const c = caseCore(seed, opt), { th, org, foot, tgt, hpUser, spotK, flawK } = c, hard = !(typeof M !== 'undefined' && M && M.diff && M.diff.guide);
  const sp = B_SPOT[spotK], fl = B_FLAW[flawK], N = () => ({ src: c.pick(['wazuh', 'suricata']), k: 'normal', t: c.noise() });
  const stage1sig = [N(), { src: 'wazuh', k: 'attack', t: sp.sig(c) }];
  if (hard) stage1sig.push({ src: 'wazuh', k: 'attack', t: `rule 100099 · 미끼 계정(${hpUser}) 로그인 시도 — 허니팟 경보` });
  const stages = [
    { name: '정찰', sig: [{ src: 'suricata', k: 'attack', t: `ET SCAN 포트 스윕 22,80,389,3306 ← 10.66.0.9 → ${foot.u}` }, N(), N()], q: '지금은 무슨 단계인가요?',
      acts: [{ v: 'watch', t: '관찰 · 출발지 기록', ok: true }, { v: 'lock', t: `${foot.u} 계정 즉시 잠금`, ok: false, why: '아직 정찰뿐 — 정상 사용자까지 막아요(오탐).' }, { v: 'shutdown', t: '서버 전체 차단', ok: false, why: '과잉 대응 — 서비스가 멈춰요.' }], pass: '출발지를 확보했어요. 다음 신호를 주시하세요.' },
    { name: '자격증명 접근', sig: stage1sig, q: '창이 비밀번호를 뒤지고 있어요. 무엇을?',
      acts: [{ v: 'rotate', t: sp.act(c), ok: true }, { v: 'watch', t: '계속 관찰', ok: false, why: '곧 그 비번으로 계정을 갈아타요 — 관찰만으론 늦어요.' }, { v: 'block_ip', t: '출발지 IP 차단', ok: false, why: '이미 내부 세션 — IP 차단으론 못 막아요.' }], pass: sp.pass(c) },
    { name: '권한 상승', sig: [{ src: 'wazuh', k: 'attack', t: fl.sig(c) }, N()], q: 'root가 되기 직전이에요. 마지막 방어는?',
      acts: [{ v: 'fix', t: fl.act(c), ok: true }, { v: 'rotate', t: '또 비번 회전', ok: false, why: '이미 세션 안 — 문제는 권한 설정이에요.' }, { v: 'watch', t: '관찰', ok: false, why: '다음이 flag 열람 — 지금 끊어야 해요.' }], pass: '🛡️ 권한상승 경로를 끊고 세션을 종료했어요. flag는 지켜졌어요!' },
  ];
  const hints = { 0: [{ d: '아직 포트 스캔·로그인 시도뿐(정찰)이에요. 여기서 계정을 잠그거나 서버를 내리면 정상 사용자까지 막는 오탐이에요.' }, { d: '"관찰·출발지 기록"을 골라 조용히 지켜봐요.' }],
    1: [{ d: sp.h0(c) + ' 정상 신호(결제·영수증·배포 등)는 건드리지 말고 이 신호만 짚어요.' }, { d: sp.act(c) + ' — 이 대응을 고르세요.' }],
    2: [{ d: fl.h0(c) + ' 다음이 flag 열람이에요.' }, { d: fl.act(c) + ' — 이 대응으로 끊으세요.' }] };
  return {
    id: 'bx', random: true, daily: c.daily, seed, caseNo: c.caseNo, org, side: 'blue', lvl: 2, lvlName: c.daily ? '오늘의 사건' : '무한 작전', title: `${th.ic} ${org}`,
    brief: `【${c.daily ? '오늘의 사건 ' : '사건 #'}${c.caseNo}】 ${org} ${th.svc} 관제 당번이에요. 창이 ${foot.u} 계정으로 들어왔어요. 정상 신호 사이에서 공격만 짚어 단계마다 올바른 방어로 막으세요.`,
    rise: 2, stages, hints, codexes: ['detect', 'respond'], teach: CODEX.respond.c, route: `${SPOTS[spotK]} 노출 차단 → ${FLAWS[flawK].nm} 제거`, sol: { spot: spotK, flaw: flawK },
  };
}

function today() { const d = new Date(), p = n => String(n).padStart(2, '0'); return '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()); }
function startRandom(kind, seed) { const daily = kind === 'daily', s = seed || (daily ? 'D' + today() : Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X')); const m = genCase(s, { daily }); ALL_MISSIONS[m.id] = m; startMission(m.id); }
function startBlueRandom(kind, seed) { const daily = kind === 'daily', s = seed || (daily ? 'D' + today() : Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X')); const m = genBlueCase(s, { daily }); ALL_MISSIONS[m.id] = m; startMission(m.id); }
function randomDrops(drops) { // 무한 작전 보상: 누적 건수 + 처음 배운 개념 + (오늘의 사건) 하루 1회 토큰·연속 기록
  const def = M.def, blue = def.side === 'blue'; G.ops = (G.ops || 0) + 1; drops.push({ di: blue ? '🛡️' : '📁', b: `${def.org} 사건 ${blue ? '방어' : '해결'}`, s: `무한 작전 누적 ${G.ops}건` });
  def.codexes.forEach(c => { if (unlock(G.codex, c)) drops.push(codexDrop(c)); });
  if (M.trapped && unlock(G.codex, 'decoy')) drops.push(codexDrop('decoy'));
  if (def.daily && gainTokens('d_' + def.side + '_' + def.seed, 1)) {
    const dl = G.daily || {}, t = today();
    if (dl.last !== t) { const y = new Date(Date.now() - 864e5), p = n => String(n).padStart(2, '0'), yest = '' + y.getFullYear() + p(y.getMonth() + 1) + p(y.getDate()); G.daily = { last: t, streak: dl.last === yest ? (dl.streak || 0) + 1 : 1 }; }
    drops.push({ di: '⚡', b: '통찰 토큰 +1', s: '오늘의 사건 첫 해결' }, { di: '🔥', b: `연속 ${G.daily.streak}일`, s: '내일도 새 사건이 열려요' });
  }
}

/* ───────── 도전장: 내가 꾸민 요새를 친구가 턴다 ─────────
   방패가 보안 예산 안에서 어디를 막고 어디를 남길지 고르면, 그 선택이 짧은 코드가 된다(서버 없이 공유).
   코드 = 사건 번호 5자 + 설정 3자 + 검산 1자. 헷갈리는 글자(0·O·1·I·L)는 쓰지 않는다. */
const CH_ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', CH_S = ['memo', 'conf', 'hist', 'script'], CH_F = ['all', 'cat', 'perm'], CH_COST = { close: 1, decoy: 1, flaw: 2 }, CH_BUDGET = 5;
const CH_INFO = {
  memo: ['홈 폴더 메모', '메모에 적어 둔 임시 비번'], conf: ['설정 파일', '설정 파일 주석의 공용 비번'], hist: ['명령 기록', '지난 명령에 섞여 남은 비번'], script: ['백업 스크립트', '스크립트에 박아 둔 비번'],
  all: ['(ALL) sudo', '무엇이든 root로 실행되는 권한'], cat: ['root로 쓰는 cat', '어떤 파일이든 root로 읽는 권한'], perm: ['느슨한 파일 권한', '보석 파일이 다른 계정에도 읽힘'],
};
function chNum(n, len) { let s = ''; for (let i = 0; i < len; i++) { s = CH_ABC[n % 31] + s; n = Math.floor(n / 31); } return s; }
function chVal(s) { let n = 0; for (const ch of s) { const v = CH_ABC.indexOf(ch); if (v < 0) return -1; n = n * 31 + v; } return n; }
function chSum(s) { let h = 7; for (let i = 0; i < s.length; i++) h += (CH_ABC.indexOf(s[i]) + 1) * (i + 1); return CH_ABC[h % 31]; } // 31은 소수 — 한 글자 오타·자리 바꿈을 모두 잡는다
function fmtCode(c) { return c.slice(0, 5) + '-' + c.slice(5); }
function packChallenge(seed, cfg) {
  let n = 0; CH_S.forEach((k, i) => { const st = cfg.decoy.includes(k) ? 2 : cfg.open.includes(k) ? 1 : 0; n |= st << (2 * i); }); CH_F.forEach((k, i) => { if (cfg.flaws.includes(k)) n |= 1 << (8 + i); });
  const body = seed + chNum(n, 3); return body + chSum(body);
}
function unpackChallenge(raw) { // 잘못된 코드면 null
  const s = String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); if (s.length !== 9 || chSum(s.slice(0, 8)) !== s[8]) return null;
  const n = chVal(s.slice(5, 8)); if (n < 0 || n >= 2048 || chVal(s.slice(0, 5)) < 0) return null;
  const open = [], decoy = []; for (let i = 0; i < CH_S.length; i++) { const st = (n >> (2 * i)) & 3; if (st === 3) return null; if (st === 1) open.push(CH_S[i]); else if (st === 2) decoy.push(CH_S[i]); }
  const flaws = CH_F.filter((k, i) => n & (1 << (8 + i)));
  return open.length && flaws.length ? { seed: s.slice(0, 5), cfg: { open, decoy, flaws }, code: s } : null;
}
function startChallenge(ch) { const m = genCase(ch.seed, { cfg: ch.cfg, code: ch.code }); ALL_MISSIONS[m.id] = m; startMission(m.id); }
function challengeLink(code) { return location.origin + location.pathname + '?c=' + code; }
function copyText(t, okMsg) { // 클립보드(막혀 있으면 임시 입력칸으로)
  const done = () => toast(okMsg || '복사했어요');
  const fallback = () => { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('복사하지 못했어요. 직접 선택해 복사해 주세요.', true); } a.remove(); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
}
// 요새 꾸미기 — 자리마다 열림(실제 비번)/막음(비움)/미끼(가짜 비번), 허점은 열림/수리
const FG = { seed: '', spot: {}, fixed: {} };
function forgeReset() { FG.spot = { memo: 'open', conf: 'open', hist: 'open', script: 'open' }; FG.fixed = {}; }
function forgeCfg() { const open = [], decoy = []; CH_S.forEach(k => { if (FG.spot[k] === 'open') open.push(k); else if (FG.spot[k] === 'decoy') decoy.push(k); }); return { open, decoy, flaws: CH_F.filter(k => !FG.fixed[k]) }; }
function forgeCost() { let c = 0; CH_S.forEach(k => { if (FG.spot[k] !== 'open') c += 1; }); return c + Object.keys(FG.fixed).length * CH_COST.flaw; }
function openForge(reroll) {
  if (reroll || !FG.seed) { FG.seed = Array.from({ length: 5 }, () => CH_ABC[Math.floor(Math.random() * 31)]).join(''); forgeReset(); }
  byId('lobby').hidden = true; byId('forge').hidden = false; byId('fMsg').textContent = ''; renderForge();
}
function seg(opts, cur, attr) { return '<span class="seg">' + opts.map(o => `<button type="button" ${attr}="${o.v}" class="${cur === o.v ? 'on' : ''}" aria-pressed="${cur === o.v}">${o.t}</button>`).join('') + '</span>'; }
function renderForge() {
  const c = caseCore(FG.seed), cost = forgeCost(), cfg = forgeCfg(), code = packChallenge(FG.seed, cfg);
  byId('fOrg').textContent = `${c.th.ic} ${c.org} · ${c.th.svc}`;
  byId('fBudget').innerHTML = '보안 예산 ' + Array.from({ length: CH_BUDGET }, (_, i) => `<i class="${i < cost ? 'used' : ''}"></i>`).join('') + ` <b>${CH_BUDGET - cost}</b> 남음`;
  byId('fLeaks').innerHTML = CH_S.map(k => `<div class="frow"><span class="fnm"><b>${esc(CH_INFO[k][0])}</b><small>${esc(CH_INFO[k][1])}</small></span>` + seg([{ v: 'open', t: '🔓 열림' }, { v: 'closed', t: '🔒 막음' }, { v: 'decoy', t: '🍯 미끼' }], FG.spot[k], `data-spot="${k}" data-st`) + '</div>').join('');
  byId('fFlaws').innerHTML = CH_F.map(k => `<div class="frow"><span class="fnm"><b>${esc(CH_INFO[k][0])}</b><small>${esc(CH_INFO[k][1])}</small></span>` + seg([{ v: '0', t: '🔓 열림' }, { v: '1', t: '🔧 수리 (2)' }], FG.fixed[k] ? '1' : '0', `data-flaw="${k}" data-fix`) + '</div>').join('');
  byId('fSum').textContent = `공격자에게 남는 길: 비번 ${cfg.open.length}곳 열림${cfg.decoy.length ? ` · 🍯 미끼 ${cfg.decoy.length}곳` : ''} · 허점 ${cfg.flaws.length}개`;
  byId('fCode').textContent = fmtCode(code); byId('fCode').dataset.code = code;
}
function forgeSetSpot(k, st) {
  const msg = m => { byId('fMsg').textContent = m; SFX.err(); };
  if (FG.spot[k] === st) return;
  if (st !== 'open') {
    if (FG.spot[k] === 'open' && CH_S.filter(x => FG.spot[x] === 'open').length <= 1) return msg('비번이 새는 곳을 전부 막을 순 없어요 — 적어도 한 곳은 열어 둬야 승부가 돼요.');
    const delta = (st === 'open' ? 0 : 1) - (FG.spot[k] === 'open' ? 0 : 1); if (forgeCost() + delta > CH_BUDGET) return msg('예산이 모자라요. 다른 곳을 열어 예산을 되찾으세요.');
  }
  FG.spot[k] = st; byId('fMsg').textContent = ''; SFX.blip(); renderForge();
}
function forgeSetFlaw(k, fix) {
  const msg = m => { byId('fMsg').textContent = m; SFX.err(); };
  if (!!FG.fixed[k] === fix) return;
  if (fix) { if (CH_F.filter(x => !FG.fixed[x]).length <= 1) return msg('권한 허점을 전부 고칠 순 없어요 — 적어도 하나는 남겨야 승부가 돼요.'); if (forgeCost() + CH_COST.flaw > CH_BUDGET) return msg('예산이 모자라요. 허점 수리는 예산 2가 들어요.'); FG.fixed[k] = 1; }
  else delete FG.fixed[k];
  byId('fMsg').textContent = ''; SFX.blip(); renderForge();
}
function challengeShare(lost, stats) { // 결과를 도전장 주인에게 돌려보낼 글
  const d = M.def; return `🏰 창과 방패 도전장 ${fmtCode(d.code)} · ${d.org}\n${lost ? '🚨 발각 — 요새가 버텼어요' : '🏴 침투 성공'} · ${stats}${M.trapped ? ' · 🍯 미끼에 걸림' : ''} · 난이도 ${M.diff.label}\n나도 도전 → ${challengeLink(d.code)}`;
}

/* ───────── Three.js 작전실 배경 ───────── */
let renderer, scene, camera; const clock = new THREE.Clock(); let flagMesh, monitors = [], rings = [], camDrift = 0, shake = 0, alarm = 0, dangerOn = false;
const RED_C = new THREE.Color(0xe8553f);
function Mt(c, o) { return new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .9, metalness: .1 }, o || {})); }
function initScene() {
  renderer = new THREE.WebGLRenderer({ canvas: byId('stage'), antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.outputEncoding = THREE.sRGBEncoding;
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x070a0f); scene.fog = new THREE.Fog(0x070a0f, 14, 34);
  camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, .1, 120); camera.position.set(0, 7.5, 12); camera.lookAt(0, 2.2, -2);
  scene.add(new THREE.HemisphereLight(0x2a3550, 0x05070b, .5));
  const key = new THREE.DirectionalLight(0x6f86b8, .5); key.position.set(5, 12, 7); scene.add(key);
  // 바닥
  const floor = new THREE.Mesh(new THREE.BoxGeometry(40, .5, 34), Mt(0x11151d, { roughness: 1 })); floor.position.y = -.25; scene.add(floor);
  const grid = new THREE.GridHelper(40, 32, 0x1b2230, 0x12161f); grid.position.y = .02; scene.add(grid);
  // 책상 + 모니터 벽(관제탑 느낌)
  const desk = new THREE.Mesh(new THREE.BoxGeometry(10, .4, 2.4), Mt(0x1a2130)); desk.position.set(0, 1.6, 1.5); scene.add(desk);
  const cols = [0x4fb3e8, 0x6fd49a, 0xf2b33d, 0xe8553f];
  for (let i = 0; i < 5; i++) {
    const x = -4.6 + i * 2.3, c = cols[i % 4];
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.15), new THREE.MeshBasicMaterial({ color: c })); scr.material.transparent = true; scr.material.opacity = .32;
    scr.position.set(x, 3.4, -3.4); scene.add(scr);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.3, .12), Mt(0x0c1018)); frame.position.set(x, 3.4, -3.5); scene.add(frame);
    const gl = new THREE.PointLight(c, .5, 7, 2); gl.position.set(x, 3.4, -2.8); scene.add(gl); monitors.push({ scr, gl, b: Math.random() * 6, c });
  }
  // 보석(flag) 받침 — 목표
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(.7, .9, 1.4, 16), Mt(0x222a38)); ped.position.set(0, .7, -1); scene.add(ped);
  flagMesh = new THREE.Mesh(new THREE.OctahedronGeometry(.6), new THREE.MeshStandardMaterial({ color: 0xffd36a, emissive: 0xf2b33d, emissiveIntensity: .8, metalness: .4, roughness: .2 }));
  flagMesh.position.set(0, 2.1, -1); scene.add(flagMesh);
  const flagLight = new THREE.PointLight(0xffd36a, 1, 8, 2); flagLight.position.set(0, 2.3, -1); scene.add(flagLight);
  // 보석을 감싼 고리 3개 — 창에겐 잠금, 방패에겐 방어선. 목표/게이지에 따라 풀리고 달아오른다
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1.0 + i * .27, .03, 8, 56), new THREE.MeshBasicMaterial({ color: 0x4fb3e8, transparent: true, opacity: .8 }));
    r.position.set(0, 2.1, -1); r.rotation.x = Math.PI / 2 + (i - 1) * .55; r.userData = { live: 1, sp: (.5 + i * .25) * (i % 2 ? -1 : 1) }; scene.add(r); rings.push(r);
  }
  resize(); addEventListener('resize', resize);
}
function setRings(n) { rings.forEach((r, i) => { r.userData.live = i < n ? 1 : 0; }); } // 바깥 고리부터 풀린다
function ringTint(hex) { rings.forEach(r => r.material.color.setHex(hex)); }
function ringHeat(v) { rings.forEach(r => r.material.color.setHex(0x4fb3e8).lerp(RED_C, Math.min(1, v))); }
function resize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); }
function animate() {
  requestAnimationFrame(animate); const dt = Math.min(.05, clock.getDelta()), t = clock.elapsedTime, k = Math.min(1, dt * 5);
  if (flagMesh) { flagMesh.rotation.y += dt * .8; flagMesh.position.y = 2.1 + Math.sin(t * 1.4) * .12; }
  alarm = Math.max(0, alarm - dt * 1.6); const a = Math.max(alarm, dangerOn ? .5 + Math.sin(t * 6) * .2 : 0);
  monitors.forEach(m => { const f = .25 + (Math.sin(t * 2 + m.b) * .5 + .5) * .35; m.scr.material.opacity = f + a * .3; m.scr.material.color.setHex(m.c).lerp(RED_C, a); m.gl.color.copy(m.scr.material.color); m.gl.intensity = .3 + f + a * .6; });
  rings.forEach(r => { const u = r.userData; r.rotation.z += dt * u.sp; r.rotation.y += dt * u.sp * .6; r.position.y = flagMesh.position.y;
    r.scale.setScalar(r.scale.x + ((u.live ? 1 : 2.4) - r.scale.x) * k); r.material.opacity += ((u.live ? .8 : 0) - r.material.opacity) * k; r.visible = r.material.opacity > .02; });
  camDrift += dt; camera.position.x = Math.sin(camDrift * .12) * 1.4; camera.position.y = 7.5;
  if (shake > 0) { shake = Math.max(0, shake - dt * 2.5); camera.position.x += (Math.random() - .5) * shake * .5; camera.position.y += (Math.random() - .5) * shake * .35; }
  camera.lookAt(0, 2.2, -2); renderer.render(scene, camera);
}
function setDanger(on) { dangerOn = on; byId('vignette').classList.toggle('danger', on); if (flagMesh) flagMesh.material.emissive.setHex(on ? 0xe8553f : 0xf2b33d); }

/* ───────── 배경음악(무겁고 어두운 조사실) ───────── */
const AU = { ctx: null, on: true, master: null, timer: null, step: 0 };
function audioInit() { if (AU.ctx) return; try { const C = window.AudioContext || window.webkitAudioContext; AU.ctx = new C(); AU.master = AU.ctx.createGain(); AU.master.gain.value = .5; AU.master.connect(AU.ctx.destination);
  // 저음 드론
  const filt = AU.ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 220; const dg = AU.ctx.createGain(); dg.gain.value = AU.on ? .12 : 0; filt.connect(dg); dg.connect(AU.master); AU.drone = dg;
  [36.7, 37.1, 55].forEach(f => { const o = AU.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(filt); o.start(); }); } catch (e) { AU.ctx = null; } }
function tone(f, dur, type, vol, slide, delay) { if (!AU.ctx || !AU.on) return; const t = AU.ctx.currentTime + (delay || 0), o = AU.ctx.createOscillator(), g = AU.ctx.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol || .15, t + .02); g.gain.exponentialRampToValueAtTime(.0005, t + dur); o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + dur + .05); }
// 느리고 어두운 단조 진행(조사실): 낮은 현+가끔 울리는 종소리 같은 고음
const DARK = [[55, 65.4, 82.4], [49, 61.7, 73.4], [43.6, 55, 65.4], [49, 58.3, 73.4]];
function bgmTick() { if (!AU.ctx) return; const ch = DARK[Math.floor(AU.step / 2) % DARK.length], beat = AU.step % 2;
  if (beat === 0) { tone(ch[0], 4, 'sine', .14); tone(ch[1], 3.6, 'triangle', .05); }
  tone(ch[1 + beat] * 2, 1.6, 'sine', .035, null, .3);
  if (AU.step % 8 === 5) tone(ch[2] * 4, 2.2, 'sine', .03); // 멀리서 울리는 소리
  AU.step++; }
function startBGM() { if (!AU.ctx || AU.timer) return; bgmTick(); AU.timer = setInterval(bgmTick, 1700); }
function toggleSound() { AU.on = !AU.on; if (AU.drone) AU.drone.gain.value = AU.on ? .12 : 0; if (AU.master) AU.master.gain.value = AU.on ? .5 : 0; byId('sound').textContent = AU.on ? '🔊' : '🔇'; }

// 효과음 — 전부 짧은 합성음
const SFX = {
  key: () => tone(1250, .025, 'square', .012),
  enter: () => tone(520, .05, 'triangle', .05),
  blip: () => tone(880, .05, 'sine', .045),
  go: () => { tone(196, .5, 'sawtooth', .06, 98); tone(392, .3, 'triangle', .06, null, .12); },
  err: () => tone(170, .18, 'sawtooth', .07, 110),
  bad: () => tone(140, .34, 'sawtooth', .1, 70),
  ok: () => { tone(523, .12, 'triangle', .09); tone(784, .22, 'triangle', .09, null, .09); },
  alarm: () => { tone(740, .11, 'square', .045); tone(555, .15, 'square', .045, null, .12); },
  brk: () => { tone(1400, .28, 'triangle', .07, 320); tone(90, .3, 'sine', .13, 50); },
  beat: () => { tone(62, .12, 'sine', .22, 42); tone(62, .12, 'sine', .15, 42, .17); },
  win: () => [392, 523, 659, 784].forEach((f, i) => tone(f, .36, 'triangle', .09, null, i * .11)),
  lose: () => [220, 185, 147, 110].forEach((f, i) => tone(f, .5, 'sawtooth', .07, null, i * .16)),
};

/* ───────── 전체화면 유지 ───────── */
function wantFS() { try { if (localStorage.getItem('ss_fs') === '1' && !document.fullscreenElement) { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el).catch(() => {}); } } catch (e) {} }
function toggleFS() { try { if (document.fullscreenElement) { document.exitFullscreen(); localStorage.setItem('ss_fs', '0'); } else { document.documentElement.requestFullscreen().catch(() => {}); localStorage.setItem('ss_fs', '1'); } } catch (e) {} }

/* ───────── 공통 UI ───────── */
let toastT; function toast(msg, bad) { const e = byId('toast'); e.textContent = msg; e.className = 'toast' + (bad ? ' bad' : ''); e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, Math.min(6000, 2200 + msg.length * 45)); }
function renderHud() { byId('hud').innerHTML = `<span>⚡ 통찰 ${G.tokens}</span><span>🎖️ 훈장 ${G.medals}</span><span>📖 ${Object.keys(G.codex).length}/${Object.keys(CODEX).length}</span>`; }
function confetti() { const b = byId('confetti'); b.hidden = false; b.innerHTML = ''; const c = ['#f2b33d', '#6fd49a', '#4fb3e8', '#e8553f', '#f1ede4']; for (let i = 0; i < 44; i++) { const p = document.createElement('i'); p.style.left = Math.random() * 100 + 'vw'; p.style.background = c[i % 5]; p.style.animationDuration = (1.6 + Math.random() * 1.6) + 's'; p.style.animationDelay = (Math.random() * .5) + 's'; b.appendChild(p); } setTimeout(() => { b.hidden = true; b.innerHTML = ''; }, 3600); }
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { byId(b.dataset.close).hidden = true; syncDock(); }));

/* ───────── 로비 ───────── */
function renderLobby() {
  const card = m => { const open = unlocked(m), done = G.cleared[m.id]; return `<button class="mcard" data-m="${m.id}" ${open ? '' : 'disabled'}><b>${esc(m.title)} <span class="lv">LV.${m.lvl} ${m.lvlName}${done ? ' ✓' : ''}</span></b><small>${open ? esc(m.brief.slice(0, 64)) + '…' : '🔒 앞 단계를 먼저 해결하세요'}</small></button>`; };
  const streak = G.daily && G.daily.streak, t = today();
  const rnd = (side, open, k, title, tag, d) => `<button class="mcard rnd" data-${side} data-k="${k}" ${open ? '' : 'disabled'}><b>${title} <span class="lv">${tag}</span></b><small>${open ? d : '🔒 ' + (side === 'rside' ? '「열린 메모」' : '「관제탑 첫 근무」') + '를 먼저 해결하면 열려요'}</small></button>`;
  const rOpen = !!G.cleared.r1, rDay = !!G.ach['d_red_D' + t];
  byId('redCards').innerHTML = RED.map(card).join('')
    + rnd('rside', rOpen, 'daily', '📅 오늘의 사건', rDay ? '오늘 침투 ✓' + (streak ? ` · 🔥${streak}일` : '') : '매일 새 서버', '오늘 하루 모두에게 똑같이 열리는 서버에 침투해요. 첫 해결에 통찰 토큰 +1.')
    + rnd('rside', rOpen, 'new', '🎲 무한 작전', `해결 ${G.ops || 0}건`, '쇼핑몰·병원·게임사·연구실… 매번 다른 회사 서버가 만들어져요.');
  const bOpen = !!G.cleared.b1, bDay = !!G.ach['d_blue_D' + t];
  byId('blueCards').innerHTML = BLUE.map(card).join('')
    + rnd('bside', bOpen, 'daily', '📅 오늘의 사건', bDay ? '오늘 방어 ✓' + (streak ? ` · 🔥${streak}일` : '') : '매일 새 서버', '창과 똑같은 오늘의 서버를 관제탑에서 막아요. 첫 방어에 통찰 토큰 +1.')
    + rnd('bside', bOpen, 'new', '🎲 무한 작전', `방어 ${G.ops || 0}건`, '같은 생성기로 만든 서버의 관제 신호를 읽고 실시간으로 막아요.');
  document.querySelectorAll('.mcard[data-m]').forEach(b => b.addEventListener('click', () => { if (!b.disabled) startMission(b.dataset.m); }));
  document.querySelectorAll('.mcard[data-rside]').forEach(b => b.addEventListener('click', () => { if (!b.disabled) startRandom(b.dataset.k); }));
  document.querySelectorAll('.mcard[data-bside]').forEach(b => b.addEventListener('click', () => { if (!b.disabled) startBlueRandom(b.dataset.k); }));
  renderHud();
}
function openLobby() { stopMission(); byId('lobby').hidden = false; renderLobby(); }

/* ───────── 난이도 ───────── */
const DIFFS = {
  easy:   { key: 'easy',   label: '🙂 쉬움',   hint: '추적도 없음 · 실패해도 감점 없음 · 화면이 다음 할 일을 계속 알려줘요', traceK: 0,   noiseK: 0,  riseK: .45, guide: true },
  normal: { key: 'normal', label: '😐 보통',   hint: '추적도가 천천히 차올라요 · 실패는 조금씩 흔적이 돼요',             traceK: .5,  noiseK: .6, riseK: .7 },
  hard:   { key: 'hard',   label: '😈 어려움', hint: '추적도가 빠르게 · 실패가 크게 쌓여요 · 힌트를 쓰면 보너스 감점',   traceK: 1,   noiseK: 1,  riseK: 1, penalty: true },
};
function renderDiffSel() {
  byId('dOpts').innerHTML = Object.values(DIFFS).map(d => `<button type="button" data-d="${d.key}" class="${G.diff === d.key ? 'on' : ''}">${d.label}</button>`).join('');
  byId('dHint').textContent = DIFFS[G.diff].hint;
  byId('dOpts').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { G.diff = b.dataset.d; persist(); renderDiffSel(); SFX.blip(); }));
}

/* ───────── 미션 공통 ───────── */
let M = null, mTimer = null, pending = null;
const HOW = {
  red: ['📁 파일 창에서 폴더를 눌러 둘러보세요', '💻 터미널에 명령을 입력해요 — help 로 목록, Tab 으로 자동완성, ↑ 로 지난 명령', '⏱ 난이도에 따라 추적도가 차올라요 — 쉬움은 추적 없이 연습, 보통·어려움은 시간과 실패가 쌓여요', '💡 막히면 힌트 — 지금 막힌 목표에 맞춰 단계별로 열려요'],
  blue: ['🚨 들어오는 신호 중 수상한 것만 눌러 표시하세요 — 정상 신호를 누르면 오탐!', '🛡️ 맞는 대응 버튼을 꾹 눌러 실행해요', '⏱ 침투도가 100%가 되기 전에 막으세요 (난이도가 낮을수록 시간이 넉넉해요)', '💡 막히면 힌트 — 지금 단계에 맞춰 단계별로 열려요'],
};
function stopTimer() { if (mTimer) { clearInterval(mTimer); mTimer = null; } }
function stopMission() { stopTimer(); M = null; ['mhud', 'dock', 'winFiles', 'winTerm', 'winSoc'].forEach(id => byId(id).hidden = true); byId('hintBox').hidden = true; setDanger(false); setRings(3); ringTint(0x4fb3e8); }
function startMission(id) { // 브리핑을 먼저 보여주고, '작전 개시'를 눌러야 시계가 돈다
  const m = ALL_MISSIONS[id]; if (!m) return; stopMission(); pending = m; byId('lobby').hidden = true; byId('result').hidden = true;
  const red = m.side === 'red';
  byId('bTag').textContent = (red ? '🗡️ 창 · 침투 작전' : '🛡️ 방패 · 관제 작전') + (m.random ? ` · ${m.lvlName}` : ` · LV.${m.lvl} ${m.lvlName}`); byId('bTag').className = 'btag ' + (red ? 'r' : 'b');
  byId('bTitle').textContent = m.title; byId('bText').textContent = m.brief;
  byId('bHow').innerHTML = HOW[m.side].map(h => `<li>${esc(h)}</li>`).join('');
  renderDiffSel();
  byId('brief').hidden = false;
}
function beginMission() {
  const m = pending; if (!m) return; pending = null; byId('brief').hidden = true;
  M = { def: m, hintI: 0, usedHint: false, hintGoal: -1, hintStage: 0, diff: DIFFS[G.diff] || DIFFS.normal, t0: Date.now(), errs: 0 };
  byId('mtitle').textContent = (m.side === 'red' ? '🗡️ ' : '🛡️ ') + m.title + (m.random ? '' : ` · LV.${m.lvl}`);
  byId('mhud').hidden = false; byId('dock').hidden = false; resetWins(); SFX.go();
  if (m.side === 'red') startRed(m); else startBlue(m);
}
byId('bGo').addEventListener('click', beginMission);
byId('bBack').addEventListener('click', () => { byId('brief').hidden = true; openLobby(); });
function curKey() { return M.def.side === 'red' ? (M.goal || 0) : (M.stageI || 0); }
function keyLabel(key) { return M.def.side === 'red' ? `목표 ${key + 1}` : (M.def.stages[key] ? M.def.stages[key].name : '단계'); }
byId('hintBtn').addEventListener('click', () => {
  if (!M || M.won || M.lost) return;
  const key = curKey(), arr = (M.def.hints && M.def.hints[key]) || [];
  if (!arr.length) { toast('지금은 힌트가 없어요.'); return; }
  if (M.hintGoal !== key) { M.hintGoal = key; M.hintStage = 0; }
  const stage = Math.min(M.hintStage, arr.length - 1), h = arr[stage];
  M.usedHint = true; M.hintI++; M.hintStage = Math.min(M.hintStage + 1, arr.length);
  const cmd = h.cmd ? `<button type="button" class="hintcmd" data-c="${esc(h.cmd)}">⌨ ${esc(h.cmd)} — 입력칸에 넣기</button>` : '';
  const more = M.hintStage < arr.length ? ' · 더 필요하면 힌트를 한 번 더' : '';
  byId('hintBox').innerHTML = `<b>💡 힌트 · ${esc(keyLabel(key))} · ${stage + 1}/${arr.length}${more}</b>${esc(h.d)}${cmd}`;
  byId('hintBox').hidden = false; SFX.blip();
});
byId('hintBox').addEventListener('click', e => { const b = e.target.closest('.hintcmd'); if (b) { typeCmd(b.dataset.c); return; } byId('hintBox').hidden = true; });
function updateGuide() { // 쉬움 모드: 지금 할 일을 HUD에 항상 띄움
  const el = byId('mguide'); if (!M || !M.diff || !M.diff.guide || M.won || M.lost) { el.hidden = true; return; }
  const arr = (M.def.hints && M.def.hints[curKey()]) || []; if (!arr.length) { el.hidden = true; return; }
  el.innerHTML = `<b>🧭 다음 할 일</b> ${esc(arr[0].d)}`; el.hidden = false;
}
byId('quitBtn').addEventListener('click', openLobby);
function setMeter(v) { byId('meterFill').style.width = v + '%'; byId('meterNum').textContent = Math.round(v) + '%'; }
function renderGoals(names, cur) { byId('goals').innerHTML = names.map((g, i) => `<li class="${i < cur ? 'done' : i === cur ? 'cur' : ''}">${i < cur ? '✓' : i === cur ? '▶' : '□'} ${esc(g)}</li>`).join(''); }
function pressure(v) { // 게이지가 높아지면 붉은 비네트 + 심장 박동
  setDanger(v > 60); if (v <= 60) return;
  M.beatT = (M.beatT || 0) + .1; if (M.beatT >= (v > 82 ? .55 : .95)) { M.beatT = 0; SFX.beat(); }
}
function fmtTime(ms) { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

/* ───────── 창(攻) : 파일 탐색기 + 터미널 ───────── */
const RED_GOALS = ['자격증명 찾기', '권한 올리기(su/sudo)', '/root/flag.txt 열기'];
const CMDS = ['help', 'ls', 'cd', 'pwd', 'cat', 'grep', 'find', 'whoami', 'id', 'history', 'clear', 'touch', 'mkdir', 'rm', 'echo', 'su', 'sudo', 'exit'];
const CHIPS = ['ls -la', 'pwd', 'whoami', 'sudo -l', 'cat ', 'cd ', 'su ', 'help'];
function startRed(m) {
  M.fs = { t: 'd', own: 'root', children: baseFS(m.fsExtra()) };
  M.decoys = new Set((m.sol && m.sol.decoyPws) || []); // 자리별 미끼 비번(도전장) + 글로벌 허니팟(무한/오늘, 쉬움 제외)
  if (m.random && !m.challenge && !M.diff.guide && m.sol && m.sol.dpw) M.decoys.add(m.sol.dpw);
  M.user = m.start.user; M.pwd = m.start.pwd; M.hist = []; M.hi = 0; M.ustack = []; M.won = false; M.lost = false;
  M.trace = 0; M.goal = 0; M.cmds = 0; M.rate = ([.28, .37][m.lvl - 1] || .37) * M.diff.traceK; // 추적도 %/초 (난이도 반영)
  byId('openFiles').hidden = false; byId('openSoc').hidden = true; byId('openTerm').hidden = false;
  byId('meterLbl').textContent = M.diff.traceK ? '추적도' : '연습'; setMeter(0); renderGoals(RED_GOALS, 0); setRings(3); ringTint(0xf2b33d); updateGuide();
  byId('tout').innerHTML = line('ubuntu-arena 훈련 셸. help 로 명령을 확인하세요. 목표: root가 되어 /root/flag.txt 를 cat.', 'g');
  byId('chips').innerHTML = CHIPS.map(c => `<button type="button" data-c="${c}">${c.trim()}${c.endsWith(' ') ? ' …' : ''}</button>`).join('');
  byId('tin').type = 'text'; byId('tin').value = ''; setPrompt(); renderFiles(M.pwd);
  if (innerWidth > 760) openWin('winFiles'); openWin('winTerm');
  mTimer = setInterval(redTick, 100);
  toast('📁 파일과 💻 터미널로 root까지의 길을 찾으세요');
}
function redTick() { if (!M || M.won || M.lost) return; M.trace = Math.min(100, M.trace + M.rate * .1); setMeter(M.trace); pressure(M.trace); if (M.trace >= 100) loseRed(); }
function noise(n) { M.trace = Math.min(100, M.trace + n * M.diff.noiseK); M.errs++; shake = .6; alarm = 1; SFX.err(); } // 거부당한 시도 = 흔적 (난이도 반영)
function redGoal(i) { // 목표 하나 달성 → 보석을 감싼 잠금 고리가 하나 풀린다
  if (M.goal > i) return; M.goal = i + 1; renderGoals(RED_GOALS, M.goal); setRings(3 - M.goal); M.trace = Math.max(0, M.trace - 8); SFX.brk();
  if (i < 2) toast('🔓 ' + RED_GOALS[i] + ' — 잠금 하나 해제!'); updateGuide(); byId('hintBox').hidden = true;
}
function resolve(path) { // 절대경로 노드 반환
  const parts = (path === '/' ? [] : path.replace(/^\//, '').split('/')); let n = M.fs;
  for (const p of parts) { if (!p || p === '.') continue; if (!n.children || !n.children[p]) return null; n = n.children[p]; } return n;
}
function homeOf(u) { return u === 'root' ? '/root' : '/home/' + u; }
function abspath(arg) { // ~ . .. 를 풀어 절대경로로
  if (!arg) return M.pwd; let p = (arg === '~' || arg.startsWith('~/')) ? homeOf(M.user) + arg.slice(1) : arg;
  if (!p.startsWith('/')) p = M.pwd + '/' + p; const o = [];
  p.split('/').forEach(s => { if (!s || s === '.') return; if (s === '..') o.pop(); else o.push(s); }); return '/' + o.join('/');
}
function parentOf(p) { const i = p.lastIndexOf('/'); return [p.slice(0, i) || '/', p.slice(i + 1)]; }
function canRead(node) { if (M.user === 'root') return true; if (node.read === 'all' || !node.read) return true; return node.read.includes(M.user); }
function canWrite(dp, dn) { return M.user === 'root' || dn.own === M.user || dp === '/tmp'; }
function onRead(path, node) { // 파일을 실제로 읽었을 때: 목표 진행 판정
  if (!M || M.won || M.lost || !canRead(node)) return;
  if (path === '/root/flag.txt') { M.won = true; winRed(); return; }
  if (M.goal === 0 && Object.values(M.def.users).some(u => u.pw && node.content.includes(u.pw))) redGoal(0);
}
// 파일 탐색기
function renderFiles(path) {
  let node = resolve(path); if (!node || node.t !== 'd') { path = '/'; node = M.fs; } M.view = path;
  const parts = path.split('/').filter(Boolean); let acc = '';
  byId('crumbs').innerHTML = `<button data-p="/">/</button>` + parts.map(p => { acc += '/' + p; return `<button data-p="${esc(acc)}">${esc(p)}</button>`; }).join('<span style="color:#555">/</span>');
  byId('crumbs').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { SFX.blip(); byId('fview').hidden = true; renderFiles(b.dataset.p); }));
  const kids = Object.entries(node.children || {});
  byId('fgrid').innerHTML = kids.map(([nm, c]) => {
    const dir = c.t === 'd', readable = dir ? true : canRead(c), hid = nm.startsWith('.');
    const ic = dir ? '📁' : readable ? '📄' : '🔒';
    return `<button class="fitem${readable ? '' : ' lock'}${hid ? ' hid' : ''}" data-n="${esc(nm)}" data-d="${dir}"><span class="i">${ic}</span>${esc(nm)}</button>`;
  }).join('') || '<div style="color:#667;font-size:12px;padding:8px">빈 디렉터리</div>';
  byId('fgrid').querySelectorAll('.fitem').forEach(b => b.addEventListener('click', () => {
    const nm = b.dataset.n, full = (path === '/' ? '' : path) + '/' + nm;
    if (b.dataset.d === 'true') { SFX.blip(); byId('fview').hidden = true; renderFiles(full); return; }
    const c = resolve(full); byId('fview').hidden = false; tip(path, 'cat ' + full);
    if (!canRead(c)) { SFX.err(); byId('fview').innerHTML = `<b>🔒 ${esc(nm)}</b> — 권한이 없어 열 수 없어요. (지금 사용자: ${esc(M.user)})\n터미널에서 권한을 올리면 열 수 있어요.`; }
    else { SFX.blip(); byId('fview').innerHTML = `<b>${esc(full)}</b>\n\n${esc(c.content)}`; onRead(full, c); }
  }));
  tip(path, 'cd ' + path);
}
function tip(path, cmd) { // 탐색기에서 한 일을 터미널 명령으로 이어준다(누르면 입력칸에 적힘)
  byId('cmdtip').innerHTML = `위치 <code>${esc(path)}</code> · 사용자 <code>${esc(M.user)}</code> · 같은 일을 터미널로 → <button type="button" class="cmdlink" data-c="${esc(cmd)}">${esc(cmd)}</button>`;
}
byId('cmdtip').addEventListener('click', e => { const b = e.target.closest('.cmdlink'); if (b) typeCmd(b.dataset.c); });
function refreshFiles() { if (!byId('winFiles').hidden) { byId('fview').hidden = true; renderFiles(M.view || M.pwd); } }
// 터미널
function line(s, cls) { return `<span class="${cls || ''}">${s}</span>\n`; }
function setPrompt() { const tag = M.user === 'root' ? '#' : '$'; byId('tprompt').textContent = `${M.user}@ubuntu-arena:${M.pwd}${tag}`; }
function tprint(s, cls) { const o = byId('tout'); o.innerHTML += (cls ? line(esc(s), cls) : esc(s) + '\n'); o.scrollTop = o.scrollHeight; }
function typeCmd(s) { if (!M || M.def.side !== 'red' || M.pwMode) return; openWin('winTerm'); const t = byId('tin'); t.value = s; t.focus(); SFX.blip(); }
function runCmd(raw) {
  const cmd = raw.trim(); if (!cmd) return; M.hist.push(cmd); M.hi = M.hist.length; M.cmds++;
  byId('tout').innerHTML += `<span class="p">${esc(byId('tprompt').textContent)}</span> ${esc(cmd)}\n`;
  exec(cmd); const o = byId('tout'); o.scrollTop = o.scrollHeight;
}
function makeNode(c, arg, dir) { // touch / mkdir
  if (!arg) return tprint(`${c}: 이름을 적어주세요 (예: ${c} ${dir ? 'work' : 'memo.txt'})`, 'e');
  const p = abspath(arg), [dp, nm] = parentOf(p), dn = resolve(dp), cur = resolve(p);
  if (!nm || !dn || dn.t !== 'd') return tprint(`${c}: ${arg}: 그런 디렉터리가 없습니다`, 'e');
  if (cur) return dir ? tprint(`mkdir: ${arg}: 이미 있습니다`, 'e') : undefined; // touch는 있으면 조용히 통과
  if (!canWrite(dp, dn)) { tprint(`${c}: ${arg}: 허가 거부 (permission denied) — 지금은 ${M.user}`, 'e'); return noise(4); }
  dn.children[nm] = dir ? { t: 'd', own: M.user, mine: 1, children: {} } : { t: 'f', own: M.user, read: 'all', mine: 1, content: '' };
  refreshFiles();
}
function writeFile(arg, txt, append) { // echo 글 > 파일
  if (!arg) return tprint('echo: 저장할 파일 이름을 적어주세요', 'e');
  const p = abspath(arg), [dp, nm] = parentOf(p), dn = resolve(dp), cur = resolve(p);
  if (!nm || !dn || dn.t !== 'd') return tprint(`echo: ${arg}: 그런 디렉터리가 없습니다`, 'e');
  if (cur && cur.t === 'd') return tprint(`echo: ${arg}: 디렉터리입니다`, 'e');
  if (cur && !cur.mine) return tprint(`echo: ${arg}: 훈련 보호 — 원래 있던 파일은 바꿀 수 없어요`, 'w');
  if (!cur && !canWrite(dp, dn)) { tprint(`echo: ${arg}: 허가 거부 (permission denied) — 지금은 ${M.user}`, 'e'); return noise(4); }
  if (cur) cur.content = append && cur.content ? cur.content + '\n' + txt : txt;
  else dn.children[nm] = { t: 'f', own: M.user, read: 'all', mine: 1, content: txt };
  refreshFiles();
}
function exec(cmd) {
  const [c0, ...rest] = cmd.split(/\s+/); const arg = rest.join(' '), c = c0.replace(/^\/(usr\/)?bin\//, '');
  const out = (s, cls) => tprint(s, cls);
  if (c === 'help') out('둘러보기: ls [-la] · cd <dir> · pwd · cat <file> · grep <글자> <file> · find <dir> -name <x>\n내 정보 : whoami · id · history · clear\n만들기  : touch <file> · mkdir <dir> · echo 글 > <file> · rm [-r] <내가 만든 것>\n권한    : su <user> · sudo -l · sudo <명령> · exit\n편의    : Tab 자동완성 · ↑↓ 지난 명령 · Ctrl+L 지우기\n목표: root가 되어 /root/flag.txt 를 읽기(=보석을 열기).', 'g');
  else if (c === 'clear') byId('tout').innerHTML = '';
  else if (c === 'pwd') out(M.pwd);
  else if (c === 'whoami') out(M.user);
  else if (c === 'id') out(`uid=${M.user === 'root' ? 0 : 1000}(${M.user}) gid=${M.user === 'root' ? 0 : 1000}(${M.user})`);
  else if (c === 'history') out(M.hist.map((h, i) => `  ${i + 1}  ${h}`).join('\n'));
  else if (c === 'ls') { const p = abspath(rest.find(x => !x.startsWith('-')) || '.'); const n = resolve(p); if (!n) out(`ls: ${p}: 그런 파일이나 디렉터리가 없습니다`, 'e'); else if (n.t === 'f') out(p.split('/').pop()); else { const fl = rest.filter(x => x.startsWith('-')).join(''); const la = fl.includes('a'); const names = Object.keys(n.children || {}).filter(nm => la || !nm.startsWith('.')); out(fl.includes('l') ? names.map(nm => { const ch = n.children[nm]; return `${ch.t === 'd' ? 'drwxr-xr-x' : '-rw-r--r--'} ${ch.own || 'root'}\t${nm}`; }).join('\n') : (names.join('  ') || '')); } }
  else if (c === 'cd') { const p = abspath(arg || '~'); const n = resolve(p); if (!n) out(`cd: ${arg}: 그런 디렉터리가 없습니다`, 'e'); else if (n.t !== 'd') out(`cd: ${arg}: 디렉터리가 아닙니다`, 'e'); else { M.pwd = p; setPrompt(); if (!byId('winFiles').hidden) { byId('fview').hidden = true; renderFiles(M.pwd); } } }
  else if (c === 'cat') { if (!arg) return out('cat: 읽을 파일을 적어주세요 (예: cat notes.txt)', 'e'); const p = abspath(arg); const n = resolve(p); if (!n) out(`cat: ${arg}: 그런 파일이 없습니다`, 'e'); else if (n.t !== 'f') out(`cat: ${arg}: 디렉터리입니다 — ls 로 안을 보세요`, 'e'); else if (!canRead(n)) { out(`cat: ${arg}: 허가 거부 (permission denied) — 지금은 ${M.user}`, 'e'); noise(4); } else { out(n.content); onRead(p, n); } }
  else if (c === 'grep') { const pat = rest[0], fa = rest.slice(1).join(' '); if (!pat || !fa) return out('grep: 사용법 — grep <찾을 글자> <file>', 'e'); const fp = abspath(fa); const n = resolve(fp); if (!n || n.t !== 'f') out(`grep: ${fa}: 그런 파일이 없습니다`, 'e'); else if (!canRead(n)) { out('grep: 허가 거부', 'e'); noise(4); } else { const hit = n.content.split('\n').filter(l => l.includes(pat)); out(hit.join('\n') || ''); onRead(fp, n); } }
  else if (c === 'find') { const base = abspath(rest[0] && !rest[0].startsWith('-') ? rest[0] : '.'); const nameI = rest.indexOf('-name'); const pat = nameI >= 0 ? (rest[nameI + 1] || '').replace(/[*"']/g, '') : null; const res = []; (function walk(n, p) { if (!n) return; if (n.t === 'f') { if (!pat || p.split('/').pop().includes(pat)) res.push(p); } else for (const k in (n.children || {})) walk(n.children[k], (p === '/' ? '' : p) + '/' + k); })(resolve(base), base); out(res.join('\n') || ''); }
  else if (c === 'touch') makeNode('touch', arg, false);
  else if (c === 'mkdir') makeNode('mkdir', rest.filter(x => !x.startsWith('-')).join(' '), true);
  else if (c === 'echo') { const tk = cmd.slice(4).replace(/(>>?)/g, ' $1 ').trim().split(/\s+/).filter(Boolean); const gi = tk.findIndex(x => x === '>' || x === '>>'); const txt = (gi < 0 ? tk : tk.slice(0, gi)).join(' ').replace(/^["']|["']$/g, ''); if (gi < 0) out(txt); else writeFile(tk[gi + 1], txt, tk[gi] === '>>'); }
  else if (c === 'rm') { const a = rest.filter(x => !x.startsWith('-')).join(' '), rec = rest.some(x => /^-.*r/i.test(x)); if (!a) return out('rm: 지울 것을 적어주세요', 'e'); const p = abspath(a), [dp, nm] = parentOf(p), dn = resolve(dp), n = resolve(p); if (!n || !dn) out(`rm: ${a}: 그런 파일이 없습니다`, 'e'); else if (!n.mine) out(`rm: ${a}: 훈련 보호 — 원래 있던 파일은 지울 수 없어요`, 'w'); else if (n.t === 'd' && !rec) out(`rm: ${a}: 디렉터리입니다 (rm -r 로 지워요)`, 'e'); else { delete dn.children[nm]; if (M.pwd === p || M.pwd.startsWith(p + '/')) { M.pwd = dp; setPrompt(); } refreshFiles(); } }
  else if (c === 'exit') { if (M.ustack.length) { M.user = M.ustack.pop(); setPrompt(); refreshFiles(); out(`${M.user} 계정으로 돌아왔어요.`, 'g'); } else out('exit: 훈련 셸은 닫히지 않아요. 나가려면 왼쪽의 임무 포기.', 'w'); }
  else if (c === 'su') { const u = arg.trim() || 'root'; const def = M.def.users[u];
    if (u === 'root') { out('su: root의 비밀번호를 몰라서 root로 바로는 못 들어가요.\n→ 아무 데나 흘린 "일반 계정"의 비번을 먼저 찾고, 그 계정으로 su 한 뒤, 그 계정의 sudo 권한으로 올라가세요. (막히면 💡힌트)', 'w'); return; }
    if (!def || !def.pw) { out(`su: 사용자 ${u} 는 비밀번호가 없거나 존재하지 않습니다`, 'e'); return; } askPw(`[su ${u}] 비밀번호: `, pw => {
      if (pw === def.pw && def.trap) { M.trapped = true; out('🍯 미끼(허니팟) 계정이에요! 이 계정은 방패가 감시 중 — 접속하자마자 경보가 울렸어요. 추적도가 크게 올랐어요.\n→ 진짜 단서는 "임시로 넘겨받은" 계정이에요. 파일의 주인·용도를 다시 보세요.', 'e'); noise(24); return; }
      if (pw === def.pw) { M.ustack.push(M.user); M.user = u; setPrompt(); refreshFiles(); out(`${u} 계정으로 전환했어요.`, 'g'); redGoal(0); redGoal(1); return; }
      if (M.decoys && M.decoys.has(pw)) { M.trapped = true; out('🍯 미끼에 걸렸어요! 방패가 심어 둔 가짜 비번이에요 — 쓰는 순간 경보가 울리고 추적도가 크게 올랐어요.\n→ 찾은 비번이 진짜인지(파일의 주인·위치·용도) 늘 의심하세요.', 'e'); noise(22); return; }
      out('su: 인증 실패', 'e'); noise(7); }); }
  else if (c === 'sudo') {
    if (rest[0] === '-l') { const def = M.def.users[M.user] || {}; const rules = def.sudo || []; out(rules.length ? `사용자 ${M.user} 는 ubuntu-arena 에서 다음을 실행할 수 있습니다:\n` + rules.map(r => '  (root) ' + (r === 'ALL' ? 'NOPASSWD: ALL' : 'NOPASSWD: ' + r)).join('\n') : `사용자 ${M.user} 는 sudo 권한이 없습니다.`, rules.length ? 'w' : ''); return; }
    const def = M.def.users[M.user] || {}; const rules = def.sudo || []; const sub = rest.join(' ');
    if (!sub) return out('sudo: 사용법 — sudo -l 또는 sudo <명령>', 'e');
    const allowed = rules.includes('ALL') || rules.some(r => sub === r || sub.startsWith(r + ' ') || (r.startsWith('/') && sub.includes(r.split('/').pop())) || sub === r.replace('/bin/', ''));
    if (!rules.length) { out(`${M.user} 는 sudoers 파일에 없습니다. 이 사건이 보고됩니다.`, 'e'); noise(6); return; }
    if (!allowed) { out(`허용되지 않은 명령입니다: ${sub}`, 'e'); noise(5); return; }
    const prevUser = M.user; M.user = 'root'; exec(sub); // 허용된 명령을 root 권한으로 그대로 실행
    if (M && M.user === 'root') { M.user = prevUser; setPrompt(); }
  }
  else out(`${c}: 명령을 찾을 수 없습니다. help 를 보세요.`, 'e');
}
function complete() { // Tab 자동완성: 첫 단어는 명령, 그 뒤는 경로
  const inp = byId('tin'), parts = inp.value.split(/\s+/), last = parts[parts.length - 1]; let opts;
  if (parts.length === 1) opts = CMDS.filter(c => c.startsWith(last));
  else { const i = last.lastIndexOf('/'), dpart = i >= 0 ? last.slice(0, i + 1) : '', pre = last.slice(i + 1); const dn = resolve(abspath(dpart || '.')); if (!dn || dn.t !== 'd') return;
    opts = Object.keys(dn.children).filter(n => n.startsWith(pre) && (pre.startsWith('.') || !n.startsWith('.'))).map(n => dpart + n + (dn.children[n].t === 'd' ? '/' : '')); }
  if (!opts.length) return SFX.err();
  let fill = opts[0];
  if (opts.length > 1) { let k = 0; while (opts[0][k] && opts.every(o => o[k] === opts[0][k])) k++; fill = opts[0].slice(0, k); tprint(opts.map(o => o.replace(/\/$/, '').split('/').pop() + (o.endsWith('/') ? '/' : '')).join('  '), 'g'); }
  else if (parts.length === 1) fill += ' ';
  parts[parts.length - 1] = fill; inp.value = parts.join(' '); SFX.blip();
}
let pwCb = null;
function askPw(label, cb) { M.pwMode = true; pwCb = cb; byId('tprompt').textContent = label; byId('tin').type = 'password'; byId('tin').value = ''; byId('tin').focus(); }
byId('tform').addEventListener('submit', e => {
  e.preventDefault(); const v = byId('tin').value; byId('tin').value = '';
  if (M && M.pwMode) { M.pwMode = false; byId('tin').type = 'text'; byId('tout').innerHTML += line('••••••', ''); const cb = pwCb; pwCb = null; setPrompt(); if (cb) cb(v); return; }
  if (M && M.def.side === 'red' && !M.won && !M.lost) { SFX.enter(); runCmd(v); }
});
byId('tin').addEventListener('keydown', e => {
  if (!M || M.def.side !== 'red' || M.pwMode) return; const t = byId('tin');
  if (e.key === 'Tab') { e.preventDefault(); complete(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); if (M.hi > 0) t.value = M.hist[--M.hi]; }
  else if (e.key === 'ArrowDown') { e.preventDefault(); M.hi = Math.min(M.hist.length, M.hi + 1); t.value = M.hist[M.hi] || ''; }
  else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); byId('tout').innerHTML = ''; }
});
byId('tin').addEventListener('input', () => SFX.key());
byId('chips').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !M || M.def.side !== 'red' || M.pwMode) return; const c = b.dataset.c; if (c.endsWith(' ')) typeCmd(c); else if (!M.won && !M.lost) { SFX.enter(); runCmd(c); byId('tin').focus(); } });
byId('tout').addEventListener('click', () => { if (!String(getSelection())) byId('tin').focus(); });
function redStats() { return `⏱ ${fmtTime(Date.now() - M.t0)} · ⌨️ 명령 ${M.cmds}개 · 📢 소음 ${M.errs}회 · 💡 힌트 ${M.hintI}회`; }
function winRed() {
  stopTimer(); setDanger(false); redGoal(0); redGoal(1); M.goal = 3; renderGoals(RED_GOALS, 3); setRings(0);
  tprint('🏴 flag 획득! 보석을 손에 넣었어요.', 'g');
  const drops = [], rnd = M.def.random;
  if (rnd) randomDrops(drops);
  else {
    if (!G.cleared[M.def.id]) { if (unlock(G.items, M.def.drop)) drops.push(dropOf(M.def.drop)); if (!M.usedHint && !M.diff.guide && unlock(G.items, 'lens')) drops.push(dropOf('lens')); if (unlock(G.codex, M.def.codex)) drops.push(codexDrop(M.def.codex)); G.medals++; drops.push({ di: '🎖️', b: '침투 훈장', s: M.def.title }); }
    const tk = gainTokens('m_' + M.def.id, (M.usedHint || M.diff.guide) ? 1 : 2); if (tk) drops.push({ di: '⚡', b: '통찰 토큰 +' + tk, s: '본 게임 버프' });
    G.cleared[M.def.id] = 1; checkCrown(drops);
  }
  persist(); SFX.brk(); const me = M;
  setTimeout(() => { if (M === me) finishMission('🏴', 'flag 획득!', rnd ? (M.def.challenge ? M.def.route : '침투 경로: ' + M.def.route) : '창이 보석을 열었어요.', drops, M.def.teach, false, redStats()); }, 700); // 고리가 풀리는 걸 잠깐 보여준다
}
function loseRed() {
  M.lost = true; stopTimer(); setDanger(false); tprint('🚨 연결이 끊겼습니다 — 방패가 흔적을 따라왔어요.', 'e');
  finishMission('🚨', '발각!', '추적도가 가득 찼어요. 더 조용하고 빠르게 다시 도전!', [], M.def.hints[0], true, redStats(), '다음엔');
}

/* ───────── 방패(守) : 관제탑 실시간 대응 ───────── */
const HOLD_MS = 600;
function startBlue(m) {
  M.stageI = 0; M.meter = 0; M.won = false; M.lost = false; M.fp = 0; M.wrong = 0; M.rise = m.rise * M.diff.riseK;
  byId('openFiles').hidden = true; byId('openTerm').hidden = true; byId('openSoc').hidden = false;
  byId('meterLbl').textContent = '침투도'; setMeter(0); setRings(3); ringTint(0x4fb3e8);
  byId('slog').innerHTML = ''; openWin('winSoc'); enterStage(0);
  mTimer = setInterval(blueTick, 100);
  toast('🗼 수상한 신호를 눌러 표시하고, 맞는 대응을 꾹 눌러 실행하세요');
}
function enterStage(i) {
  const m = M.def, me = M; if (i >= m.stages.length) return; const st = m.stages[i];
  M.stageI = i; M.answered = false; M.arrived = false; M.flagged = 0; M.need = st.sig.filter(s => s.k === 'attack').length;
  renderGoals(m.stages.map(s => s.name), i); updateGuide(); byId('hintBox').hidden = true;
  const log = byId('slog'); log.querySelectorAll('.sline').forEach(el => el.classList.add('old'));
  if (i > 0) { const d = document.createElement('div'); d.className = 'sdiv'; d.textContent = '▼ 새 신호'; log.appendChild(d); }
  byId('sact').innerHTML = '📡 신호 수신 중…';
  const live = () => M === me && M.stageI === i && !M.won && !M.lost;
  st.sig.forEach((s, k) => setTimeout(() => { if (live()) pushSignal(s); }, 400 + k * 900));
  setTimeout(() => { if (live()) { M.arrived = true; showActions(st); } }, 400 + st.sig.length * 900);
}
function pushSignal(s) {
  const el = document.createElement('button'); el.type = 'button'; el.className = 'sline';
  el.innerHTML = `<span class="tag"></span><span class="src ${s.src}">[${s.src}]</span>${esc(s.t)}`;
  el.addEventListener('click', () => tagSignal(s, el));
  byId('slog').appendChild(el); byId('slog').scrollTop = byId('slog').scrollHeight; SFX.blip(); alarm = Math.max(alarm, .35);
}
function tagSignal(s, el) { // 신호 분류: 공격이면 표시, 정상이면 오탐
  if (!M || M.answered || M.won || M.lost || el.dataset.t || el.classList.contains('old')) return;
  if (s.k === 'attack') { el.dataset.t = 'a'; el.classList.add('mark'); el.querySelector('.tag').textContent = '🚨 수상'; M.flagged++; alarm = 1; SFX.alarm(); byId('openSoc').classList.add('alert'); setTimeout(() => byId('openSoc').classList.remove('alert'), 900); syncActs(); }
  else { el.dataset.t = 'n'; el.classList.add('ok'); el.querySelector('.tag').textContent = '정상 · 오탐'; M.fp++; M.meter = Math.min(100, M.meter + 5); shake = .4; SFX.err(); toast('⚠️ 오탐! 그건 정상 신호예요 (침투도 +5)', true); }
}
function showActions(st) {
  byId('sact').innerHTML = `<div class="q"><b>${esc(st.q)}</b><span class="lockmsg" id="lockMsg"></span></div><div class="acts">` + st.acts.map((a, i) => `<button type="button" data-i="${i}" disabled><i class="hold"></i><span>${esc(a.t)}</span></button>`).join('') + '</div><div class="why" id="why"></div>';
  byId('sact').querySelectorAll('.acts button').forEach(b => bindHold(b, st)); syncActs();
}
function syncActs() { // 수상한 신호를 다 표시해야 대응 버튼이 열린다
  const lm = byId('lockMsg'); if (!lm || !M) return; const ready = M.arrived && M.flagged >= M.need;
  lm.textContent = ready ? '🛡️ 대응을 꾹 눌러 실행' : `🚨 수상한 신호 ${M.need - M.flagged}개를 먼저 눌러 표시`; lm.classList.toggle('ready', ready);
  byId('sact').querySelectorAll('.acts button:not(.wrong)').forEach(b => b.disabled = !ready);
}
function bindHold(b, st) { // 꾹 누르면 게이지가 차고 실행 — 마구 누르기 방지 + 손맛
  let t = null; const cancel = () => { if (t) { clearTimeout(t); t = null; } b.classList.remove('holding'); };
  b.addEventListener('pointerdown', () => { if (b.disabled) return; b.classList.add('holding'); SFX.blip(); t = setTimeout(() => { t = null; b.classList.remove('holding'); chooseAct(st, +b.dataset.i); }, HOLD_MS); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, cancel));
  b.addEventListener('click', e => { if (e.detail === 0 && !b.disabled) chooseAct(st, +b.dataset.i); }); // 키보드(Enter/Space)는 바로 실행
  b.addEventListener('contextmenu', e => e.preventDefault());
}
function chooseAct(st, i) {
  if (!M || M.answered || M.won || M.lost) return; const a = st.acts[i], me = M;
  if (a.ok) { M.answered = true; M.meter = Math.max(0, M.meter - 18); SFX.ok(); toast('✅ ' + st.pass); byId('sact').innerHTML = `<div class="pass">✅ ${esc(st.pass)}</div>`;
    setTimeout(() => { if (M !== me || M.lost) return; if (M.stageI + 1 >= M.def.stages.length) winBlue(); else enterStage(M.stageI + 1); }, 1100); }
  else { M.wrong++; M.meter = Math.min(100, M.meter + 16); shake = .8; alarm = 1; SFX.bad();
    const b = byId('sact').querySelector(`.acts button[data-i="${i}"]`); if (b) { b.classList.add('wrong'); b.disabled = true; }
    const w = byId('why'); if (w) w.textContent = '❌ ' + (a.why || '잘못된 대응이에요.'); else toast('❌ ' + (a.why || '잘못된 대응이에요.'), true); }
}
function blueTick() {
  if (!M || M.won || M.lost) return; if (!M.answered) M.meter = Math.min(100, M.meter + M.rise * .1);
  setMeter(M.meter); pressure(M.meter); ringHeat(M.meter / 100);
  if (M.meter >= 100) loseBlue();
}
function blueStats() { return `⏱ ${fmtTime(Date.now() - M.t0)} · 🚨 오탐 ${M.fp}회 · ❌ 오판 ${M.wrong}회 · 💡 힌트 ${M.hintI}회`; }
function winBlue() {
  if (M.won) return; M.won = true; stopTimer(); setDanger(false); ringTint(0x6fd49a); renderGoals(M.def.stages.map(s => s.name), M.def.stages.length);
  const drops = [], rnd = M.def.random;
  if (rnd) randomDrops(drops);
  else {
    if (!G.cleared[M.def.id]) { if (unlock(G.items, M.def.drop)) drops.push(dropOf(M.def.drop)); if (!M.usedHint && !M.diff.guide && unlock(G.items, 'lens')) drops.push(dropOf('lens')); if (unlock(G.codex, M.def.codex)) drops.push(codexDrop(M.def.codex)); G.medals++; drops.push({ di: '🎖️', b: '수호 훈장', s: M.def.title }); }
    const tk = gainTokens('m_' + M.def.id, (M.usedHint || M.diff.guide) ? 1 : 2); if (tk) drops.push({ di: '⚡', b: '통찰 토큰 +' + tk, s: '본 게임 버프' });
    G.cleared[M.def.id] = 1; checkCrown(drops);
  }
  persist(); finishMission('🛡️', '침입 저지!', rnd ? '방어 성공! 막은 경로: ' + M.def.route : '단계마다 맞는 방어로 보석을 지켰어요.', drops, M.def.teach, false, blueStats());
}
function loseBlue() {
  M.lost = true; stopTimer(); setDanger(false); setRings(0);
  finishMission('🏴', '침투 성공…', '창이 보석을 열었어요. 어느 단계에서 늦었는지 복기하고 다시 도전!', [], M.def.teach, true, blueStats());
}

/* ───────── 보상 공통 ───────── */
function dropOf(id) { return { di: ITEMS[id].ic, b: ITEMS[id].nm + ' 획득', s: ITEMS[id].ds }; }
function codexDrop(id) { return { di: '📖', b: '배운 것: ' + CODEX[id].nm, s: CODEX[id].c }; }
function checkCrown(drops) { if (Object.keys(G.cleared).length >= (RED.length + BLUE.length) && unlock(G.items, 'crown')) drops.push(dropOf('crown')); }
function finishMission(seal, title, sub, drops, lesson, lost, stats, lessonLabel) {
  stopTimer(); byId('rSeal').textContent = seal; byId('rTitle').textContent = title; byId('rSub').textContent = sub; byId('rStats').textContent = stats || '';
  byId('rDrops').innerHTML = drops.map(d => `<div class="drop"><span class="di">${d.di}</span><span><b>${esc(d.b)}</b><span>${esc(d.s)}</span></span></div>`).join('');
  byId('rLesson').innerHTML = lesson ? `<b>${lessonLabel || '배운 것'}</b> · ${esc(lesson)}` : '';
  const def = M.def, chain = !lost && def.random && !def.daily && !def.challenge; // 무한 작전은 이기면 곧바로 다음 사건으로
  byId('rNext').textContent = lost ? '다시 도전' : chain ? '다음 사건 ▶' : '다음 작전 ▶';
  byId('rNext').onclick = () => { byId('result').hidden = true; if (lost) { stopMission(); pending = def; beginMission(); } else if (chain) { def.side === 'blue' ? startBlueRandom('new') : startRandom('new'); } else openLobby(); };
  byId('rLobby').onclick = () => { byId('result').hidden = true; openLobby(); };
  byId('rShare').hidden = !def.challenge; if (def.challenge) { const txt = challengeShare(lost, stats || ''); byId('rShare').onclick = () => copyText(txt, '결과를 복사했어요 — 도전장 주인에게 보내 보세요'); }
  byId('result').hidden = false; if (lost) SFX.lose(); else { SFX.win(); confetti(); } renderHud(); persist();
  ['winFiles', 'winTerm', 'winSoc', 'hintBox'].forEach(id => byId(id).hidden = true); syncDock();
}

/* ───────── 창(윈도) 열고 닫기 · 끌어 옮기기 · 독 상태 ───────── */
let zTop = 12;
function openWin(id) { byId(id).hidden = false; raise(byId(id)); syncDock(); if (id === 'winTerm') byId('tin').focus(); }
function raise(w) { if (++zTop > 27) { document.querySelectorAll('.win').forEach(x => x.style.zIndex = ''); zTop = 13; } w.style.zIndex = zTop; }
function resetWins() { document.querySelectorAll('.win').forEach(w => w.removeAttribute('style')); zTop = 12; }
document.querySelectorAll('.win').forEach(w => { // 제목 줄을 잡고 끌면 창이 움직인다(넓은 화면에서만)
  const h = w.querySelector('header'); let d = null;
  w.addEventListener('pointerdown', () => raise(w));
  h.addEventListener('pointerdown', e => { if (e.target.closest('.x') || innerWidth <= 760) return; const r = w.getBoundingClientRect(); d = { dx: e.clientX - r.left, dy: e.clientY - r.top }; h.setPointerCapture(e.pointerId); w.classList.add('drag'); });
  h.addEventListener('pointermove', e => { if (!d) return; const x = Math.max(-200, Math.min(innerWidth - 90, e.clientX - d.dx)), y = Math.max(48, Math.min(innerHeight - 44, e.clientY - d.dy)); Object.assign(w.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto', transform: 'none' }); });
  ['pointerup', 'pointercancel'].forEach(ev => h.addEventListener(ev, () => { d = null; w.classList.remove('drag'); }));
});
function syncDock() { byId('openFiles').classList.toggle('on', !byId('winFiles').hidden); byId('openTerm').classList.toggle('on', !byId('winTerm').hidden); byId('openSoc').classList.toggle('on', !byId('winSoc').hidden); }
byId('openFiles').addEventListener('click', () => { const w = byId('winFiles'); SFX.blip(); if (w.hidden) { openWin('winFiles'); renderFiles(M.pwd || '/'); } else { w.hidden = true; syncDock(); } });
byId('openTerm').addEventListener('click', () => { const w = byId('winTerm'); SFX.blip(); if (w.hidden) openWin('winTerm'); else { w.hidden = true; syncDock(); } });
byId('openSoc').addEventListener('click', () => { const w = byId('winSoc'); SFX.blip(); if (w.hidden) openWin('winSoc'); else { w.hidden = true; syncDock(); } });

/* ───────── 전리품 ───────── */
function renderTrophy() {
  byId('insightNote').textContent = G.tokens > 0 ? `통찰 토큰 ${G.tokens}개 — 본 게임 시작 화면에서 1회용 버프로 써요.` : '아직 통찰 토큰이 없어요.';
  byId('items').innerHTML = Object.entries(ITEMS).map(([id, it]) => `<div class="item${G.items[id] ? '' : ' locked'}"><div class="ic">${G.items[id] ? it.ic : '❔'}</div><div class="nm">${G.items[id] ? esc(it.nm) : '미획득'}</div><div class="ds">${esc(it.ds)}</div></div>`).join('');
  const got = Object.keys(G.codex); byId('codex').innerHTML = got.length ? got.map(id => `<li><b>${esc(CODEX[id].nm)}</b><br><span class="c">${esc(CODEX[id].c)}</span></li>`).join('') : '<li class="c">아직 없어요.</li>';
}
byId('trophyBtn').addEventListener('click', () => { renderTrophy(); byId('trophyModal').hidden = false; });
// 도전장
byId('forgeBtn').addEventListener('click', () => { if (!G.cleared.r1) return toast('🔒 「열린 메모」를 먼저 해결하면 요새를 꾸밀 수 있어요', true); openForge(false); });
byId('fReroll').addEventListener('click', () => { SFX.blip(); openForge(true); });
byId('forge').addEventListener('click', e => { const sb = e.target.closest('[data-st]'); if (sb) { forgeSetSpot(sb.dataset.spot, sb.dataset.st); return; } const fb = e.target.closest('[data-fix]'); if (fb) forgeSetFlaw(fb.dataset.flaw, fb.dataset.fix === '1'); });
byId('fCopy').addEventListener('click', () => copyText(fmtCode(byId('fCode').dataset.code), '코드를 복사했어요'));
byId('fLink').addEventListener('click', () => copyText(challengeLink(byId('fCode').dataset.code), '링크를 복사했어요 — 친구에게 보내 보세요'));
byId('fTry').addEventListener('click', () => { byId('forge').hidden = true; startChallenge(unpackChallenge(byId('fCode').dataset.code)); });
byId('fClose').addEventListener('click', () => { byId('forge').hidden = true; openLobby(); });
byId('recvBtn').addEventListener('click', () => { byId('lobby').hidden = true; byId('recv').hidden = false; byId('cMsg').textContent = ''; byId('cIn').value = ''; byId('cIn').focus(); });
byId('cForm').addEventListener('submit', e => { e.preventDefault(); const ch = unpackChallenge(byId('cIn').value); if (!ch) { byId('cMsg').textContent = '코드가 올바르지 않아요. 9자리를 다시 확인해 주세요.'; SFX.err(); return; } byId('recv').hidden = true; startChallenge(ch); });
byId('cClose').addEventListener('click', () => { byId('recv').hidden = true; openLobby(); });
byId('trophyX').addEventListener('click', () => byId('trophyModal').hidden = true);

/* ───────── 시작 ───────── */
byId('back').addEventListener('click', () => { location.href = '/'; });
byId('sound').addEventListener('click', toggleSound);
byId('fs').addEventListener('click', toggleFS);
let gestureDone = false;
function firstGesture() { if (gestureDone) return; gestureDone = true; audioInit(); if (AU.ctx && AU.ctx.state === 'suspended') AU.ctx.resume(); startBGM(); wantFS(); }
addEventListener('pointerdown', firstGesture); addEventListener('keydown', firstGesture);
function boot() {
  try { initScene(); animate(); } catch (e) { byId('loader').textContent = '3D 장면 오류: ' + e.message; return; }
  renderHud(); openLobby(); byId('loader').hidden = true;
  const cq = new URLSearchParams(location.search).get('c'); if (cq) { const ch = unpackChallenge(cq); if (ch) startChallenge(ch); else toast('도전장 코드가 올바르지 않아요', true); }
  window.__inc = { rand: (kind, seed, diff) => { if (diff && DIFFS[diff]) G.diff = diff; startRandom(kind, seed); beginMission(); }, randB: (kind, seed, diff) => { if (diff && DIFFS[diff]) G.diff = diff; startBlueRandom(kind, seed); beginMission(); }, gen: genCase, genB: genBlueCase, pack: packChallenge, unpack: unpackChallenge, challenge: (code, diff) => { if (diff && DIFFS[diff]) G.diff = diff; startChallenge(unpackChallenge(code)); beginMission(); }, start: (id, diff) => { if (diff && DIFFS[diff]) G.diff = diff; startMission(id); beginMission(); }, diff: d => { if (DIFFS[d]) { G.diff = d; persist(); } }, state: () => M && { side: M.def.side, user: M.user, pwd: M.pwd, won: M.won, lost: M.lost, stage: M.stageI, meter: M.meter, trace: M.trace, goal: M.goal }, run: s => M && M.def.side === 'red' && runCmd(s), act: i => { const st = M.def.stages[M.stageI]; chooseAct(st, i); }, g: () => G, m: () => M };
}
if (window.THREE) boot(); else addEventListener('load', () => window.THREE ? boot() : (byId('loader').textContent = '3D 라이브러리를 불러오지 못했어요.'));
