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
const G = Object.assign({ items: {}, codex: {}, ach: {}, tokens: 0, medals: 0, cleared: {} }, (() => { try { return JSON.parse(localStorage.getItem(SAVE)) || {}; } catch (e) { return {}; } })());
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
    hints: [
      'ops의 홈(/home/ops)에 적힌 메모부터 읽어보세요. cat notes.txt',
      '메모에 backup 계정의 임시 비번이 있어요. su backup 으로 바꿔 타세요.',
      'backup이 되면 sudo -l 로 내 권한을 보고, sudo cat /root/flag.txt 를 해보세요.',
    ],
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
    hints: [
      '/etc/arena/db.conf 를 cat 해보세요. 접속 계정과 비번이 보여요.',
      'db.conf의 비번으로 su deploy. deploy로 갈아타세요.',
      'deploy는 sudo -l 이 (ALL) — 즉 무엇이든 root로 돌려요. sudo cat /root/flag.txt',
    ],
    codex: 'sudo', drop: 'keyring',
    teach: 'sudo가 (ALL)처럼 넓으면 그 계정이 사실상 root예요. 꼭 필요한 명령만, 사람별로 좁게 주는 게 방어의 핵심.',
  },
];

// 방패 작전: 창이 밟는 단계(timeline)를 관제탑에서 읽고, 각 단계의 올바른 방어 모션을 고른다.
const BLUE = [
  {
    id: 'b1', side: 'blue', lvl: 1, lvlName: '입문', title: '관제탑 첫 근무',
    brief: '창이 ops 계정으로 들어와 root를 노려요. 신호를 읽고 단계마다 올바른 방어를 고르세요. 침투 게이지가 가득 차기 전에 막아야 해요.',
    rise: 7, // 초당 게이지 상승(%)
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
    hints: ['신호의 rule 번호와 파일 이름을 보세요 — 창이 "지금" 뭘 하는지 말해줘요.', '정찰=관찰, 비번 뒤지기=비번 폐기/회전, 권한상승=sudo 설정 고치고 세션 종료.'],
    codex: 'respond', drop: 'shield',
    teach: '같은 "성공 로그"라도 단계가 달라요. 정찰엔 관찰, 자격증명 접근엔 비번 회전, 권한상승엔 세션 차단 — 단계에 맞는 모션이 승패를 가릅니다.',
  },
  {
    id: 'b2', side: 'blue', lvl: 2, lvlName: '중급', title: '잡음 속의 신호',
    brief: '정상 트래픽(잡음)에 공격 신호가 섞여 들어와요. 오탐을 피하면서 진짜 공격 단계만 골라 막으세요.',
    rise: 9,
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
    hints: ['정상 잡음(css, health, 승인된 배포)은 건드리지 말고, 공격 단계만 고르세요.', 'db.conf 비번 노출=회전+권한강화, (ALL) sudo=권한 회수+세션 종료.'],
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

/* ───────── Three.js 작전실 배경 ───────── */
let renderer, scene, camera; const clock = new THREE.Clock(); let flagMesh, monitors = [], camDrift = 0;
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
  resize(); addEventListener('resize', resize);
}
function resize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); }
function animate() {
  requestAnimationFrame(animate); const t = clock.getElapsedTime(), dt = clock.getDelta();
  if (flagMesh) { flagMesh.rotation.y += dt * .8; flagMesh.position.y = 2.1 + Math.sin(t * 1.4) * .12; }
  monitors.forEach(m => { const f = .25 + (Math.sin(t * 2 + m.b) * .5 + .5) * .35; m.scr.material.opacity = f; m.gl.intensity = .3 + f; });
  camDrift += dt; camera.position.x = Math.sin(camDrift * .12) * 1.4; camera.lookAt(0, 2.2, -2);
  renderer.render(scene, camera);
}
function setDanger(on) { byId('vignette').classList.toggle('danger', on); if (flagMesh) flagMesh.material.emissive.setHex(on ? 0xe8553f : 0xf2b33d); }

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

/* ───────── 전체화면 유지 ───────── */
function wantFS() { try { if (localStorage.getItem('ss_fs') === '1' && !document.fullscreenElement) { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el).catch(() => {}); } } catch (e) {} }
function toggleFS() { try { if (document.fullscreenElement) { document.exitFullscreen(); localStorage.setItem('ss_fs', '0'); } else { document.documentElement.requestFullscreen().catch(() => {}); localStorage.setItem('ss_fs', '1'); } } catch (e) {} }

/* ───────── 공통 UI ───────── */
let toastT; function toast(msg, bad) { const e = byId('toast'); e.textContent = msg; e.className = 'toast' + (bad ? ' bad' : ''); e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, 2600); }
function renderHud() { byId('hud').innerHTML = `<span>⚡ 통찰 ${G.tokens}</span><span>🎖️ 훈장 ${G.medals}</span><span>📖 ${Object.keys(G.codex).length}/${Object.keys(CODEX).length}</span>`; }
function confetti() { const b = byId('confetti'); b.hidden = false; b.innerHTML = ''; const c = ['#f2b33d', '#6fd49a', '#4fb3e8', '#e8553f', '#f1ede4']; for (let i = 0; i < 44; i++) { const p = document.createElement('i'); p.style.left = Math.random() * 100 + 'vw'; p.style.background = c[i % 5]; p.style.animationDuration = (1.6 + Math.random() * 1.6) + 's'; p.style.animationDelay = (Math.random() * .5) + 's'; b.appendChild(p); } setTimeout(() => { b.hidden = true; b.innerHTML = ''; }, 3600); }
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { byId(b.dataset.close).hidden = true; syncDock(); }));

/* ───────── 로비 ───────── */
function renderLobby() {
  const card = m => { const open = unlocked(m), done = G.cleared[m.id]; return `<button class="mcard" data-m="${m.id}" ${open ? '' : 'disabled'}><b>${esc(m.title)} <span class="lv">LV.${m.lvl} ${m.lvlName}${done ? ' ✓' : ''}</span></b><small>${open ? esc(m.brief.slice(0, 64)) + '…' : '🔒 앞 단계를 먼저 해결하세요'}</small></button>`; };
  byId('redCards').innerHTML = RED.map(card).join(''); byId('blueCards').innerHTML = BLUE.map(card).join('');
  document.querySelectorAll('.mcard[data-m]').forEach(b => b.addEventListener('click', () => { if (!b.disabled) startMission(b.dataset.m); }));
  renderHud();
}
function openLobby() { stopMission(); byId('lobby').hidden = false; renderLobby(); }

/* ───────── 미션 공통 ───────── */
let M = null, mTimer = null;
function stopMission() { if (mTimer) { clearInterval(mTimer); mTimer = null; } M = null; ['mhud', 'dock', 'winFiles', 'winTerm', 'winSoc'].forEach(id => byId(id).hidden = true); setDanger(false); }
function startMission(id) {
  const m = ALL_MISSIONS[id]; if (!m) return; byId('lobby').hidden = true; stopMission(); M = { def: m, hintI: 0, usedHint: false };
  byId('mtitle').textContent = (m.side === 'red' ? '🗡️ ' : '🛡️ ') + m.title + ` · LV.${m.lvl}`;
  byId('mhud').hidden = false; byId('dock').hidden = false;
  if (m.side === 'red') startRed(m); else startBlue(m);
}
byId('hintBtn').addEventListener('click', () => {
  if (!M) return; const hints = M.def.hints; M.usedHint = true; const h = hints[Math.min(M.hintI, hints.length - 1)]; M.hintI++;
  toast('💡 ' + h); });
byId('quitBtn').addEventListener('click', openLobby);

/* ───────── 창(攻) : 파일 탐색기 + 터미널 ───────── */
function startRed(m) {
  const fs = { t: 'd', own: 'root', children: baseFS(m.fsExtra()) };
  M.fs = fs; M.user = m.start.user; M.pwd = m.start.pwd; M.hist = []; M.won = false;
  byId('openFiles').hidden = false; byId('openSoc').hidden = true; byId('openTerm').hidden = false;
  byId('meterLbl').textContent = '목표'; byId('meterFill').style.width = '8%'; byId('meterNum').textContent = 'flag';
  byId('goals').innerHTML = ['자격증명 찾기', '권한 올리기(su/sudo)', '/root/flag.txt 열기'].map(g => `<li>□ ${g}</li>`).join('');
  byId('tout').innerHTML = line('ubuntu-arena 훈련 셸. help 로 명령을 확인하세요. 목표: root가 되어 /root/flag.txt 를 cat.', 'g');
  setPrompt(); renderFiles('/'); byId('tin').value = '';
  openWin('winTerm'); byId('tin').focus();
  toast('📁 파일과 💻 터미널로 root까지의 길을 찾으세요');
}
function resolve(path) { // 절대경로 노드 반환
  const parts = (path === '/' ? [] : path.replace(/^\//, '').split('/')); let n = M.fs;
  for (const p of parts) { if (!p || p === '.') continue; if (!n.children || !n.children[p]) return null; n = n.children[p]; } return n;
}
function abspath(arg) { if (!arg || arg === '.') return M.pwd; if (arg === '..') { const p = M.pwd.replace(/\/[^/]+$/, ''); return p || '/'; } if (arg.startsWith('/')) return arg.replace(/\/+$/, '') || '/'; return (M.pwd === '/' ? '' : M.pwd) + '/' + arg; }
function canRead(node) { if (M.user === 'root') return true; if (node.read === 'all' || !node.read) return true; return node.read.includes(M.user); }
// 파일 탐색기
function renderFiles(path) {
  const node = resolve(path); if (!node || node.t !== 'd') return; M.view = path;
  const parts = path.split('/').filter(Boolean); let acc = '';
  byId('crumbs').innerHTML = `<button data-p="/">/</button>` + parts.map(p => { acc += '/' + p; return `<button data-p="${acc}">${esc(p)}</button>`; }).join('<span style="color:#555">/</span>');
  byId('crumbs').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { byId('fview').hidden = true; renderFiles(b.dataset.p); }));
  const kids = Object.entries(node.children || {});
  byId('fgrid').innerHTML = kids.map(([nm, c]) => {
    const dir = c.t === 'd', readable = dir ? true : canRead(c), hid = nm.startsWith('.');
    const ic = dir ? '📁' : readable ? '📄' : '🔒';
    return `<button class="fitem${readable ? '' : ' lock'}${hid ? ' hid' : ''}" data-n="${esc(nm)}" data-d="${dir}"><span class="i">${ic}</span>${esc(nm)}</button>`;
  }).join('') || '<div style="color:#667;font-size:12px;padding:8px">빈 디렉터리</div>';
  byId('fgrid').querySelectorAll('.fitem').forEach(b => b.addEventListener('click', () => {
    const nm = b.dataset.n, full = (path === '/' ? '' : path) + '/' + nm;
    if (b.dataset.d === 'true') { byId('fview').hidden = true; renderFiles(full); }
    else { const c = resolve(full); if (!canRead(c)) { byId('fview').hidden = false; byId('fview').innerHTML = `<b>🔒 ${esc(nm)}</b> — 권한이 없어 열 수 없어요. (지금 사용자: ${M.user})\n터미널에서 권한을 올리면 열 수 있어요.`; }
      else { byId('fview').hidden = false; byId('fview').innerHTML = `<b>${esc(full)}</b>\n\n${esc(c.content)}`; checkFlag(full, c); } }
  }));
  byId('cmdtip').innerHTML = `지금 위치: <code>${esc(path)}</code> · 사용자: <code>${esc(M.user)}</code> · 터미널에서 <code>ls</code> <code>cat</code> <code>cd</code> <code>su</code> <code>sudo -l</code> 를 써보세요`;
}
// 터미널
function line(s, cls) { return `<span class="${cls || ''}">${s}</span>\n`; }
function setPrompt() { const tag = M.user === 'root' ? '#' : '$'; byId('tprompt').textContent = `${M.user}@ubuntu-arena:${M.pwd}${tag}`; }
function tprint(s, cls) { const o = byId('tout'); o.innerHTML += (cls ? line(esc(s), cls) : esc(s) + '\n'); o.scrollTop = o.scrollHeight; }
function checkFlag(path, node) {
  if (M.won) return;
  if (path === '/root/flag.txt' && canRead(node)) { M.won = true; winRed(); }
}
function runCmd(raw) {
  const cmd = raw.trim(); if (!cmd) return; M.hist.push(cmd);
  byId('tout').innerHTML += `<span class="p">${esc(byId('tprompt').textContent)}</span> ${esc(cmd)}\n`;
  const [c, ...rest] = cmd.split(/\s+/); const arg = rest.join(' ');
  const out = (s, cls) => tprint(s, cls);
  if (c === 'help') out('명령: ls [-la] · cd <dir> · pwd · cat <file> · grep <pat> <file> · find <dir> -name <x>\n      whoami · id · history · clear · su <user> · sudo -l · sudo <명령>\n목표: root가 되어 /root/flag.txt 를 읽기(=보석을 열기).', 'g');
  else if (c === 'clear') byId('tout').innerHTML = '';
  else if (c === 'pwd') out(M.pwd);
  else if (c === 'whoami') out(M.user);
  else if (c === 'id') out(`uid=${M.user === 'root' ? 0 : 1000}(${M.user}) gid=1000(${M.user})`);
  else if (c === 'history') out(M.hist.map((h, i) => `  ${i + 1}  ${h}`).join('\n'));
  else if (c === 'ls') { const p = abspath(rest.find(x => !x.startsWith('-')) || '.'); const n = resolve(p); if (!n) out(`ls: ${p}: 그런 파일이나 디렉터리가 없습니다`, 'e'); else if (n.t === 'f') out(p.split('/').pop()); else { const la = rest.some(x => x.includes('a')); const names = Object.keys(n.children || {}).filter(nm => la || !nm.startsWith('.')); const lng = rest.some(x => x.includes('l')); out(lng ? names.map(nm => { const ch = n.children[nm]; return `${ch.t === 'd' ? 'drwxr-xr-x' : '-rw-r--r--'} ${ch.own || 'root'}\t${nm}`; }).join('\n') : (names.join('  ') || '')); } }
  else if (c === 'cd') { const p = abspath(arg || '/'); const n = resolve(p); if (!n) out(`cd: ${p}: 그런 디렉터리가 없습니다`, 'e'); else if (n.t !== 'd') out(`cd: ${p}: 디렉터리가 아닙니다`, 'e'); else { M.pwd = p === '/' ? '/' : p.replace(/\/+$/, ''); renderFiles(M.pwd); } }
  else if (c === 'cat') { const p = abspath(arg); const n = resolve(p); if (!n || n.t !== 'f') out(`cat: ${arg}: 그런 파일이 없습니다`, 'e'); else if (!canRead(n)) out(`cat: ${arg}: 허가 거부 (permission denied) — 지금은 ${M.user}`, 'e'); else { out(n.content); checkFlag(p, n); } }
  else if (c === 'grep') { const pat = rest[0], fp = abspath(rest.slice(1).join(' ')); const n = resolve(fp); if (!n || n.t !== 'f') out(`grep: ${rest.slice(1).join(' ')}: 그런 파일이 없습니다`, 'e'); else if (!canRead(n)) out(`grep: 허가 거부`, 'e'); else { const hit = n.content.split('\n').filter(l => l.includes(pat)); out(hit.join('\n') || ''); } }
  else if (c === 'find') { const base = abspath(rest[0] || '/'); const nameI = rest.indexOf('-name'); const pat = nameI >= 0 ? rest[nameI + 1] : null; const res = []; (function walk(n, p) { if (!n) return; if (n.t === 'f') { if (!pat || p.split('/').pop().includes(pat.replace(/\*/g, ''))) res.push(p); } else for (const k in (n.children || {})) walk(n.children[k], (p === '/' ? '' : p) + '/' + k); })(resolve(base), base); out(res.join('\n') || ''); }
  else if (c === 'su') { const u = arg.trim() || 'root'; const def = M.def.users[u]; if (!def || !def.pw) { out(`su: 사용자 ${u} 는 비밀번호가 없거나 존재하지 않습니다`, 'e'); return; } askPw(`[su ${u}] 비밀번호: `, pw => { if (pw === def.pw) { M.user = u; setPrompt(); renderFiles(M.pwd); out(`${u} 계정으로 전환했어요.`, 'g'); } else out('su: 인증 실패', 'e'); }); }
  else if (c === 'sudo') {
    if (rest[0] === '-l') { const def = M.def.users[M.user] || {}; const rules = def.sudo || []; out(rules.length ? `사용자 ${M.user} 는 ubuntu-arena 에서 다음을 실행할 수 있습니다:\n` + rules.map(r => '  (root) ' + (r === 'ALL' ? 'NOPASSWD: ALL' : 'NOPASSWD: ' + r)).join('\n') : `사용자 ${M.user} 는 sudo 권한이 없습니다.`, rules.length ? 'w' : ''); return; }
    const def = M.def.users[M.user] || {}; const rules = def.sudo || []; const sub = rest.join(' ');
    const allowed = rules.includes('ALL') || rules.some(r => sub === r || sub.startsWith(r + ' ') || (r.startsWith('/') && sub.includes(r.split('/').pop())) || sub === r.replace('/bin/', ''));
    if (!rules.length) { out(`${M.user} 는 sudoers 파일에 없습니다. 이 사건이 보고됩니다.`, 'e'); return; }
    if (!allowed) { out(`허용되지 않은 명령입니다: ${sub}`, 'e'); return; }
    // root 권한으로 sub 실행 — cat 지원
    const prevUser = M.user; M.user = 'root'; const [sc, ...sr] = sub.split(/\s+/);
    if (sc === 'cat') { const p = abspath(sr.join(' ')); const n = resolve(p); if (!n || n.t !== 'f') out(`cat: 그런 파일이 없습니다`, 'e'); else { out(n.content); checkFlag(p, n); } }
    else out(`(root 권한으로 실행: ${sub})`, 'w');
    M.user = prevUser; setPrompt();
  }
  else out(`${c}: 명령을 찾을 수 없습니다. help 를 보세요.`, 'e');
}
let pwCb = null;
function askPw(label, cb) { M.pwMode = true; pwCb = cb; byId('tprompt').textContent = label; byId('tin').type = 'password'; byId('tin').value = ''; byId('tin').focus(); }
byId('tform').addEventListener('submit', e => {
  e.preventDefault(); const v = byId('tin').value; byId('tin').value = '';
  if (M && M.pwMode) { M.pwMode = false; byId('tin').type = 'text'; byId('tout').innerHTML += line('••••••', ''); const cb = pwCb; pwCb = null; setPrompt(); if (cb) cb(v); return; }
  if (M && M.def.side === 'red' && !M.won) runCmd(v);
});
function winRed() {
  setDanger(false); byId('meterFill').style.width = '100%'; byId('meterNum').textContent = '열림!';
  byId('goals').innerHTML = byId('goals').innerHTML.replace(/□/g, '✓'); byId('goals').querySelectorAll('li').forEach(li => li.classList.add('done'));
  tprint('🏴 flag 획득! 보석을 손에 넣었어요.', 'g');
  const drops = [];
  if (!G.cleared[M.def.id]) { if (unlock(G.items, M.def.drop)) drops.push(dropOf(M.def.drop)); if (!M.usedHint && unlock(G.items, 'lens')) drops.push(dropOf('lens')); if (unlock(G.codex, M.def.codex)) drops.push(codexDrop(M.def.codex)); G.medals++; drops.push({ di: '🎖️', b: '침투 훈장', s: M.def.title }); }
  const tk = gainTokens('m_' + M.def.id, M.usedHint ? 1 : 2); if (tk) drops.push({ di: '⚡', b: '통찰 토큰 +' + tk, s: '본 게임 버프' });
  G.cleared[M.def.id] = 1; checkCrown(drops); finishMission('🏴', 'flag 획득!', '창이 보석을 열었어요.', drops, M.def.teach);
}

/* ───────── 방패(守) : 관제탑 실시간 대응 ───────── */
function startBlue(m) {
  M.stageI = 0; M.meter = 0; M.won = false; M.lost = false; M.signals = [];
  byId('openFiles').hidden = true; byId('openTerm').hidden = true; byId('openSoc').hidden = false;
  byId('meterLbl').textContent = '침투도'; byId('meterFill').style.width = '0%'; byId('meterNum').textContent = '0%';
  byId('goals').innerHTML = m.stages.map(s => `<li>□ ${esc(s.name)}</li>`).join('');
  byId('slog').innerHTML = ''; byId('sact').innerHTML = '신호가 들어오면 여기서 대응을 고릅니다.';
  openWin('winSoc');
  enterStage(0);
  mTimer = setInterval(blueTick, 100);
  toast('🗼 관제탑: 신호를 읽고 단계마다 올바른 방어를 고르세요');
}
function enterStage(i) {
  const m = M.def; if (i >= m.stages.length) return; M.stageI = i; M.answered = false; const st = m.stages[i];
  // 단계 목표 갱신
  byId('goals').querySelectorAll('li').forEach((li, idx) => { li.className = idx < i ? 'done' : ''; li.textContent = (idx < i ? '✓ ' : idx === i ? '▶ ' : '□ ') + m.stages[idx].name; });
  // 신호를 순차 도착
  st.sig.forEach((s, k) => setTimeout(() => { if (M && M.stageI === i && !M.won && !M.lost) pushSignal(s); }, 300 + k * 650));
  // 액션 패널
  setTimeout(() => { if (M && M.stageI === i && !M.won && !M.lost) showActions(st); }, 300 + st.sig.length * 650 + 150);
}
function pushSignal(s) {
  const el = document.createElement('button'); el.className = 'sline'; el.innerHTML = `<span class="src ${s.src}">[${s.src}]</span>${esc(s.t)}` + (s.k === 'attack' ? '<span class="ttl"></span>' : '');
  if (s.k === 'attack') el.classList.add('mark');
  byId('slog').appendChild(el); byId('slog').scrollTop = byId('slog').scrollHeight;
  if (s.k === 'attack') { byId('openSoc').classList.add('alert'); setTimeout(() => byId('openSoc').classList.remove('alert'), 1200); }
}
function showActions(st) {
  byId('sact').innerHTML = `<div><b>${esc(st.q)}</b></div><div class="acts">` + st.acts.map((a, i) => `<button data-i="${i}">${esc(a.t)}</button>`).join('') + '</div>';
  byId('sact').querySelectorAll('.acts button').forEach(b => b.addEventListener('click', () => chooseAct(st, +b.dataset.i)));
}
function chooseAct(st, i) {
  if (M.answered || M.won || M.lost) return; const a = st.acts[i];
  if (a.ok) { M.answered = true; M.meter = Math.max(0, M.meter - 18); toast('✅ ' + st.pass); byId('sact').innerHTML = `<div style="color:${CSS.ok}">✅ ${esc(st.pass)}</div>`;
    setTimeout(() => { if (M.stageI + 1 >= M.def.stages.length) winBlue(); else enterStage(M.stageI + 1); }, 900); }
  else { M.meter = Math.min(100, M.meter + 16); toast('❌ ' + (a.why || '잘못된 대응이에요.'), true); setDanger(true); setTimeout(() => setDanger(M.meter > 55), 500); }
}
function blueTick() {
  if (!M || M.won || M.lost) return; M.meter = Math.min(100, M.meter + M.def.rise * .1);
  byId('meterFill').style.width = M.meter + '%'; byId('meterNum').textContent = Math.round(M.meter) + '%';
  setDanger(M.meter > 55);
  if (M.meter >= 100) loseBlue();
}
function winBlue() {
  if (M.won) return; M.won = true; clearInterval(mTimer); mTimer = null; setDanger(false);
  byId('goals').querySelectorAll('li').forEach(li => { li.className = 'done'; li.textContent = '✓ ' + li.textContent.replace(/^[✓▶□]\s*/, ''); });
  const drops = [];
  if (!G.cleared[M.def.id]) { if (unlock(G.items, M.def.drop)) drops.push(dropOf(M.def.drop)); if (!M.usedHint && unlock(G.items, 'lens')) drops.push(dropOf('lens')); if (unlock(G.codex, M.def.codex)) drops.push(codexDrop(M.def.codex)); G.medals++; drops.push({ di: '🎖️', b: '수호 훈장', s: M.def.title }); }
  const tk = gainTokens('m_' + M.def.id, M.usedHint ? 1 : 2); if (tk) drops.push({ di: '⚡', b: '통찰 토큰 +' + tk, s: '본 게임 버프' });
  G.cleared[M.def.id] = 1; checkCrown(drops); finishMission('🛡️', '침입 저지!', '단계마다 맞는 방어로 보석을 지켰어요.', drops, M.def.teach);
}
function loseBlue() {
  M.lost = true; clearInterval(mTimer); mTimer = null; setDanger(false);
  finishMission('🏴', '침투 성공…', '창이 보석을 열었어요. 어느 단계에서 늦었는지 복기하고 다시 도전!', [], M.def.teach, true);
}

/* ───────── 보상 공통 ───────── */
function dropOf(id) { return { di: ITEMS[id].ic, b: ITEMS[id].nm + ' 획득', s: ITEMS[id].ds }; }
function codexDrop(id) { return { di: '📖', b: '배운 것: ' + CODEX[id].nm, s: CODEX[id].c }; }
function checkCrown(drops) { if (Object.keys(G.cleared).length >= (RED.length + BLUE.length) && unlock(G.items, 'crown')) drops.push(dropOf('crown')); }
function finishMission(seal, title, sub, drops, lesson, lost) {
  stopMissionTimerOnly(); byId('rSeal').textContent = seal; byId('rTitle').textContent = title; byId('rSub').textContent = sub;
  byId('rDrops').innerHTML = drops.map(d => `<div class="drop"><span class="di">${d.di}</span><span><b>${esc(d.b)}</b><span>${esc(d.s)}</span></span></div>`).join('');
  byId('rLesson').innerHTML = lesson ? `<b>배운 것</b> · ${esc(lesson)}` : '';
  byId('rNext').textContent = lost ? '다시 도전' : '다음 작전 ▶';
  byId('rNext').onclick = () => { byId('result').hidden = true; if (lost) startMission(M.def.id); else openLobby(); };
  byId('rLobby').onclick = () => { byId('result').hidden = true; openLobby(); };
  byId('result').hidden = false; if (!lost) confetti(); renderHud(); persist();
  ['winFiles', 'winTerm', 'winSoc'].forEach(id => byId(id).hidden = true); syncDock();
}
function stopMissionTimerOnly() { if (mTimer) { clearInterval(mTimer); mTimer = null; } }

/* ───────── 창(윈도) 열고 닫기 + 독 상태 ───────── */
function openWin(id) { byId(id).hidden = false; syncDock(); if (id === 'winTerm') byId('tin').focus(); }
function syncDock() { byId('openFiles').classList.toggle('on', !byId('winFiles').hidden); byId('openTerm').classList.toggle('on', !byId('winTerm').hidden); byId('openSoc').classList.toggle('on', !byId('winSoc').hidden); }
byId('openFiles').addEventListener('click', () => { const w = byId('winFiles'); w.hidden = !w.hidden; if (!w.hidden) renderFiles(M.pwd || '/'); syncDock(); });
byId('openTerm').addEventListener('click', () => { const w = byId('winTerm'); w.hidden = !w.hidden; if (!w.hidden) byId('tin').focus(); syncDock(); });
byId('openSoc').addEventListener('click', () => { const w = byId('winSoc'); w.hidden = !w.hidden; syncDock(); });

/* ───────── 전리품 ───────── */
function renderTrophy() {
  byId('insightNote').textContent = G.tokens > 0 ? `통찰 토큰 ${G.tokens}개 — 본 게임 시작 화면에서 1회용 버프로 써요.` : '아직 통찰 토큰이 없어요.';
  byId('items').innerHTML = Object.entries(ITEMS).map(([id, it]) => `<div class="item${G.items[id] ? '' : ' locked'}"><div class="ic">${G.items[id] ? it.ic : '❔'}</div><div class="nm">${G.items[id] ? esc(it.nm) : '미획득'}</div><div class="ds">${esc(it.ds)}</div></div>`).join('');
  const got = Object.keys(G.codex); byId('codex').innerHTML = got.length ? got.map(id => `<li><b>${esc(CODEX[id].nm)}</b><br><span class="c">${esc(CODEX[id].c)}</span></li>`).join('') : '<li class="c">아직 없어요.</li>';
}
byId('trophyBtn').addEventListener('click', () => { renderTrophy(); byId('trophyModal').hidden = false; });
byId('trophyX').addEventListener('click', () => byId('trophyModal').hidden = true);

/* ───────── 시작 ───────── */
byId('back').addEventListener('click', () => { location.href = '/'; });
byId('sound').addEventListener('click', toggleSound);
byId('fs').addEventListener('click', toggleFS);
let gestureDone = false;
function firstGesture() { if (gestureDone) return; gestureDone = true; audioInit(); if (AU.ctx && AU.ctx.state === 'suspended') AU.ctx.resume(); startBGM(); wantFS(); }
addEventListener('pointerdown', firstGesture, { once: false });
function boot() {
  try { initScene(); animate(); } catch (e) { byId('loader').textContent = '3D 장면 오류: ' + e.message; return; }
  renderHud(); openLobby(); byId('loader').hidden = true;
  window.__inc = { start: startMission, state: () => M && { side: M.def.side, user: M.user, pwd: M.pwd, won: M.won, lost: M.lost, stage: M.stageI, meter: M.meter }, run: s => M && M.def.side === 'red' && runCmd(s), act: i => { const st = M.def.stages[M.stageI]; chooseAct(st, i); }, g: () => G };
}
if (window.THREE) boot(); else addEventListener('load', () => window.THREE ? boot() : (byId('loader').textContent = '3D 라이브러리를 불러오지 못했어요.'));
