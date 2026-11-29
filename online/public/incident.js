'use strict';
/* 창과 방패 — 사건 조사실(게임형 수사 미션 + 보상 시스템)
   교육 내용: 정상 계정으로 들어온 측면 이동, 작업표·출처 대조로 탐지, 신뢰 호스트 제한으로 강화. */

/* ── 아이콘 ── */
const IC = {
  spear:'<path d="M3.5 20.5L16 8"/><path d="M14 5.5L21 3l-2.5 7z"/><path d="M6 16l2 2"/>',
  shield:'<path d="M12 2.8l8 3v6.2c0 5-3.6 8.2-8 9.4-4.4-1.2-8-4.4-8-9.4V5.8z"/>',
  key:'<circle cx="7.5" cy="12" r="4"/><path d="M11.5 12H21M18 12v3.5M21 12v2.5"/>',
  medal:'<circle cx="12" cy="14" r="6"/><path d="M8.5 8.5L6 3h4l2 3 2-3h4l-2.5 5.5"/>',
  book:'<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 19.5V4.5"/>',
  bolt:'<path d="M13 2L4.5 13.5H11L10 22l9-12h-6.5z"/>',
  eye:'<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
};
const svg = (n) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[n] || '') + '</svg>';
const byId = (id) => document.getElementById(id);

/* ── 저장 ── */
const SAVE_KEY = 'ss_incident';
function loadSave() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch (e) { return {}; } }
const G = Object.assign({ items: {}, codex: {}, ach: {}, tokens: 0, medals: 0 }, loadSave());
function persist() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(G));
    localStorage.setItem('ss_insight', String(G.tokens || 0)); // 본 게임이 읽는 통찰 토큰
  } catch (e) {}
}

/* ── 보상 카탈로그 ── */
const ITEMS = {
  lens:  { ic: '🔍', nm: '탐문의 렌즈', ds: '모든 단서를 밝혀냈다' },
  pass1: { ic: '🗝️', nm: '위조 출입증', ds: '사건 1 해결 증거물' },
  pass2: { ic: '📜', nm: '변조된 작업표', ds: '사건 2 해결 증거물' },
  seal:  { ic: '🛡️', nm: '신뢰 호스트 인장', ds: '올바른 접근 정책을 세웠다' },
  radar: { ic: '📡', nm: '탐지 규칙 도면', ds: '쓸모 있는 경보 기준을 골랐다' },
};
const CODEX = {
  lateral: { nm: '정상 계정 측면 이동', c: '유효한 자격증명으로 들어오면 인증은 통과한다 — 인증 성공이 곧 정상은 아니다.' },
  source:  { nm: '출처 기반 접근 제한', c: '등록된 관리 호스트에서만 허용하면 계정이 새도 피해를 좁힌다.' },
  rule:    { nm: '탐지는 작업표·출처와 함께', c: '성공 로그만으론 못 가린다. 승인 작업·출처와 대조해야 한다.' },
};

/* ── 시나리오(교육 내용 유지) ── */
const scenarios = [
  { account: 'ops-backup', item: 'pass1', approvedTime: '09:02', unusualTime: '21:04', trustedHost: '192.0.2.12', otherHost: '198.51.100.24', task: '백업 상태 점검', change: '승인 범위에 없는 서비스 설정 열람' },
  { account: 'ops-release', item: 'pass2', approvedTime: '14:10', unusualTime: '07:43', trustedHost: '192.0.2.33', otherHost: '203.0.113.51', task: '배포 결과 점검', change: '승인 범위에 없는 배포 설정 열람' },
];
const TYPE_KO = { auth: '인증', change: '작업표', audit: '감사' };
let sIndex = 0, scenario, records, role, phase = 'collect';
const revealed = new Set(), tagged = new Set();
let cause = '', decision = '', policy = '', rule = '';

function authLine(time, account, host) {
  return `Nov 29 ${time}:00 training-ssh sshd[1842]: Accepted publickey for ${account} from ${host} port 50812 ssh2`;
}
function makeRecords(c) {
  return [
    { id: 'approved', type: 'auth', text: authLine(c.approvedTime, c.account, c.trustedHost) },
    { id: 'approval', type: 'change', text: `작업표 · ${c.approvedTime} ${c.task} 승인 · 관리 호스트 ${c.trustedHost}` },
    { id: 'login', type: 'auth', text: authLine(c.unusualTime, c.account, c.otherHost) },
    { id: 'mismatch', type: 'change', text: `작업표 · ${c.unusualTime} 승인 작업 없음 · ${c.otherHost}는 등록된 관리 호스트가 아님` },
    { id: 'activity', type: 'audit', text: `감사 기록 · ${c.unusualTime} 접속 세션에서 ${c.change}` },
  ];
}

/* ── 상단 HUD / 전리품 ── */
function renderHud() {
  byId('hud').innerHTML =
    `<span class="stat token">${svg('bolt')} 통찰 ${G.tokens}</span>` +
    `<span class="stat medal">${svg('medal')} 훈장 ${G.medals}</span>` +
    `<span class="stat book">${svg('book')} 지식 ${Object.keys(G.codex).length}/${Object.keys(CODEX).length}</span>`;
}
function renderTrophy() {
  byId('insightNote').textContent = G.tokens > 0 ? `통찰 토큰 ${G.tokens}개 — 본 게임 시작 화면에서 1회용 버프로 쓸 수 있어요.` : '';
  byId('items').innerHTML = Object.entries(ITEMS).map(([id, it]) =>
    `<div class="item${G.items[id] ? '' : ' locked'}"><div class="ic">${G.items[id] ? it.ic : '❔'}</div><div class="nm">${G.items[id] ? it.nm : '미획득'}</div><div class="ds">${it.ds}</div></div>`
  ).join('');
  const got = Object.keys(G.codex);
  byId('codex').innerHTML = got.length
    ? got.map(id => `<li><b>${CODEX[id].nm}</b><br><span class="c">${CODEX[id].c}</span></li>`).join('')
    : '<li style="list-style:none;color:var(--muted)">아직 해금한 지식이 없어요. 사건을 해결해 보세요.</li>';
}

/* ── 보상 지급 + 연출 ── */
function gainToken(key, n) { if (G.ach[key]) return false; G.ach[key] = 1; G.tokens += n; return true; }
function unlockItem(id) { if (G.items[id]) return false; G.items[id] = 1; return true; }
function unlockCodex(id) { if (G.codex[id]) return false; G.codex[id] = 1; return true; }
function confetti() {
  const box = byId('confetti'); box.hidden = false; box.innerHTML = '';
  const cols = ['#f2b33d', '#6fd49a', '#4fb3e8', '#e8553f', '#f1ede4'];
  for (let i = 0; i < 46; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + 'vw';
    p.style.background = cols[i % cols.length];
    p.style.animationDuration = (1.6 + Math.random() * 1.6) + 's';
    p.style.animationDelay = (Math.random() * .5) + 's';
    box.appendChild(p);
  }
  setTimeout(() => { box.hidden = true; box.innerHTML = ''; }, 3600);
}
function showReward(opts) {
  byId('rewardSeal').textContent = opts.seal || '🏅';
  byId('rewardTitle').textContent = opts.title;
  byId('rewardSub').textContent = opts.sub || '';
  byId('rewardDrops').innerHTML = opts.drops.map(d =>
    `<div class="drop"><span class="di">${d.di}</span><span class="dt"><b>${d.b}</b><span>${d.s}</span></span></div>`).join('');
  byId('rewardOverlay').hidden = false;
  if (opts.party !== false) confetti();
  renderHud(); renderTrophy(); persist();
}
byId('rewardClose').addEventListener('click', () => { byId('rewardOverlay').hidden = true; });

/* ── 스텝 인디케이터 ── */
const STEPS = [['intake', '접수'], ['collect', '단서 수집'], ['accuse', '지목'], ['replay', '방어 강화'], ['tools', '탐지 통찰']];
let stepReached = 0;
function setStep(i) {
  stepReached = Math.max(stepReached, i);
  byId('steps').innerHTML = STEPS.map(([, nm], idx) =>
    `<div class="st${idx === i ? ' on' : idx < i ? ' done' : ''}"><span class="n">${idx < i ? '✓' : idx + 1}</span>${nm}</div>`).join('');
}

/* ── 시점(POV) ── */
const POV = {
  red: ['모의 SSH 서비스에 접근 가능', `${''}유효한 자격증명이 수락됨`, '현재 정책: 인증만 확인, 접속 출처는 제한 없음', '부여 권한: 일반 운영 권한. 관리자 권한 부여 기록 없음'],
};
function showPerspective(next) {
  role = next;
  const red = role === 'red';
  byId('perspective').textContent = red ? '창 · 접근 조건과 실제 부여 권한' : '방패 · 관제 기록과 비교 근거';
  const lines = red
    ? [`모의 SSH 서비스에 접근 가능`, `${scenario.account}의 유효한 자격증명이 수락됨`, '인증만 확인하고 접속 출처는 제한하지 않는 정책', '계정에 지정된 일반 운영 권한 — 관리자 권한 부여 기록 없음']
    : ['승인된 작업표와 접속 출처를 대조해 ‘승인 밖 접속’을 찾는다', '성공 로그 2건 중 어느 쪽이 승인된 접속인지 구분이 필요하다', '감사 기록으로 세션이 한 일(승인 범위)을 확인한다'];
  byId('records').innerHTML = lines.map(l => `<li>${l}</li>`).join('');
  document.querySelectorAll('#pov button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.role === role)));
}
byId('pov').querySelector('[data-role="red"]').innerHTML = svg('spear') + '창 · 접근 조건';
byId('pov').querySelector('[data-role="blue"]').innerHTML = svg('shield') + '방패 · 관제 기록';
document.querySelectorAll('#pov button').forEach(b => b.addEventListener('click', () => showPerspective(b.dataset.role)));

/* ── 단서 보드 ── */
function renderBoard() {
  byId('clueCount').textContent = `단서 ${revealed.size} / ${records.length}`;
  byId('clueFill').style.width = (revealed.size / records.length * 100) + '%';
  byId('board').innerHTML = records.map(r => {
    if (!revealed.has(r.id)) return `<button type="button" class="clue locked" data-id="${r.id}"><span class="txt">🔒 미조사 · 눌러서 조사</span></button>`;
    const key = tagged.has(r.id) ? ' key' : '';
    const tg = phase === 'accuse' ? ' taggable' : '';
    const shown = r.text.replace(/^작업표 · /, '').replace(/^감사 기록 · /, '');
    return `<button type="button" class="clue${key}${tg}" data-type="${r.type}" data-id="${r.id}"><span class="tag">${r.type === 'auth' ? svg('key') : r.type === 'audit' ? svg('eye') : svg('book')} ${TYPE_KO[r.type]}</span><span class="txt">${shown}</span></button>`;
  }).join('');
  byId('board').querySelectorAll('.clue').forEach(el => el.addEventListener('click', () => onClue(el.dataset.id)));
  byId('tagHint').innerHTML = `핵심 단서 <b>${tagged.size} / 2</b> 지목됨` + (phase === 'accuse' ? ' · 보드의 단서를 눌러 지목/해제' : '');
}
function revealClue(id, animate) {
  if (revealed.has(id)) return false;
  revealed.add(id); renderBoard();
  if (animate) { const el = byId('board').querySelector(`[data-id="${id}"]`); if (el) { el.classList.add('just'); } }
  return true;
}
function onClue(id) {
  if (!revealed.has(id)) { revealClue(id, true); return; }         // 조사(공개)
  if (phase !== 'accuse') return;
  if (tagged.has(id)) tagged.delete(id);                            // 지목 토글
  else { if (tagged.size >= 2) return; tagged.add(id); }
  renderBoard();
}

/* ── 터미널(조회 → 단서 공개) ── */
function queryDataset(cmd) {
  const lines = records.map(r => `[${TYPE_KO[r.type]}] ${r.text}`);
  if (cmd === 'help') return '명령: ls · cat events.log · grep <검색어> · id\n팁: grep으로 찾은 기록은 자동으로 단서가 공개돼요.';
  if (cmd === 'ls') return 'events.log  worktable.csv  audit.log';
  if (cmd === 'id') return `account=${scenario.account} role=operator elevation=none (모의 결과) — 관리자 권한 없음`;
  if (cmd === 'cat events.log') { records.forEach(r => revealClue(r.id, false)); return lines.join('\n'); }
  const m = /^grep\s+(.+)$/i.exec(cmd);
  if (m) {
    const q = m[1].toLowerCase();
    const hit = records.filter(r => r.text.toLowerCase().includes(q) || TYPE_KO[r.type].includes(m[1]));
    hit.forEach(r => revealClue(r.id, true));
    return hit.length ? hit.map(r => `[${TYPE_KO[r.type]}] ${r.text}`).join('\n') : '일치하는 기록이 없습니다.';
  }
  return '지원하지 않는 명령이에요. help로 확인하세요.';
}
byId('query').addEventListener('submit', e => {
  e.preventDefault();
  byId('output').textContent = queryDataset(byId('command').value.trim());
  byId('command').value = '';
});

/* ── 선택지(지목/정책/규칙) ── */
function renderPicks(host, title, idx, opts, getVal, setVal) {
  byId(host).innerHTML =
    `<div class="q"><span class="idx">${idx}</span>${title}</div><div class="opts">` +
    opts.map(o => `<button type="button" class="opt" data-v="${o.v}" aria-pressed="${getVal() === o.v}">${o.t}</button>`).join('') + '</div>';
  byId(host).querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => {
    setVal(b.dataset.v);
    byId(host).querySelectorAll('.opt').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  }));
}
function renderAccusePicks() {
  renderPicks('pickCause', '① 어떻게 들어왔나? (수법)', '①', [
    { v: 'account', t: '유효한 계정 + 접속 출처 제한이 없었다' },
    { v: 'port', t: 'SSH 포트가 열려 인증 없이 통과했다' },
    { v: 'root', t: '로그인 성공으로 관리자 권한이 자동 부여됐다' },
  ], () => cause, v => cause = v);
  renderPicks('pickDecision', '② 지금 내릴 판정은?', '②', [
    { v: 'normal', t: '정상 작업으로 종결' },
    { v: 'suspect', t: '계정 악용 의심 · 추가 조사' },
    { v: 'confirmed', t: '로그인 성공 = 침해 확정' },
  ], () => decision, v => decision = v);
}

/* ── 단계 전환 ── */
byId('startCase').addEventListener('click', () => {
  byId('intake').hidden = true; byId('collect').hidden = false; setStep(1);
  byId('collect').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
byId('toAccuse').addEventListener('click', () => {
  phase = 'accuse'; renderBoard(); renderAccusePicks();
  byId('accuse').hidden = false; setStep(2);
  byId('accuse').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

/* ── 사건 종결(판정 + 보상) ── */
byId('submitCase').addEventListener('click', () => {
  const fb = byId('assessment'); fb.hidden = false;
  if (!cause || !decision) { fb.className = 'feedback bad'; fb.innerHTML = '수법과 판정을 모두 고르세요.'; return; }
  if (tagged.size !== 2) { fb.className = 'feedback bad'; fb.innerHTML = '보드에서 <b>핵심 단서 2개</b>를 지목하세요.'; return; }
  const okCause = cause === 'account';
  const okDecision = decision === 'suspect';
  const okEvi = tagged.has('mismatch') && (tagged.has('login') || tagged.has('activity'));
  const score = (okCause ? 1 : 0) + (okDecision ? 1 : 0) + (okEvi ? 1 : 0);
  const notes = [
    okCause ? '수법 정확: 유효 계정 + 출처 미제한.' : '수법 재검토: 접근 가능·인증·권한은 별개예요. 관리자 권한은 없었어요.',
    okDecision ? '판정 적절: 성공 로그만으론 확정 못 해 추가 조사.' : '판정 재검토: 인증 성공과 침해 확정 사이 근거가 필요해요.',
    okEvi ? '근거 연결: 작업표 불일치 + 의심 접속/감사 기록.' : '근거 재검토: 승인·출처 불일치와 의심 세션 기록을 연결하세요.',
  ];
  if (score < 3) {
    fb.className = 'feedback bad';
    fb.innerHTML = `<div class="scorepill">${svg('bolt')} ${score} / 3</div>` + notes.map(n => `<p>${n}</p>`).join('');
    return;
  }
  // 해결!
  fb.className = 'feedback good';
  fb.innerHTML = `<div class="scorepill" style="color:var(--ok)">${svg('shield')} 3 / 3 · 사건 해결</div>` + notes.map(n => `<p>${n}</p>`).join('');
  const drops = [];
  const allClues = revealed.size === records.length;
  const gold = allClues;
  if (unlockItem(scenario.item)) drops.push({ di: ITEMS[scenario.item].ic, b: ITEMS[scenario.item].nm + ' 획득', s: '증거물 아이템' });
  if (gold && unlockItem('lens')) drops.push({ di: ITEMS.lens.ic, b: ITEMS.lens.nm + ' 획득', s: '모든 단서를 밝혀냈다' });
  if (unlockCodex('lateral')) drops.push({ di: '📖', b: '수사 지식 해금: ' + CODEX.lateral.nm, s: CODEX.lateral.c });
  const t = (gainToken('case' + sIndex, 1) ? 1 : 0) + (gold && gainToken('gold' + sIndex, 1) ? 1 : 0);
  if (t) drops.push({ di: '⚡', b: `통찰 토큰 +${t}`, s: '본 게임에서 1회용 버프로 사용' });
  G.medals += 1;
  drops.push({ di: gold ? '🥇' : '🥈', b: (gold ? '금' : '은') + ' 수사 훈장', s: gold ? '완벽한 수사' : '사건 해결' });
  showReward({ seal: gold ? '🥇' : '🎖️', title: '사건 해결!', sub: gold ? '모든 단서를 밝힌 완벽한 수사예요.' : '의심 접속을 정확히 짚었어요.', drops });
  byId('replay').hidden = false; setStep(3);
  renderPicks('pickPolicy', '막을 접근 정책을 고르세요', '🛡️', [
    { v: 'monitor', t: '경보만 기록' },
    { v: 'deny', t: '이 계정의 모든 접속 차단' },
    { v: 'trusted', t: '등록된 관리 호스트에서만 이 계정 허용' },
  ], () => policy, v => policy = v);
});

/* ── 방어 강화 재검증 ── */
function permits(pol, source) { if (pol === 'deny') return false; if (pol === 'trusted') return source === scenario.trustedHost; return true; }
byId('submitPolicy').addEventListener('click', () => {
  const fb = byId('outcome'); fb.hidden = false;
  if (!policy) { fb.className = 'feedback bad'; fb.innerHTML = '정책을 고르세요.'; return; }
  const suspicious = permits(policy, scenario.otherHost), normal = permits(policy, scenario.trustedHost);
  const passed = !suspicious && normal;
  const result = passed ? '재검증 통과! 의심 접속은 막고 승인 작업은 유지했어요.'
    : suspicious ? '경보는 조사에 도움이 되지만 접근을 막지는 못해요.' : '의심 접속과 함께 정상 업무도 막았어요. 범위를 좁히세요.';
  fb.className = 'feedback ' + (passed ? 'good' : 'bad');
  fb.innerHTML = `<p>변경 후 · 의심 접속 <b>${suspicious ? '허용' : '거부'}</b> / 승인 작업 <b>${normal ? '허용' : '거부'}</b></p><p>${result}</p>`;
  if (!passed) return;
  const drops = [];
  if (unlockItem('seal')) drops.push({ di: ITEMS.seal.ic, b: ITEMS.seal.nm + ' 획득', s: '방어 강화 성공' });
  if (unlockCodex('source')) drops.push({ di: '📖', b: '수사 지식 해금: ' + CODEX.source.nm, s: CODEX.source.c });
  if (gainToken('policy' + sIndex, 1)) drops.push({ di: '⚡', b: '통찰 토큰 +1', s: '본 게임 버프' });
  if (drops.length) showReward({ seal: '🛡️', title: '방어 강화 완료!', sub: '신뢰 호스트 제한으로 피해를 좁혔어요.', drops });
  byId('tools').hidden = false; setStep(4);
  byId('ruleResult').hidden = true;
  renderPicks('pickRule', '더 쓸모 있는 탐지 기준은?', '📡', [
    { v: 'all', t: 'SSH 성공 이벤트를 모두 경보' },
    { v: 'unexpected', t: '등록 호스트 외 출처에서 성공하면 경보' },
  ], () => rule, v => { rule = v; onRule(); });
});

/* ── 탐지 규칙 통찰(보너스) ── */
function onRule() {
  const fb = byId('ruleResult'); fb.hidden = false;
  if (rule === 'all') {
    fb.className = 'feedback bad';
    fb.innerHTML = '경보 2건 · 의심 접속 1건 + 승인 작업으로 인한 <b>오탐 1건</b>. 소음이 많아요.';
    return;
  }
  fb.className = 'feedback good';
  fb.innerHTML = '경보 1건 · 조사가 필요한 접속만 떠요. 다만 등록 호스트에서도 계정이 악용될 수 있어 <b>작업표·감사 기록</b>을 함께 봐야 해요.';
  const drops = [];
  if (unlockItem('radar')) drops.push({ di: ITEMS.radar.ic, b: ITEMS.radar.nm + ' 획득', s: '정밀 탐지 기준 선택' });
  if (unlockCodex('rule')) drops.push({ di: '📖', b: '수사 지식 해금: ' + CODEX.rule.nm, s: CODEX.rule.c });
  if (gainToken('rule' + sIndex, 1)) drops.push({ di: '⚡', b: '통찰 토큰 +1', s: '본 게임 버프' });
  if (drops.length) showReward({ seal: '📡', title: '탐지 통찰 획득!', sub: '성공 로그만으론 못 가린다 — 맥락으로 본다.', drops, party: false });
}

/* ── 로그 다운로드 / 다음 사건 ── */
byId('export').addEventListener('click', () => {
  const text = records.filter(r => r.type === 'auth').map(r => r.text).join('\n') + '\n';
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = `incident-${sIndex + 1}-auth.log`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
byId('next').addEventListener('click', () => { sIndex = (sIndex + 1) % scenarios.length; loadScenario(); byId('intake').scrollIntoView({ behavior: 'smooth' }); });

/* ── 사건 로드 ── */
function loadScenario() {
  scenario = scenarios[sIndex];
  records = makeRecords(scenario);
  revealed.clear(); tagged.clear(); phase = 'collect';
  cause = decision = policy = rule = '';
  byId('caseno').textContent = `CASE #${sIndex + 1} · 모의 사건`;
  byId('case').textContent = `${scenario.account} 계정에서 접속 성공이 두 번 기록됐어요. 정상 출입증을 가진 침입자인지, 기록을 뒤져 밝혀내세요.`;
  byId('intake').hidden = false;
  byId('collect').hidden = true; byId('accuse').hidden = true; byId('replay').hidden = true; byId('tools').hidden = true;
  byId('assessment').hidden = true; byId('outcome').hidden = true; byId('ruleResult').hidden = true;
  byId('output').textContent = 'help · ls · cat events.log · grep auth · id';
  showPerspective('blue');
  renderBoard();
  setStep(0); stepReached = 0;
  renderHud(); renderTrophy();
}
loadScenario();
