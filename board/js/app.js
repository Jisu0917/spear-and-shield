// 방패 상황판 · 화면.
// 실제 상황판(위)과 합성 상황판(재생 실험실)을 같은 renderPanel이 그린다 — 실패 표시를 따로 꾸미지 않는다.
import { applyTransportResult, classifyTransport, comparisonFor, resetState, retryAfterSeconds, summarize } from './core.mjs';
import { BROWSER_SOURCE, normalizeKev } from './kev.mjs';
import { fixtureRequest, httpGetText, requestWithDeadline } from './transport.mjs';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('data-')) node.setAttribute(k, v);
    else if (k in node) node[k] = v; else node.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null) node.append(kid);
  return node;
}
function svg(tag, attrs = {}, ...kids) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) node.setAttribute(k, v);
  node.append(...kids);
  return node;
}

// ── 표시 형식 ──
const numFmt = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });
const fmtNum = (n) => numFmt.format(n);
function fmtKst(iso) {
  if (!iso) return '원천이 알려 주지 않음';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second} KST`;
}
const TZ_LABEL = 'Asia/Seoul (KST, UTC+9)';

// 실패 유형별 설명과 다음 행동. 방패의 말투로 적는다.
const FAILS = {
  timeout: { name: '응답 지연', badge: 'TIMEOUT', what: '원천이 제한시간 안에 답하지 않았습니다.', next: '원천이 느린 것일 수 있습니다. 잠시 뒤 다시 시도하세요.' },
  auth: { name: '원천의 거절 (401/403)', badge: 'DENIED', what: '외부 원천이 요청을 거절했습니다. 이 상황판의 로그인과는 관계가 없습니다.', next: '원천의 접근 정책이 바뀌었는지 확인해야 합니다. 다시 시도해도 같으면 다른 공식 경로로 조회합니다.' },
  rate_limit: { name: '호출 제한 (429)', badge: 'RATE LIMIT', what: '원천이 호출 횟수를 제한했습니다.', next: '원천이 알려 준 대기 시간이 지난 뒤 다시 시도하세요.' },
  offline: { name: '연결 끊김', badge: 'OFFLINE', what: '네트워크에 닿지 못했습니다.', next: '연결을 확인한 뒤 다시 시도하세요.' },
  schema_error: { name: '응답 형식 변경', badge: 'SCHEMA', what: '응답은 왔지만 약속한 형식이 아니어서 값을 받아들이지 않았습니다.', next: '원천의 형식이 바뀌었는지 확인해야 합니다. 형식이 다른 값은 저장하지 않습니다.' }
};

// ── 그림: 게임(과제 2)의 성·기사·도적 ──
// 그림은 게임의 3D 모델을 게임과 같은 조명·팀 색으로 뽑은 것이다. 기사(방패)는 마지막 정상값을 지키고, 도적(창)이 던진 창 한 자루는 새로 확인된 실제 악용 취약점 한 건이다.
const MAX_SPEARS = 5;
function drawScene(host, { stale, spears, empty, staleText, quietText }) {
  const attack = !stale && !empty && spears.length > 0;
  const img = (cls, name) => el('img', { class: cls, src: `img/${name}.webp`, alt: '', draggable: false });
  const root = el('div', { class: `arena${stale ? ' is-stale' : ''}${empty ? ' is-empty' : ''}${attack ? ' is-attack' : ''}` },
    el('div', { class: 'a-sky' }), el('div', { class: 'a-ground' }), img('a-castle', 'castle'),
    img('a-rogue', attack ? 'rogue-stab' : 'rogue-idle'),
    img('a-knight', stale ? 'knight-hit' : attack ? 'knight-block' : 'knight-idle'));
  spears.slice(0, MAX_SPEARS).forEach((s, i) => {
    const { label, hot } = typeof s === 'string' ? { label: s, hot: false } : s;
    const sp = el('div', { class: `a-spear${hot ? ' is-hot' : ''}` }, el('span', { class: `a-label${hot ? ' hot' : ''}`, text: hot ? `${label} ⚠` : label }), img('a-shaft', 'spear'));
    sp.style.setProperty('--i', String(i)); sp.style.setProperty('--n', String(Math.min(spears.length, MAX_SPEARS)));
    root.append(sp);
  });
  if (spears.length > MAX_SPEARS) root.append(el('span', { class: 'a-more', text: `외 ${spears.length - MAX_SPEARS}자루` }));
  if (stale) root.append(el('span', { class: 'a-banner', text: staleText || '원천 응답 없음 · 마지막 정상값을 지키는 중' }));
  else if (empty) root.append(el('span', { class: 'a-banner idle', text: '아직 기록 없음' }));
  else if (!attack) root.append(el('span', { class: 'a-banner quiet', text: quietText || '새로 날아온 창 없음' }));
  host.replaceChildren(root);
}

// ── 상황판 한 벌 그리기 (실제·합성 공용) ──
function renderPanel(ids, state, opts = {}) {
  const sum = summarize(state);
  const rows = state.daily_readings;
  const last = rows.length ? rows[rows.length - 1] : null;
  const stale = sum.freshness === 'stale';
  const fail = stale ? FAILS[sum.error_code] : null;

  // 상태 배지: 신선도와 오류 코드를 서로 다른 칸에 둔다.
  const st = $(ids.status); st.replaceChildren();
  if (!state.status) st.append(el('span', { class: 'pill idle', text: '기록 없음' }));
  else {
    st.append(
      el('span', { class: `pill ${stale ? 'stale' : 'fresh'}`, 'data-field': 'freshness', text: stale ? 'STALE · 오래된 값' : 'FRESH · 방금 확인됨' }),
      el('span', { class: `pill code ${stale ? 'err' : ''}`, 'data-field': 'error_code', text: `error_code: ${sum.error_code}` })
    );
    if (fail) st.append(el('span', { class: 'pill err', text: fail.badge }));
  }

  const v = $(ids.value);
  v.textContent = last ? fmtNum(last.normalized_value) : '—';
  v.dataset.value = last ? String(last.normalized_value) : '';
  const u = $(ids.unit); u.textContent = last ? last.unit : ''; u.dataset.value = last ? last.unit : '';
  $(ids.stale).hidden = !stale || !last;

  // 전일 대비: 저장된 행으로 지금 다시 계산한다(원장에 적힌 값이 아니라).
  const d = $(ids.delta); d.replaceChildren(); d.className = 'delta'; d.dataset.signed = '';
  if (last) {
    const cmp = comparisonFor(rows, last);
    if (cmp.state === 'comparable') {
      const sign = cmp.signed > 0 ? '+' : cmp.signed < 0 ? '−' : '±';
      d.dataset.signed = String(cmp.signed);
      d.classList.add(cmp.direction);
      d.append(el('b', { text: `${sign}${fmtNum(cmp.magnitude)}${cmp.unit}` }), ` 전일 대비 (${cmp.previous_record_date} → ${last.record_date})`);
    } else if (cmp.state === 'unit_mismatch') d.append('전일 대비: 단위가 달라 비교하지 않음');
    else d.append('전일 대비: 비교할 앞 날짜 기록이 아직 없음');
  }

  const f = $(ids.facts); f.replaceChildren();
  const r = last ? last.reading : null;
  const fact = (k, label, value, extra) => f.append(el('div', {}, el('dt', { text: label }), el('dd', { 'data-fact': k, title: extra || null }, value)));
  if (r) {
    fact('source', '출처', el('span', {}, r.source_name, ' ', el('a', { href: r.source_url, target: '_blank', rel: 'noopener noreferrer', class: 'mono small', text: r.source_url })));
    fact('source_time', '출처 시각', fmtKst(r.source_time), r.source_time);
    fact('fetched_at', '조회 시각', fmtKst(r.fetched_at), r.fetched_at);
    fact('timezone', '기준 시간대', `${TZ_LABEL} · 기록 날짜 ${r.record_date}`);
  } else fact('source', '출처', opts.emptyText || '아직 조회 기록이 없습니다.');

  // 실패 안내 + 다시 시도
  const box = $(ids.fail); box.replaceChildren(); box.hidden = !fail;
  if (fail) {
    const ra = state.last_run && state.last_run.retry_after_seconds;
    box.append(
      el('p', { class: 'failtitle' }, el('b', { text: fail.name }), ` — ${fail.what}`),
      el('p', { class: 'small' }, last ? `방패는 마지막 정상값 ${fmtNum(last.normalized_value)}${last.unit}(${last.record_date})을 그대로 지키고 있습니다. ` : '', fail.next, ra != null ? ` 원천이 알려 준 대기 시간: ${ra}초.` : ''),
      state.last_run && state.last_run.at ? el('p', { class: 'small muted', text: `실패 시각 ${fmtKst(state.last_run.at)}${state.last_run.detail ? ` · ${state.last_run.detail}` : ''}` }) : null,
      el('button', { type: 'button', class: 'btn primary retry', 'data-action': 'retry', text: '다시 시도', onclick: opts.onRetry || null })
    );
  }

  const ev = last && last.evidence;
  // 창: 전날 기록에 없던 항목(실제) / 합성 재생에서는 전일 대비 증가분 한 자루
  let spears = [];
  if (opts.synthetic) { const c = last ? comparisonFor(rows, last) : null; if (c && c.state === 'comparable' && c.signed > 0) spears = [`+${fmtNum(c.magnitude)}${c.unit}`]; }
  else if (ev && ev.added) spears = ev.added.map((a) => ({ label: a.cveID, hot: a.ransomware === 'Known' }));
  drawScene($(ids.scene), { stale, empty: !last, spears, quietText: rows.length < 2 ? '첫 기록 · 다음 날짜부터 비교' : null, staleText: fail ? `${fail.badge} · 마지막 정상값 사수 중` : null });
  return { last, ev };
}

// ── 실제 원장 ──
let ledger = resetState();
const LIVE = { status: 'liveStatus', value: 'liveValue', unit: 'liveUnit', stale: 'liveStale', delta: 'liveDelta', facts: 'liveFacts', fail: 'liveFail', scene: 'liveScene' };

function table(node, head, body) {
  node.replaceChildren(el('thead', {}, el('tr', {}, head.map((h) => el('th', { scope: 'col', text: h })))), el('tbody', {}, body));
}

// KEV 조치 기한이 임박(14일 이내)했거나 이미 지났는가 — 실무자가 먼저 봐야 할 항목 표시용.
function dueSoon(d) { if (typeof d !== 'string' || !d) return false; const t = Date.parse(`${d}T00:00:00Z`); if (Number.isNaN(t)) return false; return (t - Date.now()) / 86400000 <= 14; }

// KEV 항목 한 건 → 실무자용 카드. 값은 전부 KEV 응답 안에 있는 것이며, 공격 명령어·악용 수법은 담지 않는다.
function spearCard(x) {
  const hot = x.ransomware === 'Known';
  const cveHref = `https://www.cve.org/CVERecord?id=${encodeURIComponent(x.cveID)}`;
  const tags = el('div', { class: 'sc-tags' },
    hot ? el('span', { class: 'tag ransom', text: '랜섬웨어 악용 확인' }) : null,
    ...(x.cwes || []).map((c) => el('a', { class: 'tag cwe mono', href: `https://cwe.mitre.org/data/definitions/${encodeURIComponent(c.replace(/^CWE-/, ''))}.html`, target: '_blank', rel: 'noopener noreferrer', text: c })),
    x.dueDate ? el('span', { class: `tag due${dueSoon(x.dueDate) ? ' soon' : ''}`, text: `조치 기한 ${x.dueDate}` }) : null);
  const links = el('div', { class: 'sc-links small' },
    el('a', { href: cveHref, target: '_blank', rel: 'noopener noreferrer', text: '취약점 상세 ↗' }),
    ...(x.advisories || []).map((u, i) => el('a', { href: u, target: '_blank', rel: 'noopener noreferrer', text: `제조사 권고문${(x.advisories.length > 1) ? ` ${i + 1}` : ''} ↗` })),
    el('a', { href: `https://news.google.com/search?q=${encodeURIComponent(x.cveID)}`, target: '_blank', rel: 'noopener noreferrer', text: '뉴스 검색 ↗' }));
  return el('li', { class: `scard${hot ? ' is-hot' : ''}` },
    el('div', { class: 'sc-head' },
      el('a', { class: 'mono cve', href: cveHref, target: '_blank', rel: 'noopener noreferrer', text: x.cveID }),
      el('span', { class: 'sc-vp', text: `${x.vendorProject} · ${x.product}` })),
    (hot || (x.cwes && x.cwes.length) || x.dueDate) ? tags : null,
    x.shortDescription ? el('p', { class: 'sc-desc muted small', text: x.shortDescription }) : null,
    x.requiredAction ? el('p', { class: 'sc-action small' }, el('b', { text: '권장 조치 — ' }), x.requiredAction) : null,
    links);
}

function renderLive() {
  const { last, ev } = renderPanel(LIVE, ledger, { onRetry: () => { $('probeBtn').click(); $('probeTitle').scrollIntoView({ behavior: 'smooth', block: 'center' }); }, emptyText: '아직 실제 조회 기록이 없습니다. 첫 일별 조회가 돌면 여기에 나타납니다.' });

  // 새로 등재된 항목
  const a = $('liveAdded'); a.replaceChildren();
  if (ev) {
    const firstDay = !ev.added;
    const items = firstDay ? (ev.latest || []) : ev.added;
    a.append(el('p', { class: 'eyebrow', text: firstDay ? '가장 최근에 등재된 창 (비교할 전날 기록이 생기면 「새로 날아온 창」으로 바뀝니다)' : `전날 기록 이후 새로 날아온 창 ${items.length}건${ev.removed_count ? ` · 목록에서 빠진 항목 ${ev.removed_count}건` : ''}` }));
    if (!items.length) a.append(el('p', { class: 'muted', text: '새로 등재된 항목이 없습니다. 방패가 조용한 하루였습니다.' }));
    else {
      const hotCount = items.filter((x) => x.ransomware === 'Known').length;
      if (hotCount) a.append(el('p', { class: 'small ransom-note', text: `이 중 ${hotCount}건은 랜섬웨어 공격에 악용된 것으로 확인된 창입니다. 먼저 막으세요.` }));
      a.append(el('ul', { class: 'spearcards' }, items.slice(0, 12).map(spearCard)));
    }
    if (items.length > 12) a.append(el('p', { class: 'muted small', text: `외 ${items.length - 12}건 — 전체는 아래 「원천」 링크에서 확인하세요.` }));
  }

  // 원본 · 저장 · 화면 대조
  const mt = $('matchTable'); const mh = $('matchHash'); mh.textContent = '';
  if (!last) table(mt, ['항목', '원본 응답', '저장값', '화면값', '일치'], [el('tr', {}, el('td', { colSpan: 5, class: 'muted', text: '대조할 정상 조회가 아직 없습니다.' }))]);
  else {
    const raw = ev ? ev.raw_excerpt : null;
    const shown = { value: $('liveValue').dataset.value, unit: $('liveUnit').dataset.value, time: document.querySelector('#liveFacts [data-fact="source_time"]').title, url: document.querySelector('#liveFacts [data-fact="source"] a').href };
    const same = (x, y) => String(x) === String(y);
    const sameTime = (x, y) => new Date(x).getTime() === new Date(y).getTime();
    const line = (label, rawV, stored, screen, ok) => el('tr', {}, el('th', { scope: 'row', text: label }), el('td', { class: 'mono', text: rawV }), el('td', { class: 'mono', text: stored }), el('td', { class: 'mono', text: screen }), el('td', {}, el('span', { class: ok ? 'ok' : 'bad', text: ok ? '일치' : '불일치' })));
    table(mt, ['항목', '원본 응답', '저장값', '화면값', '일치'], [
      line('값', raw ? `count: ${raw.count}` : '—', String(last.normalized_value), shown.value, raw ? same(raw.count, last.normalized_value) && same(last.normalized_value, shown.value) : same(last.normalized_value, shown.value)),
      line('단위', '(원본에 없음 · 항목 수)', last.unit, shown.unit, same(last.unit, shown.unit)),
      line('출처 시각', raw ? raw.dateReleased : '—', last.reading.source_time, shown.time, (raw ? sameTime(raw.dateReleased, last.reading.source_time) : true) && sameTime(last.reading.source_time, shown.time)),
      line('원천 URL', '(요청한 주소)', last.reading.source_url, shown.url, same(last.reading.source_url, shown.url))
    ]);
    if (ev && ev.raw_sha256) mh.textContent = `원본 응답 지문 SHA-256 ${ev.raw_sha256} · ${fmtNum(ev.raw_bytes)}바이트 · 목록 길이 ${raw.vulnerabilities_length} = count ${raw.count}`;
  }

  // 일별 기록
  const rows = ledger.daily_readings;
  table($('dailyTable'), ['기록 날짜 (KST)', '값', '단위', '전일 대비', '출처 시각', '조회 시각', '같은 날 갱신', '원천'], rows.length ? [...rows].reverse().map((row) => {
    const c = comparisonFor(rows, row);
    const dtxt = c.state === 'comparable' ? `${c.signed > 0 ? '+' : c.signed < 0 ? '−' : '±'}${fmtNum(c.magnitude)}` : '—';
    return el('tr', { 'data-date': row.record_date }, el('th', { scope: 'row', class: 'mono', text: row.record_date }), el('td', { class: 'mono num', text: fmtNum(row.normalized_value) }), el('td', { text: row.unit }),
      el('td', { class: `mono ${c.direction || ''}`, text: dtxt }), el('td', { class: 'mono small', text: fmtKst(row.reading.source_time) }), el('td', { class: 'mono small', text: fmtKst(row.last_fetched_at) }),
      el('td', { class: 'small', text: `${row.update_count || 1}회` }), el('td', { class: 'small' }, el('a', { href: row.reading.source_url, target: '_blank', rel: 'noopener noreferrer', text: new URL(row.reading.source_url).hostname })));
  }) : [el('tr', {}, el('td', { colSpan: 8, class: 'muted', text: '아직 일별 기록이 없습니다.' }))]);

  // 과정 기록(영수증)에 옮겨 적을 네 값
  const rc = $('receipts'); rc.replaceChildren();
  if (rows.length) {
    rc.append(el('p', { class: 'eyebrow', text: '날짜별 기록 값 (원천 URL · 원천 관측 시각 · 정규화 값 · 단위)' }));
    for (const row of [...rows].reverse()) {
      const payload = { source_url: row.reading.source_url, source_observed_at: row.reading.source_time, normalized_value: row.normalized_value, unit: row.unit };
      const text = JSON.stringify(payload, null, 2);
      const btn = el('button', { type: 'button', class: 'btn sm', text: '복사' });
      btn.addEventListener('click', async () => { try { await navigator.clipboard.writeText(text); btn.textContent = '복사됨'; } catch { btn.textContent = '직접 선택해 복사하세요'; } });
      rc.append(el('details', { open: row === rows[rows.length - 1] }, el('summary', {}, el('span', { class: 'mono', text: row.record_date }), ` · ${fmtNum(row.normalized_value)}${row.unit}`), el('pre', { class: 'mono', text }), btn));
    }
  }

  const at = [...(ledger.attempts || [])].reverse().slice(0, 20);
  table($('attemptTable'), ['시각', '결과', '오류 코드', '기록 날짜', '값', '원천'], at.length ? at.map((x) => el('tr', {}, el('td', { class: 'mono small', text: fmtKst(x.at) }), el('td', {}, el('span', { class: x.outcome === 'success' ? 'ok' : 'bad', text: x.outcome === 'success' ? '성공' : '실패' })), el('td', { class: 'mono', text: x.error_code }), el('td', { class: 'mono', text: x.record_date || '—' }), el('td', { class: 'mono', text: x.value == null ? '—' : fmtNum(x.value) }), el('td', { class: 'small', text: x.source_url ? new URL(x.source_url).hostname : '—' })))
    : [el('tr', {}, el('td', { colSpan: 6, class: 'muted', text: '시도 기록이 없습니다.' }))]);
}

// ── 지금 원천 확인 (저장하지 않음) ──
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function probe() {
  const btn = $('probeBtn'); const out = $('probeOut');
  btn.disabled = true; out.replaceChildren(el('p', { class: 'muted', text: '원천에 묻는 중… (제한시간 20초)' }));
  const started = performance.now();
  const transport = await requestWithDeadline(httpGetText(BROWSER_SOURCE.url), 20000);
  const ms = Math.round(performance.now() - started);
  const fetchedAt = new Date().toISOString();
  let code = classifyTransport(transport); let result = null; let detail = '';
  if (!code) {
    try { result = normalizeKev(JSON.parse(transport.body), { source: BROWSER_SOURCE, fetchedAt, rawSha256: await sha256Hex(transport.body), rawBytes: new TextEncoder().encode(transport.body).length }); }
    catch (err) { code = 'schema_error'; detail = String(err && err.message || err); }
  }
  out.replaceChildren();
  if (code) {
    const f = FAILS[code]; const ra = retryAfterSeconds(transport.headers);
    out.append(el('p', {}, el('span', { class: 'pill err', text: f.badge }), ' ', el('b', { text: f.name }), ` — ${f.what}`),
      el('p', { class: 'small', text: `${f.next}${ra != null ? ` 원천이 알려 준 대기 시간: ${ra}초.` : ''}${detail ? ` (${detail})` : ''}` }),
      el('p', { class: 'small muted', text: '저장된 일별 기록과 위 화면의 값은 바뀌지 않았습니다.' }));
  } else {
    const r = result.reading; const last = ledger.daily_readings[ledger.daily_readings.length - 1];
    const cmpText = !last ? '저장된 기록이 아직 없어 비교하지 않았습니다.'
      : r.normalized_value === last.normalized_value ? `저장값 ${fmtNum(last.normalized_value)}${last.unit}(${last.record_date})과 같습니다.`
        : `저장값 ${fmtNum(last.normalized_value)}${last.unit}(${last.record_date})과 다릅니다 — 원천이 그 뒤에 갱신되었습니다(차이 ${r.normalized_value - last.normalized_value > 0 ? '+' : ''}${fmtNum(r.normalized_value - last.normalized_value)}${r.unit}). 다음 일별 조회 때 기록됩니다.`;
    out.append(el('p', {}, el('span', { class: 'pill fresh', text: 'FRESH' }), ' 원천 현재값 ', el('b', { class: 'mono', 'data-probe': 'value', text: `${fmtNum(r.normalized_value)}${r.unit}` }), ` · ${ms}ms`),
      el('dl', { class: 'facts' },
        el('div', {}, el('dt', { text: '출처 시각' }), el('dd', { text: fmtKst(r.source_time) })),
        el('div', {}, el('dt', { text: '조회 시각' }), el('dd', { text: fmtKst(r.fetched_at) })),
        el('div', {}, el('dt', { text: '기준 시간대' }), el('dd', { text: TZ_LABEL })),
        el('div', {}, el('dt', { text: '원본 지문' }), el('dd', { class: 'mono small', text: `SHA-256 ${result.evidence.raw_sha256.slice(0, 16)}…` }))),
      el('p', { class: 'small', text: cmpText }));
  }
  btn.disabled = false;
}

// ── 재생 실험실 ──
const FIXTURE_FILES = ['normal-d1-a', 'normal-d1-b', 'normal-d2', 'timeout', 'auth-401', 'rate-429', 'offline', 'schema-break', 'recover-d2'];
const FX = {}; // fixture_id → fixture
const SEQ = {
  success: ['T04-NORMAL-D1-A', 'T04-NORMAL-D1-B', 'T04-NORMAL-D2'],
  recovery: ['T04-NORMAL-D1-A', 'T04-NORMAL-D1-B', 'T04-TIMEOUT', 'T04-RECOVER-D2'],
  fail: (id) => ['T04-NORMAL-D1-A', 'T04-NORMAL-D1-B', id]
};
const FAIL_IDS = ['T04-TIMEOUT', 'T04-AUTH-401', 'T04-RATE-429', 'T04-OFFLINE', 'T04-SCHEMA-BREAK'];
const LAB = { status: 'labStatus', value: 'labValue', unit: 'labUnit', stale: 'labStale', delta: 'labDelta', facts: 'labFacts', fail: 'labFail', scene: 'labScene' };
const LAB_KEY = 'spear-shield.board.replay.v1';
let lab = { state: resetState(), log: [] };
let busy = false;

function saveLab() { try { localStorage.setItem(LAB_KEY, JSON.stringify(lab)); } catch { /* 저장소를 못 쓰면 이번 화면에서만 유지 */ } }
function loadLab() { try { const v = JSON.parse(localStorage.getItem(LAB_KEY)); if (v && v.state && Array.isArray(v.state.daily_readings) && Array.isArray(v.log)) lab = v; } catch { /* 처음 상태로 */ } }

/** fixture 한 건: 전송 흉내(실제 대기) → 실제 조회와 같은 applyTransportResult. */
async function playOne(id) {
  const fixture = FX[id];
  $('labBusy').textContent = `${id} 재생 중…${fixture.transport.mode === 'timeout' ? ` (제한시간 ${fixture.transport.deadline_ms}ms까지 기다립니다)` : ''}`;
  const transport = await requestWithDeadline(fixtureRequest(fixture), fixture.transport.deadline_ms);
  lab.state = applyTransportResult(lab.state, transport, (body) => ({ reading: body }), { fixture_id: id, at: fixture.virtual_now });
  const actual = summarize(lab.state); const e = fixture.expected;
  const keys = ['freshness', 'error_code', 'row_count', 'stored_value', 'delta'];
  const pass = keys.every((k) => actual[k] === e[k]) && (!e.record_date || actual.record_date === e.record_date);
  lab.log.push({ id, expected: e, actual, pass });
  saveLab(); renderLab();
}
async function play(ids, { reset = true } = {}) {
  if (busy) return; busy = true; setLabDisabled(true);
  try {
    if (reset) { lab = { state: resetState(), log: [] }; saveLab(); renderLab(); }
    for (const id of ids) await playOne(id);
  } finally { busy = false; setLabDisabled(false); $('labBusy').textContent = ''; }
}
function setLabDisabled(on) { for (const b of document.querySelectorAll('#lab button')) b.disabled = on; }

function renderLab() {
  renderPanel(LAB, lab.state, { synthetic: true, onRetry: () => play(['T04-RECOVER-D2'], { reset: false }), emptyText: '합성 상태가 비어 있습니다. 왼쪽에서 재생을 고르세요.' });
  const s = summarize(lab.state);
  table($('labState'), ['freshness', 'error_code', '일별 행 수', '마지막 정상값', '전일 대비', '기록 날짜'], [el('tr', {}, ...['freshness', 'error_code', 'row_count', 'stored_value', 'delta', 'record_date'].map((k) => el('td', { class: 'mono', 'data-state': k, text: s[k] == null ? '—' : String(s[k]) })))]);
  const show = (x) => `${x.freshness} / ${x.error_code} · 행 ${x.row_count} · 값 ${x.stored_value ?? '—'} · 변화 ${x.delta ?? '—'}`;
  table($('labLog'), ['#', 'fixture', '기대 상태', '실제 상태', '판정'], lab.log.length ? lab.log.map((x, i) => el('tr', {}, el('td', { class: 'mono', text: String(i + 1) }), el('th', { scope: 'row', class: 'mono', text: x.id }), el('td', { class: 'mono small', text: show(x.expected) }), el('td', { class: 'mono small', text: show(x.actual) }), el('td', {}, el('span', { class: x.pass ? 'ok' : 'bad', text: x.pass ? '일치' : '불일치' }))))
    : [el('tr', {}, el('td', { colSpan: 5, class: 'muted', text: '아직 재생하지 않았습니다.' }))]);
  const rows = lab.state.daily_readings;
  table($('labRows'), ['record_id', '기록 날짜', '값', '단위', '첫 조회', '마지막 조회', '갱신'], rows.length ? rows.map((r) => el('tr', {}, el('td', { class: 'mono small', text: r.record_id }), el('td', { class: 'mono', text: r.record_date }), el('td', { class: 'mono', text: String(r.normalized_value) }), el('td', { text: r.unit }), el('td', { class: 'mono small', text: r.first_fetched_at }), el('td', { class: 'mono small', text: r.last_fetched_at }), el('td', { class: 'small', text: `${r.update_count}회` })))
    : [el('tr', {}, el('td', { colSpan: 7, class: 'muted', text: '합성 일별 행이 없습니다.' }))]);
}

async function initLab() {
  // 공개 꾸러미의 SHA-256 목록과 이 페이지가 실제로 받은 fixture 파일을 대조한다.
  const manifest = await (await fetch('fixtures/asset-manifest.json')).json();
  const want = Object.fromEntries(manifest.files.map((f) => [f.path, f.sha256]));
  let okCount = 0;
  for (const name of FIXTURE_FILES) {
    const text = await (await fetch(`fixtures/${name}.json`)).text();
    if (await sha256Hex(text) === want[`fixtures/${name}.json`]) okCount += 1;
    const fixture = JSON.parse(text); FX[fixture.fixture_id] = fixture;
  }
  const h = $('labHash');
  h.textContent = `공개 꾸러미 ${manifest.package_id} · fixture ${okCount}/${FIXTURE_FILES.length}건 SHA-256 일치`;
  h.classList.add(okCount === FIXTURE_FILES.length ? 'ok' : 'bad');

  const short = (id) => id.replace('T04-', '');
  $('failBtns').append(...FAIL_IDS.map((id) => el('button', { type: 'button', class: 'btn', 'data-fail': id, text: FAILS[FX[id].expected.error_code].name, onclick: () => play(SEQ.fail(id)) })));
  $('oneBtns').append(...Object.keys(FX).map((id) => el('button', { type: 'button', class: 'btn sm mono', 'data-one': id, text: short(id), onclick: () => play([id], { reset: false }) })));
  for (const b of document.querySelectorAll('[data-seq]')) b.addEventListener('click', () => play(SEQ[b.dataset.seq]));
  $('labReset').addEventListener('click', () => { if (busy) return; lab = { state: resetState(), log: [] }; saveLab(); renderLab(); });
  loadLab(); renderLab();
}

// ── 시작 ──
async function main() {
  $('probeSrc').textContent = `원천: ${BROWSER_SOURCE.name}`;
  $('probeBtn').addEventListener('click', probe);
  try {
    const res = await fetch('data/ledger.json', { cache: 'no-store' });
    if (res.ok) { const v = await res.json(); if (v && Array.isArray(v.daily_readings)) ledger = v; }
  } catch { /* 원장을 못 읽으면 빈 상태로 그린다 */ }
  renderLive();
  try {
    const b = await (await fetch('data/build.json', { cache: 'no-store' })).json();
    const info = $('buildInfo');
    if (b.commit) {
      const url = `https://github.com/${b.repository}/tree/${b.commit}/board`;
      $('srcLink').href = url;
      info.append('이 화면의 소스 상태: ', el('a', { class: 'mono', href: url, target: '_blank', rel: 'noopener noreferrer', text: b.commit }), ` · 조립 ${fmtKst(b.built_at)}`);
    } else info.textContent = `조립 ${fmtKst(b.built_at)} (로컬)`;
  } catch { /* 조립 정보 없음 */ }
  await initLab();
  document.body.dataset.ready = '1';
}
main();
