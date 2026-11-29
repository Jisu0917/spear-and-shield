'use strict';

const scenarios = [
  { account: 'ops-backup', approvedTime: '09:02', unusualTime: '21:04', trustedHost: '192.0.2.12', otherHost: '198.51.100.24', task: '백업 상태 점검', change: '승인 범위에 없는 서비스 설정 열람' },
  { account: 'ops-release', approvedTime: '14:10', unusualTime: '07:43', trustedHost: '192.0.2.33', otherHost: '203.0.113.51', task: '배포 결과 점검', change: '승인 범위에 없는 배포 설정 열람' },
];

const byId = id => document.getElementById(id);
const roleButtons = [...document.querySelectorAll('[data-role]')];
const preferredRole = new URLSearchParams(location.search).get('role') === 'red' ? 'red' : 'blue';
let scenarioIndex = 0;
let scenario;
let records;
let role;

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

function showPerspective(nextRole) {
  role = nextRole;
  const red = role === 'red';
  byId('perspective').textContent = red ? '접근 조건과 실제 부여 권한' : '관제 기록과 비교 근거';
  const lines = red ? [
    `대상 서비스 · 모의 SSH 서비스에 접근 가능`,
    `인증 결과 · ${scenario.account}의 유효한 자격증명이 수락됨`,
    '현재 정책 · 계정 인증은 확인하지만 접속 출처는 제한하지 않음',
    '부여 권한 · 계정에 지정된 일반 운영 권한. 관리자 권한 부여 기록 없음',
  ] : records.map(record => `[${record.type}] ${record.text}`);
  byId('records').replaceChildren(...lines.map(line => {
    const li = document.createElement('li');
    li.textContent = line;
    return li;
  }));
  roleButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.role === role)));
}

function loadScenario() {
  scenario = scenarios[scenarioIndex];
  records = makeRecords(scenario);
  byId('case').textContent = `사건 ${scenarioIndex + 1} · ${scenario.account} 계정에서 두 번의 접속 성공이 기록됐습니다. 접근 조건과 관제 증거를 확인하고 대응 범위를 정하세요.`;
  byId('judgment').reset();
  byId('policy-form').reset();
  byId('query').reset();
  byId('output').textContent = 'help · ls · cat events.log · grep auth';
  byId('assessment').textContent = '';
  byId('outcome').textContent = '';
  byId('replay').hidden = true;
  byId('tools').hidden = true;
  byId('rule').value = 'all';
  showRuleResult();
  const evidenceOrder = scenarioIndex === 0 ? [0, 3, 1, 2, 4] : [4, 2, 1, 0, 3];
  byId('evidence').replaceChildren(...evidenceOrder.map(index => {
    const record = records[index];
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = record.id;
    label.append(input, ` [${record.type}] ${record.text}`);
    return label;
  }));
  showPerspective(preferredRole);
}

function queryDataset(command) {
  const lines = records.map(record => `[${record.type}] ${record.text}`);
  if (command === 'help') return 'ls — 자료 목록\ncat events.log — 전체 기록\ngrep <검색어> — 기록 필터링\nid — 모의 계정 권한 확인';
  if (command === 'ls') return 'events.log';
  if (command === 'id') return `account=${scenario.account} role=operator elevation=none (모의 결과)`;
  if (command === 'cat events.log') return lines.join('\n');
  const filter = /^grep\s+(.+)$/i.exec(command);
  if (filter) return lines.filter(line => line.toLowerCase().includes(filter[1].toLowerCase())).join('\n') || '일치하는 기록이 없습니다.';
  return '지원하지 않는 명령입니다. help로 사용 가능한 조회 명령을 확인하세요.';
}

byId('query').addEventListener('submit', event => {
  event.preventDefault();
  byId('output').textContent = queryDataset(byId('command').value.trim());
});

byId('judgment').addEventListener('submit', event => {
  event.preventDefault();
  const picked = [...document.querySelectorAll('#evidence input:checked')].map(input => input.value);
  byId('replay').hidden = true;
  byId('tools').hidden = true;
  byId('policy-form').reset();
  byId('outcome').textContent = '';
  if (picked.length !== 2) {
    byId('assessment').textContent = '근거를 정확히 두 건 선택하세요.';
    return;
  }
  const cause = byId('cause').value === 'account';
  const decision = byId('decision').value === 'suspect';
  const evidence = picked.includes('mismatch') && picked.some(id => id === 'login' || id === 'activity');
  const score = Number(cause) + Number(decision) + Number(evidence);
  const feedback = [
    cause ? '접근 조건을 확인했습니다.' : '접근 가능 여부, 인증, 부여된 권한을 따로 확인하세요.',
    decision ? '추가 조사 판단이 적절합니다.' : '인증 성공과 침해 확정 사이에 어떤 근거가 필요한지 확인하세요.',
    evidence ? '작업표와 접속 또는 감사 기록을 연결했습니다.' : '의심 세션의 기록과 승인·출처의 불일치를 연결해 보세요.',
  ];
  byId('assessment').textContent = `${score}/3점 · ${feedback.join(' ')}`;
  byId('replay').hidden = score !== 3;
});

function permits(policy, source) {
  if (policy === 'deny') return false;
  if (policy === 'trusted') return source === scenario.trustedHost;
  return true;
}

byId('policy-form').addEventListener('submit', event => {
  event.preventDefault();
  const policy = byId('policy').value;
  const suspicious = permits(policy, scenario.otherHost);
  const normal = permits(policy, scenario.trustedHost);
  const passed = !suspicious && normal;
  const before = '변경 전 · 의심 접속 허용 / 승인 작업 허용';
  const after = `변경 후 · 의심 접속 ${suspicious ? '허용' : '거부'} / 승인 작업 ${normal ? '허용' : '거부'}`;
  const result = passed ? '재검증 통과. 의심 접속을 막으면서 승인된 작업을 유지했습니다.'
    : suspicious ? '경보는 조사에 도움이 되지만 접근을 제한하지 않습니다.' : '의심 접속과 함께 정상 업무도 차단했습니다. 차단 범위를 조정하세요.';
  byId('outcome').replaceChildren(...[before, after, result].map(line => {
    const p = document.createElement('p');
    p.textContent = line;
    return p;
  }));
  byId('tools').hidden = !passed;
});

function showRuleResult() {
  const matchesApproved = byId('rule').value === 'all';
  byId('rule-result').textContent = matchesApproved
    ? '경보 2건 · 추가 조사가 필요한 접속 1건, 승인된 작업으로 인한 오탐 1건.'
    : '경보 1건 · 추가 조사가 필요한 접속만 표시됩니다. 등록된 호스트에서도 계정이 악용될 수 있어 작업표와 감사 기록을 함께 확인해야 합니다.';
}
byId('rule').addEventListener('change', showRuleResult);

byId('export').addEventListener('click', () => {
  const text = records.filter(record => record.type === 'auth').map(record => record.text).join('\n') + '\n';
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `incident-${scenarioIndex + 1}-auth.log`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

byId('next').addEventListener('click', () => {
  scenarioIndex = (scenarioIndex + 1) % scenarios.length;
  loadScenario();
  byId('briefing').scrollIntoView();
  byId('briefing').tabIndex = -1;
  byId('briefing').focus();
});

roleButtons.forEach(button => button.addEventListener('click', () => showPerspective(button.dataset.role)));
loadScenario();
