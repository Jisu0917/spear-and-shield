(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const rewards = window.IncidentRewards;
  const cases = [
    { id: 'sentry', name: '외성문 야간 접속', account: 'ops-backup', approved: '09:02', suspect: '21:04', trusted: '192.0.2.12', unknown: '198.51.100.24', task: '백업 상태 점검', audit: '승인 범위 밖 서비스 설정 열람' },
    { id: 'sentinel', name: '내성문 배포 계정', account: 'ops-release', approved: '14:10', suspect: '07:43', trusted: '192.0.2.33', unknown: '203.0.113.51', task: '배포 결과 점검', audit: '승인 범위 밖 배포 설정 열람' },
  ];
  const stages = ['창 · 정찰', '방패 · 증거 조합', '재검증 · 전리품'];
  let mission = cases[0];
  let stage = 0;
  let selected = new Set();
  let feedback = '';
  let cleared = false;

  function auth(time, address) {
    return 'Nov 29 ' + time + ':00 keep-ssh sshd[1842]: Accepted publickey for ' + mission.account + ' from ' + address + ' port 50812 ssh2';
  }
  function evidence() {
    const entries = {
      approved: ['정상 접속', auth(mission.approved, mission.trusted)],
      login: ['인증 기록', auth(mission.suspect, mission.unknown)],
      schedule: ['당직 작업표', mission.approved + ' ' + mission.task + ' 승인. ' + mission.suspect + ' 승인 작업 없음. ' + mission.unknown + '는 미등록 출처.'],
      audit: ['세션 감사', mission.suspect + ' · ' + mission.audit],
      availability: ['서비스 상태', '성문 서비스 정상. 등록된 관리 호스트 ' + mission.trusted + '.'],
    };
    const order = mission.id === 'sentry' ? ['approved', 'schedule', 'login', 'availability', 'audit'] : ['audit', 'approved', 'availability', 'login', 'schedule'];
    return order.map(id => ({ id, title: entries[id][0], text: entries[id][1] }));
  }
  function card(title, description, color = '') {
    return '<div class="card ' + color + '"><strong>' + title + '</strong><span>' + description + '</span></div>';
  }
  function action(id, label, primary = false) {
    return '<button type="button" data-action="' + id + '"' + (primary ? ' class="primary"' : '') + '>' + label + '</button>';
  }
  function recon() {
    return '<h3 class="stage-title">어떤 조건이 성문을 열었나요?</h3><div class="cards">'
      + card('성문 상태', '모의 SSH 서비스 응답', 'red')
      + card('인증 결과', mission.account + ' 계정의 유효한 인증 정보가 수락됨', 'red')
      + card('접근 정책', '출처 제한 없음 · 일반 운영 권한만 부여', 'red')
      + '</div><div class="actions">'
      + action('cause-port', '열려 있는 서비스라 인증을 건너뛰었다')
      + action('cause-account', '유효한 계정이었고 출처 제한이 없었다')
      + action('cause-root', '인증 성공으로 관리자 권한을 얻었다') + '</div>';
  }
  function investigate() {
    return '<h3 class="stage-title">관제 기록 두 건을 조합하세요</h3><p>의심 접속과 승인 기록을 비교해 판정을 내려보세요. 선택한 증거는 <b id="selected-count">'
      + selected.size + '/2</b>개입니다.</p><div class="cards evidence">'
      + evidence().map(record => '<button type="button" class="card" data-evidence="' + record.id + '" aria-pressed="'
        + selected.has(record.id) + '"><strong>' + record.title + '</strong><span>' + record.text + '</span></button>').join('')
      + '</div><details><summary>모의 로그 터미널</summary><p><code>help</code>로 조회 명령을 확인하세요.</p>'
      + '<form id="query" class="actions"><input id="command" aria-label="조회 명령" maxlength="100" placeholder="grep 인증" autocomplete="off" required><button>조회</button></form>'
      + '<pre id="output" role="status">help · ls · cat events.log · grep 인증 · id</pre></details><div class="actions">'
      + action('judge-normal', '정상으로 종결') + action('judge-suspect', '계정 악용 의심 · 추가 조사', true)
      + action('judge-confirmed', '침해 확정') + '</div>';
  }
  function replay() {
    return '<h3 class="stage-title">성문 정책을 바꿔 두 접속을 재생하세요</h3>'
      + '<p>변경 전에는 의심 접속과 승인된 작업이 모두 허용됐습니다.</p><div class="cards">'
      + card('의심 접속', mission.suspect + ' · ' + mission.unknown, 'red')
      + card('승인된 작업', mission.approved + ' · ' + mission.trusted)
      + '</div><div class="actions">' + action('policy-monitor', '경보만 기록') + action('policy-deny', '계정 전체 차단')
      + action('policy-trusted', '등록된 호스트만 허용') + '</div><div id="policy-result" role="status"></div>'
      + '<div id="claim-row" class="actions" hidden>' + action('claim', '전리품 상자 열기', true) + '</div>';
  }
  function victory() {
    return '<h3 class="stage-title">임무 완료 · ' + rewards.items[mission.id].name + ' 획득</h3>'
      + '<p>의심 접속은 거부됐고 승인된 작업은 계속됩니다.</p><div class="actions">'
      + action('equip-reward', '획득한 인장 장착', true) + '<a href="/">대전으로 돌아가기 →</a></div>'
      + '<details><summary>Wazuh 실습 · 로그 내보내기</summary>'
      + '<p>두 SSH 성공 로그를 <code>/var/ossec/bin/wazuh-logtest</code>로 확인해 보세요. 성공 경보를 모두 수집하면 정상 업무도 함께 탐지되므로 작업표와 출처를 비교하세요.</p>'
      + '<p><a href="https://documentation.wazuh.com/current/user-manual/ruleset/testing.html">Wazuh 공식 규칙 테스트 가이드</a></p>'
      + action('export', '인증 로그 다운로드') + '</details>';
  }
  const field=$('field');
  let token=0,ready=false,found=new Set();
  function sendStation(){
    if(ready)field.contentWindow.postMessage({type:'mission-station',index:stage,token,mission:mission.id},location.origin);
  }
  function travel(){
    token++;found.clear();
    $('travel').hidden=cleared;
    $('stage-content').hidden=!cleared;
    $('objective').textContent=['외성문 · 금빛 열쇠 표식 조사','성 안의 세 표식을 찾아 기록을 수집하세요 · 0/3','보급 지점 · 성문 복구'][stage];
    if(!cleared)sendStation();
  }
  window.addEventListener('message',event=>{
    if(event.origin!==location.origin||event.source!==field.contentWindow)return;
    if(event.data?.type==='mission-ready'){ready=true;$('walk').disabled=false;sendStation();}
    if(event.data?.token===token&&event.data.type==='mission-evidence'){
      found.add(event.data.id);
      $('objective').textContent=({login:'인증 기록',schedule:'당직 작업표',audit:'세션 감사'})[event.data.id]+' 확보 · '+found.size+'/3';
    }
    if(event.data?.token===token&&event.data.type==='mission-loot'){
      $('travel').hidden=true;$('stage-content').hidden=false;
      $('claim-row').hidden=false;$('claim-row').querySelector('button').click();
    }
    if(event.data?.type==='mission-arrived'&&event.data.token===token){
      $('travel').hidden=true;$('stage-content').hidden=false;
      $('stage-content').querySelector('button')?.focus();
    }
  });
  $('walk').onclick=()=>field.contentWindow.postMessage({type:'mission-walk',token},location.origin);
  $('open-inventory').onclick=()=>{$('inventory').hidden=false;$('close-inventory').focus();};
  $('close-inventory').onclick=()=>{$('inventory').hidden=true;$('open-inventory').focus();};
  field.src='/?investigation=1';
  function render() {
    const saved = rewards.read();
    $('missions').innerHTML = cases.map(item => '<button type="button" data-mission="' + item.id
      + '" aria-pressed="' + (item === mission) + '">' + (saved.owned.includes(item.id) ? '✓ ' : '') + item.name + '</button>').join('');
    $('mission-title').textContent = mission.name;
    $('brief').textContent = '성문에 ' + mission.account + ' 계정으로 두 번 접속했습니다. 기록을 대조해 업무를 유지하며 성문을 방어하세요.';
    $('status').textContent = cleared ? '임무 완료' : '보상 · ' + rewards.items[mission.id].name;
    $('steps').innerHTML = stages.map((name, index) => '<li' + (cleared || index < stage ? ' class="done"' :
      index === stage ? ' aria-current="step"' : '') + '>' + (index + 1) + '. ' + name + '</li>').join('');
    $('stage-content').innerHTML = cleared ? victory() : [recon, investigate, replay][stage]();
    $('feedback').textContent = feedback;
    renderInventory();
    travel();
  }
  function renderInventory() {
    const state = rewards.read();
    $('owned-count').textContent = state.owned.length + '/' + cases.length;
    $('items').innerHTML = cases.map(({ id }) => {
      const item = rewards.items[id];
      const owned = state.owned.includes(id);
      const active = state.equipped === id;
      return '<article class="card item" style="--loot:' + item.color + '"><h3>◆ ' + item.name + '</h3><p>'
        + (active ? '장착 중' : owned ? '보유 중' : '임무 완료로 해금') + '</p>'
        + (owned ? '<button type="button" data-equip="' + (active ? 'none' : id) + '">' + (active ? '장착 해제' : '장착') + '</button>' : '') + '</article>';
    }).join('');
  }
  function message(value) {
    feedback = value;
    $('feedback').textContent = value;
  }
  function advance() {
    stage += 1;
    feedback = '';
    render();
    const heading = $('stage-content').querySelector('h3');
    heading.tabIndex = -1;
    heading.focus();
  }
  function chooseEvidence(button) {
    const id = button.dataset.evidence;
    if (selected.has(id)) selected.delete(id);
    else if (selected.size === 2) {
      message('증거판이 가득 찼어요. 선택한 카드 하나를 눌러 해제하세요.');
      return;
    } else selected.add(id);
    button.setAttribute('aria-pressed', String(selected.has(id)));
    $('selected-count').textContent = selected.size + '/2';
    message('');
  }
  function evaluateEvidence(decision) {
    if (selected.size !== 2) return '두 기록을 선택하세요.';
    if (decision !== 'suspect') return '접속 성공만으로 정상이나 침해 확정을 판단하기 어렵습니다.';
    if (!selected.has('schedule') || (!selected.has('login') && !selected.has('audit'))) return '의심 세션을 보여주는 기록과 승인 작업의 불일치를 함께 선택하세요.';
    return '';
  }
  function permits(policy, source, trusted) {
    return policy === 'monitor' || (policy === 'trusted' && source === trusted);
  }
  function applyPolicy(policy) {
    const suspicionAllowed = permits(policy, mission.unknown, mission.trusted);
    const approvedAllowed = permits(policy, mission.trusted, mission.trusted);
    const passed = !suspicionAllowed && approvedAllowed;
    $('policy-result').textContent = '의심 접속 ' + (suspicionAllowed ? '허용' : '거부') + ' · 승인 작업 '
      + (approvedAllowed ? '허용' : '거부') + '. ' + (passed ? '재검증 성공. 전리품 상자가 열렸습니다.'
        : suspicionAllowed ? '탐지와 접근 제한은 별개입니다.' : '정상 업무가 중단됐습니다. 차단 범위를 조정하세요.');
    if(passed){
      $('stage-content').hidden=true;$('travel').hidden=false;
      $('objective').textContent='성문 복구 성공 · 금빛 보급 상자를 열어 인장을 획득하세요';
      field.contentWindow.postMessage({type:'mission-treasure',token},location.origin);
    }
  }
  function equip(id) {
    const ok = rewards.equip(id);
    renderInventory();
    $('loot-feedback').textContent = ok ? (id ? rewards.items[id].name + '을 장착했습니다.' : '인장을 장착 해제했습니다.')
      : '장착 상태를 저장할 수 없습니다. 브라우저 저장소 사용을 확인하세요.';
  }
  function downloadLogs() {
    const data = auth(mission.approved, mission.trusted) + '\n' + auth(mission.suspect, mission.unknown) + '\n';
    const url = URL.createObjectURL(new Blob([data], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = mission.id + '-auth.log';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function query(command) {
    const lines = evidence().map(record => '[' + record.title + '] ' + record.text);
    if (command === 'help') return 'ls — 목록\ncat events.log — 전체 기록\ngrep <검색어> — 기록 필터링\nid — 모의 계정 권한';
    if (command === 'ls') return 'events.log';
    if (command === 'id') return 'account=' + mission.account + ' role=operator elevation=none (모의 결과)';
    if (command === 'cat events.log') return lines.join('\n');
    const match = /^grep\s+(.+)$/i.exec(command);
    if (match) return lines.filter(line => line.toLowerCase().includes(match[1].toLowerCase())).join('\n') || '일치하는 기록이 없습니다.';
    return '지원하지 않는 조회입니다. help로 명령 목록을 확인하세요.';
  }
  $('missions').addEventListener('click', event => {
    const id = event.target.closest('[data-mission]')?.dataset.mission;
    if (!id || id === mission.id) return;
    mission = cases.find(item => item.id === id);
    stage = 0;
    selected.clear();
    cleared = false;
    feedback = '';
    render();
    $('missions').querySelector('[aria-pressed=true]').focus();
  });
  $('stage-content').addEventListener('click', event => {
    const evidenceButton = event.target.closest('[data-evidence]');
    if (evidenceButton) return chooseEvidence(evidenceButton);
    const id = event.target.closest('[data-action]')?.dataset.action;
    if (!id) return;
    if (id === 'cause-account') advance();
    else if (id.startsWith('cause-')) message('서비스 접속 가능 여부, 인증 성공, 권한 부여는 각각 다른 단서입니다.');
    else if (id.startsWith('judge-')) {
      const issue = evaluateEvidence(id.slice(6));
      if (issue) message(issue);
      else advance();
    } else if (id.startsWith('policy-')) applyPolicy(id.slice(7));
    else if (id === 'claim' && !$('claim-row').hidden) {
      if (!rewards.unlock(mission.id)) return message('전리품을 저장하지 못했습니다. 브라우저 저장소를 확인한 뒤 다시 시도하세요.');
      cleared = true;
      feedback = '';
      render();
      $('stage-content').querySelector('button').focus();
    } else if (id === 'equip-reward') equip(mission.id);
    else if (id === 'export') downloadLogs();
  });
  $('stage-content').addEventListener('submit', event => {
    if (event.target.id !== 'query') return;
    event.preventDefault();
    $('output').textContent = query($('command').value.trim());
  });
  $('items').addEventListener('click', event => {
    const id = event.target.closest('[data-equip]')?.dataset.equip;
    if (id) equip(id === 'none' ? null : id);
  });
  render();
})();
