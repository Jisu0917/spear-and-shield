'use strict';
/* 창과 방패 — 3D 사건 조사실 (Three.js). 왕국 감찰관이 되어 정상 출입증을 가진 침입자를 추리.
   교육: 정상 계정 측면 이동 · 작업표/출처 대조 탐지 · 신뢰 호스트 제한. 보상: 아이템·훈장·도감·통찰 토큰. */
const HEX = { red: 0xe8553f, blue: 0x4fb3e8, honey: 0xf2b33d, ok: 0x6fd49a, ink: 0xf1ede4, stone: 0x6f6a62, floor: 0x4a4650, wood: 0x6b4b32, dark: 0x0e131c };
const CSS = { red: '#e8553f', blue: '#4fb3e8', honey: '#f2b33d', ok: '#6fd49a' };
const byId = id => document.getElementById(id);

/* ───────── 저장 / 보상 ───────── */
const SAVE_KEY = 'ss_incident';
function loadSave() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch (e) { return {}; } }
const G = Object.assign({ items: {}, codex: {}, ach: {}, tokens: 0, medals: 0 }, loadSave());
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(G)); localStorage.setItem('ss_insight', String(G.tokens || 0)); } catch (e) {} }
const ITEMS = {
  lens: { ic: '🔍', nm: '탐문의 렌즈', ds: '모든 단서를 밝혀냈다' },
  pass1: { ic: '🗝️', nm: '위조 출입증', ds: '사건 1 해결 증거물' },
  pass2: { ic: '📜', nm: '변조된 작업표', ds: '사건 2 해결 증거물' },
  seal: { ic: '🛡️', nm: '신뢰 호스트 인장', ds: '올바른 접근 정책을 세웠다' },
  radar: { ic: '📡', nm: '탐지 규칙 도면', ds: '쓸모 있는 경보 기준을 골랐다' },
};
const CODEX = {
  lateral: { nm: '정상 계정 측면 이동', c: '유효한 자격증명으로 들어오면 인증은 통과한다 — 인증 성공이 곧 정상은 아니다.' },
  source: { nm: '출처 기반 접근 제한', c: '등록된 관리 호스트에서만 허용하면 계정이 새도 피해를 좁힌다.' },
  rule: { nm: '탐지는 작업표·출처와 함께', c: '성공 로그만으론 못 가린다. 승인 작업·출처와 대조해야 한다.' },
};
function gainToken(k, n) { if (G.ach[k]) return false; G.ach[k] = 1; G.tokens += n; return true; }
function unlockItem(id) { if (G.items[id]) return false; G.items[id] = 1; return true; }
function unlockCodex(id) { if (G.codex[id]) return false; G.codex[id] = 1; return true; }

/* ───────── 시나리오(교육 내용 유지) ───────── */
const scenarios = [
  { account: 'ops-backup', item: 'pass1', approvedTime: '09:02', unusualTime: '21:04', trustedHost: '192.0.2.12', otherHost: '198.51.100.24', task: '백업 상태 점검', change: '승인 범위에 없는 서비스 설정 열람' },
  { account: 'ops-release', item: 'pass2', approvedTime: '14:10', unusualTime: '07:43', trustedHost: '192.0.2.33', otherHost: '203.0.113.51', task: '배포 결과 점검', change: '승인 범위에 없는 배포 설정 열람' },
];
const TYPE_KO = { auth: '인증', change: '작업표', audit: '감사' };
const TYPE_EMOJI = { auth: '🔑', change: '📋', audit: '🔎' };
const TYPE_COLOR = { auth: HEX.blue, change: HEX.honey, audit: HEX.red };
function authLine(t, a, h) { return `Nov 29 ${t}:00 training-ssh sshd[1842]: Accepted publickey for ${a} from ${h} port 50812 ssh2`; }
function makeRecords(c) {
  return [
    { id: 'approved', type: 'auth', text: authLine(c.approvedTime, c.account, c.trustedHost) },
    { id: 'approval', type: 'change', text: `작업표 · ${c.approvedTime} ${c.task} 승인 · 관리 호스트 ${c.trustedHost}` },
    { id: 'login', type: 'auth', text: authLine(c.unusualTime, c.account, c.otherHost) },
    { id: 'mismatch', type: 'change', text: `작업표 · ${c.unusualTime} 승인 작업 없음 · ${c.otherHost}는 등록된 관리 호스트가 아님` },
    { id: 'activity', type: 'audit', text: `감사 기록 · ${c.unusualTime} 접속 세션에서 ${c.change}` },
  ];
  const stages = ['창 · 정찰', '방패 · 증거 조합', '재검증 · 전리품'];
  let mission = cases[0];
  let stage = 0;
  let selected = new Set();
  let feedback = '';
  let cleared = false;

let sIndex = 0, scenario, records, role = 'blue', stage = 'collect', selClue = null;
const revealed = new Set(), tagged = new Set();
let cause = '', decision = '', policy = '', rule = '';

/* ───────── Three.js 장면 ───────── */
let renderer, scene, camera, raycaster, pointer = new THREE.Vector2();
const clock = new THREE.Clock();
const pickables = [], torches = [], crystals = [], pedestals = {};
let detective, chest, hovered = null;

function M(c, o) { return new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .88, metalness: .05 }, o || {})); }
function addBox(w, h, d, c, x, y, z, o) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c, o)); m.position.set(x, y, z); scene.add(m); return m; }
function emojiSprite(ch, px) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.font = '96px "Apple Color Emoji","Segoe UI Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 64, 72);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.setScalar(px || 1.3); return s;
}

function initScene() {
  renderer = new THREE.WebGLRenderer({ canvas: byId('stage'), antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputEncoding = THREE.sRGBEncoding;
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x090d15); scene.fog = new THREE.Fog(0x090d15, 20, 44);
  camera = new THREE.PerspectiveCamera(44, innerWidth / innerHeight, .1, 140);
  camera.position.set(0.2, 12.5, 13.5); camera.lookAt(0, 1.2, -1.6);
  scene.add(new THREE.HemisphereLight(0x8296bf, 0x241a12, .55));
  const key = new THREE.DirectionalLight(0xffe6bd, .6); key.position.set(7, 15, 9); scene.add(key);
  raycaster = new THREE.Raycaster();
  buildRoom(); buildTerminal(); buildScale(); buildChest(); buildDetective(); // 증거(evidence)는 loadScenario에서 시나리오별로 생성
  resize(); addEventListener('resize', resize);
  const cv = renderer.domElement;
  cv.addEventListener('pointerdown', onDown);
  cv.addEventListener('pointermove', onMove);
}
function resize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); }

function torch(x, z) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(.08, .12, 2.4, 8), M(0x2b2420)); post.position.y = 1.2; g.add(post);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(.26, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffb64a })); flame.position.y = 2.5; g.add(flame);
  const l = new THREE.PointLight(0xffa64a, 1.1, 13, 2); l.position.set(0, 2.6, 0); g.add(l);
  g.position.set(x, 0, z); scene.add(g); torches.push({ l, flame, b: .9 + Math.random() }); return g;
}
function buildRoom() {
  const floor = new THREE.Mesh(new THREE.BoxGeometry(26, .5, 24), M(HEX.floor, { roughness: 1 })); floor.position.set(0, -.25, -2); scene.add(floor);
  // 격자 타일 느낌
  const grid = new THREE.GridHelper(26, 20, 0x2a2730, 0x201d26); grid.position.set(0, .02, -2); scene.add(grid);
  // 카펫
  const rug = new THREE.Mesh(new THREE.BoxGeometry(7, .06, 9), M(0x7a2a24, { roughness: 1 })); rug.position.set(0, .04, -1); scene.add(rug);
  const rug2 = new THREE.Mesh(new THREE.BoxGeometry(5.6, .08, 7.6), M(0x8a342c, { roughness: 1 })); rug2.position.set(0, .06, -1); scene.add(rug2);
  // 벽
  const wallC = 0x2c2a33;
  addBox(26, 7, .6, wallC, 0, 3.2, -9.3, { roughness: 1 });
  addBox(.6, 7, 20, wallC, -10.5, 3.2, -2, { roughness: 1 });
  addBox(.6, 7, 20, wallC, 10.5, 3.2, -2, { roughness: 1 });
  // 기둥
  [-7, 7].forEach(x => [-8.4, 3].forEach(z => { const p = addBox(.9, 7, .9, HEX.stone, x, 3.2, z, { roughness: 1 }); addBox(1.2, .4, 1.2, 0x55504a, x, 6.6, z); }));
  // 테이블(원형)
  const top = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, .25, 28), M(HEX.wood, { roughness: .7 })); top.position.set(0, 1.05, -1); scene.add(top);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.35, .5, 1, 12), M(0x4a3524)); pole.position.set(0, .5, -1); scene.add(pole);
  // 배너
  [[-7, HEX.red], [7, HEX.blue]].forEach(([x, c]) => { const ban = addBox(1.6, 3, .1, c, x, 4, -8.9, { roughness: 1 }); });
  torch(-7, 2.4); torch(7, 2.4); torch(-7, -7.8); torch(7, -7.8);
}

function buildEvidence() {
  records.forEach((r, i) => {
    const x = -4.6 + i * 2.3, z = -5.2;
    const g = new THREE.Group(); g.position.set(x, 0, z);
    // 받침
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.62, .78, 1.3, 14), M(HEX.stone)); base.position.y = .65; g.add(base);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.74, .66, .2, 14), M(0x55504a)); cap.position.y = 1.35; g.add(cap);
    // 덮개(미조사)
    const cover = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), M(0x3a3640, { roughness: 1 })); cover.position.y = 1.95; g.add(cover);
    const lock = emojiSprite('🔒', .8); lock.position.y = 1.95; g.add(lock);
    // 수정(공개 시)
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(.46), new THREE.MeshStandardMaterial({ color: TYPE_COLOR[r.type], emissive: TYPE_COLOR[r.type], emissiveIntensity: .7, roughness: .3, metalness: .2 }));
    crystal.position.y = 2.05; crystal.visible = false; g.add(crystal);
    const glow = new THREE.PointLight(TYPE_COLOR[r.type], 0, 4, 2); glow.position.y = 2.1; g.add(glow);
    const emo = emojiSprite(TYPE_EMOJI[r.type], .95); emo.position.y = 3; emo.visible = false; g.add(emo);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.75, .06, 8, 28), new THREE.MeshBasicMaterial({ color: HEX.honey })); ring.rotation.x = Math.PI / 2; ring.position.y = 1.45; ring.visible = false; g.add(ring);
    // 히트박스
    const hit = new THREE.Mesh(new THREE.BoxGeometry(1.5, 3, 1.5), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 1.9; g.add(hit);
    hit.userData.pick = { kind: 'clue', id: r.id };
    scene.add(g); pickables.push(hit);
    pedestals[r.id] = { g, cover, lock, crystal, glow, emo, ring, base, cap, baseY: 2.05 };
    crystals.push(crystal);
  });
}
function buildTerminal() {
  const g = new THREE.Group(); g.position.set(-6.2, 0, 1.2); g.rotation.y = .5;
  addGroupBox(g, 2.4, 1.0, 1.1, 0x2a2f38, 0, .5, 0);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.8, .9), new THREE.MeshBasicMaterial({ color: 0x0c2a1c })); screen.position.set(0, 1.4, 0); g.add(screen);
  const scr2 = new THREE.Mesh(new THREE.PlaneGeometry(1.7, .8), new THREE.MeshBasicMaterial({ color: 0x0f3a24 })); scr2.position.set(0, 1.4, .01); g.add(scr2);
  addGroupBox(g, 2, .12, .12, 0x1b1f26, 0, .95, .5);
  const emo = emojiSprite('💻', 1); emo.position.set(0, 2.5, 0); g.add(emo);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 1.4), new THREE.MeshBasicMaterial({ visible: false })); hit.position.set(0, 1.2, 0); g.add(hit);
  hit.userData.pick = { kind: 'terminal' }; pickables.push(hit);
  scene.add(g);
  const l = new THREE.PointLight(0x39d98a, .7, 6, 2); l.position.set(-6.2, 2.2, 1.2); scene.add(l);
}
function addGroupBox(g, w, h, d, c, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c)); m.position.set(x, y, z); g.add(m); return m; }
function buildScale() {
  const g = new THREE.Group(); g.position.set(0, 1.2, -1);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.05, .07, 1.3, 8), M(0xd8c061, { metalness: .5, roughness: .4 })); stem.position.y = .65; g.add(stem);
  const beam = new THREE.Mesh(new THREE.BoxGeometry(1.8, .07, .07), M(0xd8c061, { metalness: .5, roughness: .4 })); beam.position.y = 1.3; g.add(beam);
  [-.8, .8].forEach(x => { const pan = new THREE.Mesh(new THREE.CylinderGeometry(.34, .3, .1, 14), M(0xe6cf78, { metalness: .5, roughness: .4 })); pan.position.set(x, 1.0, 0); g.add(pan);
    const w = new THREE.Mesh(new THREE.BoxGeometry(.01, .3, .01), M(0x888)); w.position.set(x, 1.15, 0); g.add(w); });
  scene.add(g); window.__scale = g;
}
function buildChest() {
  const g = new THREE.Group(); g.position.set(5, 0, 3.2); g.rotation.y = -.5;
  addGroupBox(g, 1.8, 1.0, 1.2, 0x7a5327, 0, .5, 0);
  const lid = new THREE.Group(); lid.position.set(0, 1.0, -.6);
  const lm = new THREE.Mesh(new THREE.BoxGeometry(1.8, .5, 1.2), M(0x8a5f2d)); lm.position.set(0, .15, .6); lid.add(lm);
  g.add(lid);
  addGroupBox(g, .3, 1.5, .1, HEX.honey, 0, .75, .62);
  const emo = emojiSprite('🎁', 1.1); emo.position.set(0, 2.1, 0); g.add(emo);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2, 1.6), new THREE.MeshBasicMaterial({ visible: false })); hit.position.set(0, 1, 0); g.add(hit);
  hit.userData.pick = { kind: 'chest' }; pickables.push(hit);
  scene.add(g); chest = { g, lid, open: 0 };
}
function buildDetective() {
  const g = new THREE.Group(); g.position.set(0, 0, -6.6);
  const cloak = new THREE.Mesh(new THREE.ConeGeometry(.9, 2.2, 14), M(0x344258)); cloak.position.y = 1.1; g.add(cloak);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.34, 14, 14), M(0xe3c7a0)); head.position.y = 2.35; g.add(head);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(.34, .42, .45, 14), M(0x24303f)); hat.position.y = 2.72; g.add(hat);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(.62, .62, .06, 16), M(0x24303f)); brim.position.y = 2.52; g.add(brim);
  scene.add(g); detective = g;
}

/* 호버/클릭 */
function raypick(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.x = ((ev.clientX - r.left) / r.width) * 2 - 1; pointer.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(pickables, false);
  return hits.length ? hits[0].object.userData.pick : null;
}
function onDown(ev) { const p = raypick(ev); if (p) onPick(p); }
function onMove(ev) { const p = raypick(ev); renderer.domElement.style.cursor = p ? 'pointer' : 'default'; hovered = p; }
function onPick(p) {
  if (p.kind === 'terminal') { openTerm(); return; }
  if (p.kind === 'chest') { toast(stage === 'done' ? '이 사건의 보상은 이미 받았어요.' : '사건을 해결하면 보상이 열려요.'); return; }
  if (p.kind === 'clue') onClue(p.id);
}

/* ───────── 애니메이션 ───────── */
function animate() {
  requestAnimationFrame(animate);
  const t = clock.getElapsedTime(), dt = clock.getDelta();
  torches.forEach(o => { const f = o.b * (.85 + Math.sin(t * 12 + o.b * 7) * .12 + Math.random() * .06); o.l.intensity = 1.1 * f; o.flame.scale.setScalar(f); });
  records.forEach(r => { const pd = pedestals[r.id]; if (!pd || !pd.crystal.visible) return; pd.crystal.position.y = pd.baseY + Math.sin(t * 2 + r.id.length) * .12; pd.crystal.rotation.y += dt * 1.2; if (pd.ring.visible) pd.ring.rotation.z += dt * 1.5; });
  if (detective) detective.position.y = Math.sin(t * 1.3) * .04;
  if (chest && chest.lid) { const tgt = chest.open ? -2.0 : 0; chest.lid.rotation.x += (tgt - chest.lid.rotation.x) * Math.min(1, dt * 4); }
  if (window.__scale) window.__scale.rotation.y = Math.sin(t * .6) * .08;
  // 호버 강조
  pickables.forEach(h => { const pd = h.userData.pick; if (pd && pd.kind === 'clue') { const c = pedestals[pd.id]; if (c && c.cover.visible) c.cover.position.y = 1.95 + (hovered && hovered.id === pd.id ? Math.sin(t * 8) * .06 : 0); } });
  renderer.render(scene, camera);
}

/* ───────── 단서 공개/지목 (3D 반영) ───────── */
function revealClue(id) {
  if (revealed.has(id)) return false;
  revealed.add(id); const pd = pedestals[id]; const r = records.find(x => x.id === id);
  if (pd) { pd.cover.visible = false; pd.lock.visible = false; pd.crystal.visible = true; pd.emo.visible = true; pd.glow.intensity = 1.2; }
  updateClueBar(); toast('단서 공개: [' + TYPE_KO[r.type] + ']'); renderPanel();
  return true;
}
function toggleTag(id) {
  if (!revealed.has(id)) { revealClue(id); return; }
  if (tagged.has(id)) tagged.delete(id); else { if (tagged.size >= 2) { toast('핵심 단서는 2개까지예요'); return; } tagged.add(id); }
  const pd = pedestals[id]; if (pd) { const on = tagged.has(id); pd.ring.visible = on; pd.crystal.material.emissive.setHex(on ? HEX.honey : TYPE_COLOR[records.find(r => r.id === id).type]); }
  renderPanel();
}
function onClue(id) {
  selClue = id;
  if (stage === 'accuse') toggleTag(id);
  else if (!revealed.has(id)) revealClue(id);
  else renderPanel();
}
function updateClueBar() { byId('clueCount').textContent = `단서 ${revealed.size} / ${records.length}`; byId('clueFill').style.width = (revealed.size / records.length * 100) + '%'; }

/* ───────── 터미널 ───────── */
function queryDataset(cmd) {
  const lines = records.map(r => `[${TYPE_KO[r.type]}] ${r.text}`);
  if (cmd === 'help') return '명령: ls · cat events.log · grep <검색어> · id\n팁: grep으로 찾은 기록은 조사실의 단서로 공개돼요.';
  if (cmd === 'ls') return 'events.log  worktable.csv  audit.log';
  if (cmd === 'id') return `account=${scenario.account} role=operator elevation=none (모의) — 관리자 권한 없음`;
  if (cmd === 'cat events.log') { records.forEach(r => revealClue(r.id)); return lines.join('\n'); }
  const m = /^grep\s+(.+)$/i.exec(cmd);
  if (m) { const q = m[1].toLowerCase(); const hit = records.filter(r => r.text.toLowerCase().includes(q) || TYPE_KO[r.type].includes(m[1])); hit.forEach(r => revealClue(r.id)); return hit.length ? hit.map(r => `[${TYPE_KO[r.type]}] ${r.text}`).join('\n') : '일치하는 기록이 없습니다.'; }
  return '지원하지 않는 명령이에요. help로 확인하세요.';
}
function openTerm() { byId('termModal').hidden = false; byId('command').focus(); }
byId('termX').addEventListener('click', () => byId('termModal').hidden = true);
byId('query').addEventListener('submit', e => { e.preventDefault(); byId('output').textContent = queryDataset(byId('command').value.trim()); byId('command').value = ''; });

/* ───────── 토스트 ───────── */
let toastT;
function toast(msg) { const el = byId('toast'); el.textContent = msg; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, 2200); }

/* ───────── HUD / 스텝 / 브리핑 ───────── */
function renderHud() {
  byId('hud').innerHTML = `<span class="stat token">⚡ 통찰 ${G.tokens}</span><span class="stat medal">🎖️ 훈장 ${G.medals}</span><span class="stat book2">📖 지식 ${Object.keys(G.codex).length}/${Object.keys(CODEX).length}</span>`;
}
const STEPS = [['단서 수집', 'collect'], ['지목', 'accuse'], ['방어 강화', 'policy'], ['탐지 통찰', 'rule']];
function setStep() {
  const order = ['collect', 'accuse', 'policy', 'rule', 'done'];
  const cur = order.indexOf(stage);
  byId('steps').innerHTML = STEPS.map(([nm, k], i) => { const ci = order.indexOf(k); return `<div class="st${ci === cur ? ' on' : ci < cur ? ' done' : ''}"><span class="n">${ci < cur ? '✓' : i + 1}</span>${nm}</div>`; }).join('');
}
function showPerspective(next) {
  role = next;
  const red = role === 'red';
  const lines = red
    ? [`모의 SSH 서비스에 접근 가능`, `${scenario.account}의 유효한 자격증명이 수락됨`, '인증만 확인하고 접속 출처는 제한하지 않는 정책', '계정에 지정된 일반 운영 권한 — 관리자 권한 부여 기록 없음']
    : ['승인된 작업표와 접속 출처를 대조해 ‘승인 밖 접속’을 찾는다', '성공 로그 2건 중 어느 쪽이 승인된 접속인지 구분이 필요', '감사 기록으로 세션이 한 일(승인 범위)을 확인'];
  byId('records').innerHTML = lines.map(l => `<li>${l}</li>`).join('');
  document.querySelectorAll('#pov button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.role === role)));
}
byId('pov').querySelector('[data-role="red"]').textContent = '창 · 접근';
byId('pov').querySelector('[data-role="blue"]').textContent = '방패 · 관제';
document.querySelectorAll('#pov button').forEach(b => b.addEventListener('click', () => showPerspective(b.dataset.role)));

/* ───────── 하단 패널(단계별) ───────── */
function picks(title, idx, opts, getV, setV) {
  return `<div class="pick"><div class="q"><span class="idx">${idx}</span>${title}</div><div class="opts">` +
    opts.map(o => `<button type="button" class="opt" data-grp="${idx}" data-v="${o.v}" aria-pressed="${getV() === o.v}">${o.t}</button>`).join('') + '</div></div>';
}
function wirePicks(setV) {
  byId('panel').querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => {
    setV(b.dataset.grp, b.dataset.v);
    byId('panel').querySelectorAll(`.opt[data-grp="${b.dataset.grp}"]`).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  }));
}
function renderPanel() {
  const P = byId('panel'); P.hidden = false;
  if (stage === 'collect') {
    const sel = selClue && revealed.has(selClue) ? records.find(r => r.id === selClue) : null;
    P.innerHTML = `<h3>🔎 단서 수집</h3><p class="p">받침대의 <b>잠긴 유물</b>을 눌러 조사하거나, <b>터미널(💻)</b>을 눌러 기록을 뒤지세요. 단서를 많이 모을수록 유리해요.</p>` +
      (sel ? `<div class="clueview" data-type="${sel.type}"><span class="tag">${TYPE_KO[sel.type]}</span><span class="tx">${sel.text}</span></div>` : `<p class="p big">유물을 누르면 여기에서 내용을 확인할 수 있어요.</p>`) +
      `<div class="btnrow"><button class="btn go" id="toAccuse" type="button">지목 단계로 ▶</button></div>`;
    byId('toAccuse').addEventListener('click', () => { stage = 'accuse'; setStep(); renderPanel(); toast('보드의 수정을 눌러 핵심 단서 2개를 지목하세요'); });
  } else if (stage === 'accuse') {
    P.innerHTML = `<h3>⚖️ 사건 지목</h3><p class="p">수법·판정을 고르고, <b>조사실의 수정 2개</b>를 눌러 핵심 단서로 지목하세요.</p>` +
      picks('① 어떻게 들어왔나?', '①', [{ v: 'account', t: '유효한 계정 + 접속 출처 제한 없음' }, { v: 'port', t: 'SSH 포트가 열려 인증 없이 통과' }, { v: 'root', t: '로그인 성공으로 관리자 권한 자동 부여' }], () => cause) +
      picks('② 지금 내릴 판정은?', '②', [{ v: 'normal', t: '정상 작업으로 종결' }, { v: 'suspect', t: '계정 악용 의심 · 추가 조사' }, { v: 'confirmed', t: '로그인 성공 = 침해 확정' }], () => decision) +
      `<p class="tagnote">핵심 단서 <b>${tagged.size} / 2</b> 지목됨</p><div class="btnrow"><button class="btn main" id="submitCase" type="button">⚖️ 사건 종결</button></div><div id="fb"></div>`;
    wirePicks((grp, v) => { if (grp === '①') cause = v; else decision = v; });
    byId('submitCase').addEventListener('click', submitCase);
  } else if (stage === 'policy') {
    P.innerHTML = `<h3>🛡️ 방어 강화 · 재검증</h3><p class="p">같은 의심 접속과 승인 작업에 대해, 고른 정책으로 다시 판정합니다.</p>` +
      picks('막을 접근 정책', '🛡️', [{ v: 'monitor', t: '경보만 기록' }, { v: 'deny', t: '이 계정의 모든 접속 차단' }, { v: 'trusted', t: '등록된 관리 호스트에서만 이 계정 허용' }], () => policy) +
      `<div class="btnrow"><button class="btn main" id="submitPolicy" type="button">두 접속 재검증</button></div><div id="fb"></div>`;
    wirePicks((g, v) => policy = v);
    byId('submitPolicy').addEventListener('click', submitPolicy);
  } else if (stage === 'rule') {
    P.innerHTML = `<h3>📡 탐지 규칙 통찰</h3><p class="p">두 접속 모두 ‘성공 로그’예요. 더 쓸모 있는 탐지 기준은?</p>` +
      picks('탐지 기준', '📡', [{ v: 'all', t: 'SSH 성공 이벤트를 모두 경보' }, { v: 'unexpected', t: '등록 호스트 외 출처에서 성공하면 경보' }], () => rule) +
      `<div id="fb"></div><div class="btnrow"><button class="btn ghost" id="export" type="button">모의 인증 로그 내려받기</button><button class="btn go" id="next" type="button">다음 사건 ▶</button></div>`;
    wirePicks((g, v) => { rule = v; onRule(); });
    byId('export').addEventListener('click', exportLog);
    byId('next').addEventListener('click', () => { sIndex = (sIndex + 1) % scenarios.length; loadScenario(); });
  } else if (stage === 'done') {
    P.innerHTML = `<h3>✅ 사건 종결</h3><p class="p big">이 사건을 마쳤어요. 전리품을 확인하거나 다음 사건으로 넘어가세요.</p><div class="btnrow"><button class="btn go" id="next" type="button">다음 사건 ▶</button></div>`;
    byId('next').addEventListener('click', () => { sIndex = (sIndex + 1) % scenarios.length; loadScenario(); });
  }
}

/* ───────── 판정 + 보상 ───────── */
function submitCase() {
  const fb = byId('fb');
  if (!cause || !decision) { fb.innerHTML = `<div class="feedback bad">수법과 판정을 모두 고르세요.</div>`; return; }
  if (tagged.size !== 2) { fb.innerHTML = `<div class="feedback bad">조사실의 수정 <b>2개</b>를 지목하세요.</div>`; return; }
  const okCause = cause === 'account', okDecision = decision === 'suspect', okEvi = tagged.has('mismatch') && (tagged.has('login') || tagged.has('activity'));
  const score = okCause + okDecision + okEvi;
  const notes = [
    okCause ? '수법 정확: 유효 계정 + 출처 미제한.' : '수법 재검토: 접근·인증·권한은 별개예요. 관리자 권한은 없었어요.',
    okDecision ? '판정 적절: 성공 로그만으론 확정 못 해 추가 조사.' : '판정 재검토: 인증 성공과 침해 확정 사이 근거가 필요해요.',
    okEvi ? '근거 연결: 작업표 불일치 + 의심 접속/감사 기록.' : '근거 재검토: 승인·출처 불일치와 의심 세션 기록을 연결하세요.',
  ];
  if (score < 3) { byId('fb').innerHTML = `<div class="feedback bad"><div class="scorepill">⚡ ${score} / 3</div>${notes.map(n => `<p>${n}</p>`).join('')}</div>`; return; }
  byId('fb').innerHTML = `<div class="feedback good"><div class="scorepill" style="color:${CSS.ok}">🛡️ 3 / 3 · 사건 해결</div>${notes.map(n => `<p>${n}</p>`).join('')}</div>`;
  const drops = [], gold = revealed.size === records.length;
  if (unlockItem(scenario.item)) drops.push({ di: ITEMS[scenario.item].ic, b: ITEMS[scenario.item].nm + ' 획득', s: '증거물 아이템' });
  if (gold && unlockItem('lens')) drops.push({ di: ITEMS.lens.ic, b: ITEMS.lens.nm + ' 획득', s: '모든 단서를 밝혀냈다' });
  if (unlockCodex('lateral')) drops.push({ di: '📖', b: '수사 지식 해금: ' + CODEX.lateral.nm, s: CODEX.lateral.c });
  const tk = (gainToken('case' + sIndex, 1) ? 1 : 0) + (gold && gainToken('gold' + sIndex, 1) ? 1 : 0);
  if (tk) drops.push({ di: '⚡', b: `통찰 토큰 +${tk}`, s: '본 게임에서 1회용 버프로 사용' });
  G.medals += 1;
  drops.push({ di: gold ? '🥇' : '🥈', b: (gold ? '금' : '은') + ' 수사 훈장', s: gold ? '완벽한 수사' : '사건 해결' });
  if (chest) chest.open = 1;
  showReward({ seal: gold ? '🥇' : '🎖️', title: '사건 해결!', sub: gold ? '모든 단서를 밝힌 완벽한 수사예요.' : '의심 접속을 정확히 짚었어요.', drops });
  stage = 'policy'; setStep(); renderPanel();
}
function permits(pol, src) { if (pol === 'deny') return false; if (pol === 'trusted') return src === scenario.trustedHost; return true; }
function submitPolicy() {
  const fb = byId('fb'); if (!policy) { fb.innerHTML = `<div class="feedback bad">정책을 고르세요.</div>`; return; }
  const sus = permits(policy, scenario.otherHost), nrm = permits(policy, scenario.trustedHost), passed = !sus && nrm;
  const result = passed ? '재검증 통과! 의심 접속은 막고 승인 작업은 유지했어요.' : sus ? '경보는 도움되지만 접근을 막지는 못해요.' : '의심 접속과 함께 정상 업무도 막았어요. 범위를 좁히세요.';
  fb.innerHTML = `<div class="feedback ${passed ? 'good' : 'bad'}"><p>변경 후 · 의심 접속 <b>${sus ? '허용' : '거부'}</b> / 승인 작업 <b>${nrm ? '허용' : '거부'}</b></p><p>${result}</p></div>`;
  if (!passed) return;
  const drops = [];
  if (unlockItem('seal')) drops.push({ di: ITEMS.seal.ic, b: ITEMS.seal.nm + ' 획득', s: '방어 강화 성공' });
  if (unlockCodex('source')) drops.push({ di: '📖', b: '수사 지식 해금: ' + CODEX.source.nm, s: CODEX.source.c });
  if (gainToken('policy' + sIndex, 1)) drops.push({ di: '⚡', b: '통찰 토큰 +1', s: '본 게임 버프' });
  if (drops.length) showReward({ seal: '🛡️', title: '방어 강화 완료!', sub: '신뢰 호스트 제한으로 피해를 좁혔어요.', drops });
  stage = 'rule'; setStep(); renderPanel();
}
function onRule() {
  const fb = byId('fb');
  if (rule === 'all') { fb.innerHTML = `<div class="feedback bad">경보 2건 · 의심 접속 1건 + 승인 작업으로 인한 <b>오탐 1건</b>. 소음이 많아요.</div>`; return; }
  fb.innerHTML = `<div class="feedback good">경보 1건 · 조사가 필요한 접속만 떠요. 다만 등록 호스트에서도 악용될 수 있어 <b>작업표·감사 기록</b>을 함께 봐야 해요.</div>`;
  const drops = [];
  if (unlockItem('radar')) drops.push({ di: ITEMS.radar.ic, b: ITEMS.radar.nm + ' 획득', s: '정밀 탐지 기준 선택' });
  if (unlockCodex('rule')) drops.push({ di: '📖', b: '수사 지식 해금: ' + CODEX.rule.nm, s: CODEX.rule.c });
  if (gainToken('rule' + sIndex, 1)) drops.push({ di: '⚡', b: '통찰 토큰 +1', s: '본 게임 버프' });
  if (drops.length) showReward({ seal: '📡', title: '탐지 통찰 획득!', sub: '성공 로그만으론 못 가린다 — 맥락으로 본다.', drops, party: false });
  stage = 'done'; setStep();
}
function exportLog() {
  const text = records.filter(r => r.type === 'auth').map(r => r.text).join('\n') + '\n';
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = `incident-${sIndex + 1}-auth.log`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ───────── 보상 연출 / 전리품 ───────── */
function confetti() {
  const box = byId('confetti'); box.hidden = false; box.innerHTML = '';
  const cols = ['#f2b33d', '#6fd49a', '#4fb3e8', '#e8553f', '#f1ede4'];
  for (let i = 0; i < 46; i++) { const p = document.createElement('i'); p.style.left = Math.random() * 100 + 'vw'; p.style.background = cols[i % cols.length]; p.style.animationDuration = (1.6 + Math.random() * 1.6) + 's'; p.style.animationDelay = (Math.random() * .5) + 's'; box.appendChild(p); }
  setTimeout(() => { box.hidden = true; box.innerHTML = ''; }, 3600);
}
function showReward(o) {
  byId('rewardSeal').textContent = o.seal || '🏅'; byId('rewardTitle').textContent = o.title; byId('rewardSub').textContent = o.sub || '';
  byId('rewardDrops').innerHTML = o.drops.map(d => `<div class="drop"><span class="di">${d.di}</span><span class="dt"><b>${d.b}</b><span>${d.s}</span></span></div>`).join('');
  byId('rewardOverlay').hidden = false; if (o.party !== false) confetti();
  renderHud(); renderTrophy(); persist();
}
byId('rewardClose').addEventListener('click', () => byId('rewardOverlay').hidden = true);
function renderTrophy() {
  byId('insightNote').textContent = G.tokens > 0 ? `통찰 토큰 ${G.tokens}개 — 본 게임 시작 화면에서 1회용 버프로 쓸 수 있어요.` : '아직 통찰 토큰이 없어요.';
  byId('items').innerHTML = Object.entries(ITEMS).map(([id, it]) => `<div class="item${G.items[id] ? '' : ' locked'}"><div class="ic">${G.items[id] ? it.ic : '❔'}</div><div class="nm">${G.items[id] ? it.nm : '미획득'}</div><div class="ds">${it.ds}</div></div>`).join('');
  const got = Object.keys(G.codex);
  byId('codex').innerHTML = got.length ? got.map(id => `<li><b>${CODEX[id].nm}</b><br><span class="c">${CODEX[id].c}</span></li>`).join('') : '<li style="color:var(--muted)">아직 해금한 지식이 없어요.</li>';
}
byId('trophyBtn').addEventListener('click', () => { renderTrophy(); byId('trophyModal').hidden = false; });
byId('trophyX').addEventListener('click', () => byId('trophyModal').hidden = true);

/* ───────── 사건 로드 ───────── */
function clearEvidence() { Object.values(pedestals).forEach(p => scene.remove(p.g)); for (const k in pedestals) delete pedestals[k]; crystals.length = 0; for (let i = pickables.length - 1; i >= 0; i--) { if (pickables[i].userData.pick && pickables[i].userData.pick.kind === 'clue') pickables.splice(i, 1); } }
function loadScenario() {
  scenario = scenarios[sIndex]; records = makeRecords(scenario);
  revealed.clear(); tagged.clear(); selClue = null; stage = 'collect'; cause = decision = policy = rule = '';
  if (chest) chest.open = 0;
  clearEvidence(); buildEvidence();
  byId('caseno').textContent = `CASE #${sIndex + 1} · 모의 사건`;
  byId('case').textContent = `${scenario.account} 계정에서 접속 성공이 두 번 기록됐어요. 정상 출입증을 가진 침입자인지, 유물과 기록을 뒤져 밝혀내세요.`;
  byId('output').textContent = 'help · ls · cat events.log · grep auth · id';
  showPerspective('blue'); updateClueBar(); setStep(); renderHud(); renderTrophy(); renderPanel();
}

/* ───────── 시작 ───────── */
function boot() {
  try { initScene(); } catch (e) { byId('loader').textContent = '3D 장면을 불러오지 못했어요: ' + e.message; return; }
  loadScenario(); animate(); byId('loader').hidden = true;
  window.__inc = { onClue, reveal: revealClue, openTerm, state: () => ({ stage, revealed: [...revealed], tagged: [...tagged], tokens: G.tokens, items: Object.keys(G.items), codex: Object.keys(G.codex), medals: G.medals }) };
}
if (window.THREE) boot(); else addEventListener('load', () => { if (window.THREE) boot(); else byId('loader').textContent = '3D 라이브러리를 불러오지 못했어요.'; });
