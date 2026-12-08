// 방패 상황판 — 실제 브라우저 검사 (Playwright)
//   node board/tools/build-site.mjs <조립 폴더> [데이터 폴더]
//   node board/test/e2e.js <조립 폴더> [스크린샷 폴더]
// 과제 통과 기준(T04-Cxx) 가운데 화면에서 확인할 수 있는 것을 실제로 눌러 본다. 원천 요청은 가짜 응답으로 바꿔 네트워크 없이 돈다.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(process.argv[2] || '_site');
const SHOTS = process.argv[3] ? path.resolve(process.argv[3]) : null;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, path.normalize(p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (e, d) => { if (e) { res.writeHead(404); return res.end('nf'); } res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }); res.end(d); });
});

const results = [];
const ok = (id, name, cond, note = '') => { results.push({ id, name, pass: !!cond, note }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${id}  ${name}${note ? `  — ${note}` : ''}`); };
const kev = (n) => JSON.stringify({ title: 'synthetic', catalogVersion: 'test', dateReleased: '2026-12-04T18:49:17.5459Z', count: n, vulnerabilities: Array.from({ length: n }, (_, i) => ({ cveID: `CVE-2026-${1000 + i}`, vendorProject: 'Synthetic', product: 'Test', vulnerabilityName: 'x', dateAdded: '2026-12-04', knownRansomwareCampaignUse: 'Unknown' })) });

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/board/`;
  const ledger = JSON.parse(fs.readFileSync(path.join(ROOT, 'board/data/ledger.json'), 'utf8'));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(String(e)));
  let probeMode = 'ok';
  await page.route('https://raw.githubusercontent.com/**', (route) => {
    if (probeMode === 'ok') return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: kev(7) });
    if (probeMode === '429') return route.fulfill({ status: 429, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'retry-after', 'retry-after': '45' }, body: 'slow down' });
    if (probeMode === 'schema') return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"count":"7"}' });
    return route.abort('internetdisconnected');
  });
  const shot = async (name, sel) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const t = sel ? page.locator(sel) : page; await t.screenshot({ path: path.join(SHOTS, `${name}.png`), ...(sel ? {} : { fullPage: true }) }); };

  await page.goto(base); await page.waitForSelector('body[data-ready="1"]');
  const text = (sel) => page.locator(sel).innerText();
  const state = async () => Object.fromEntries(await page.$$eval('#labState [data-state]', (els) => els.map((e) => [e.dataset.state, e.textContent])));
  const waitIdle = () => page.waitForFunction(() => !document.querySelector('#labReset').disabled);

  // ── 실제 조회 화면 (원장에 기록이 있을 때) ──
  const last = ledger.daily_readings[ledger.daily_readings.length - 1];
  if (last) {
    ok('C04', '값이 표시된다', (await page.getAttribute('#liveValue', 'data-value')) === String(last.normalized_value));
    ok('C05', '단위가 표시된다', (await text('#liveUnit')) === last.unit);
    ok('C06', '출처가 표시된다', (await text('#liveFacts [data-fact="source"]')).includes(last.reading.source_url));
    ok('C07', '출처 시각이 표시된다', /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} KST$/.test(await text('#liveFacts [data-fact="source_time"]')));
    ok('C08', '조회 시각이 표시된다', /KST$/.test(await text('#liveFacts [data-fact="fetched_at"]')));
    ok('C09', '기준 시간대가 표시된다', (await text('#liveFacts [data-fact="timezone"]')).includes('Asia/Seoul'));
    const verdicts = await page.$$eval('#matchTable tbody td:last-child', (els) => els.map((e) => e.textContent));
    ok('C10', '원본·저장·화면 대조가 모두 일치', verdicts.length === 4 && verdicts.every((v) => v === '일치'), verdicts.join(','));
    ok('C22', '일별 행 수 = 원장의 행 수', (await page.locator('#dailyTable tbody tr[data-date]').count()) === ledger.daily_readings.length);
    ok('C23', '영수증용 네 값이 저장값과 같다', JSON.stringify(JSON.parse(await page.locator('#receipts details pre').first().innerText())) === JSON.stringify({ source_url: last.reading.source_url, source_observed_at: last.reading.source_time, normalized_value: last.normalized_value, unit: last.unit }));
    if (ledger.daily_readings.length >= 2) {
      const prev = ledger.daily_readings[ledger.daily_readings.length - 2];
      ok('C24', '전일 대비 = 저장된 두 값의 차', Number(await page.getAttribute('#liveDelta', 'data-signed')) === last.normalized_value - prev.normalized_value);
    }
    // 새로 등재된 항목: 실무자용 카드(전부 KEV 응답 안의 값; 공격 수법·명령어는 없음)
    const items = (last.evidence && (last.evidence.added || last.evidence.latest)) || [];
    if (items.length) {
      const nCards = await page.locator('#liveAdded .scard').count();
      ok('card', '새 항목이 실무자용 카드로 렌더된다', nCards === Math.min(items.length, 12), `${nCards} cards`);
      const everyCardLinked = await page.$$eval('#liveAdded .scard', (els) => els.every((e) => /CVERecord\?id=/.test(e.innerHTML) && /news\.google\.com\/search/.test(e.innerHTML)));
      ok('card-link', '카드마다 취약점 상세·뉴스 검색 링크가 있다', everyCardLinked);
      const dataHasCwe = items.some((x) => Array.isArray(x.cwes) && x.cwes.length);
      if (dataHasCwe) ok('card-cwe', 'CWE 유형 배지가 표시된다', (await page.locator('#liveAdded .sc-tags .tag.cwe').count()) >= 1);
      const dataHasRansom = items.some((x) => x.ransomware === 'Known');
      if (dataHasRansom) ok('card-ransom', '랜섬웨어 악용 배지가 표시된다', (await page.locator('#liveAdded .tag.ransom').count()) >= 1);
      ok('card-noexploit', '카드에 악용 명령어·수법은 담기지 않는다', !/(exploit|payload|reverse shell|msfconsole|\/bin\/sh)/i.test(await page.locator('#liveAdded').innerHTML()));
    }
  }
  await shot('01-live');

  // ── 지금 원천 확인 ──
  await page.click('#probeBtn'); await page.waitForSelector('#probeOut [data-probe="value"]');
  ok('C03', '브라우저에서 원천을 조회해 값을 보여 준다', (await text('#probeOut [data-probe="value"]')) === '7건');
  for (const [mode, badge] of [['429', 'RATE LIMIT'], ['schema', 'SCHEMA'], ['offline', 'OFFLINE']]) {
    probeMode = mode; await page.click('#probeBtn'); await page.waitForFunction((b) => document.querySelector('#probeOut .pill.err')?.textContent === b, badge);
    ok('probe', `원천 확인 실패 구분: ${badge}`, true);
  }
  if (last) ok('C17', '원천 확인이 실패해도 화면의 실제 값은 그대로', (await page.getAttribute('#liveValue', 'data-value')) === String(last.normalized_value));

  // ── 재생 실험실 ──
  ok('lab', '공개 fixture 9건 SHA-256 일치', (await text('#labHash')).includes('9/9건'));
  await page.click('[data-seq="success"]'); await waitIdle();
  let s = await state();
  ok('C20', '같은 합성 날짜 두 번 성공 = 행 1건 → 다음 날짜 = 행 2건', s.row_count === '2' && s.stored_value === '120' && s.delta === '15' && s.freshness === 'fresh', JSON.stringify(s));
  ok('C21', '같은 record ID 유지', (await page.locator('#labRows tbody tr').count()) === 2 && (await page.locator('#labRows tbody tr').first().innerText()).includes('2회'));
  await shot('02-lab-success', '#lab');

  const fails = { 'T04-TIMEOUT': ['C12', 'timeout'], 'T04-AUTH-401': ['C13', 'auth'], 'T04-RATE-429': ['C14', 'rate_limit'], 'T04-OFFLINE': ['C15', 'offline'], 'T04-SCHEMA-BREAK': ['C16', 'schema_error'] };
  const names = new Set();
  for (const [id, [cid, code]] of Object.entries(fails)) {
    await page.click(`[data-fail="${id}"]`); await waitIdle(); s = await state();
    const title = await text('#labFail .failtitle b'); names.add(title);
    ok(cid, `${id} → stale / ${code}, 별도 실패 상태`, s.freshness === 'stale' && s.error_code === code, title);
    ok('C17', `${id}: 마지막 정상값 105·행 1건 유지`, s.stored_value === '105' && s.row_count === '1' && (await page.getAttribute('#labValue', 'data-value')) === '105');
    ok('C18', `${id}: 오래된 값 표시`, await page.isVisible('#labStale'));
    ok('C19a', `${id}: 다시 시도 행동이 보인다`, await page.isVisible('#labFail [data-action="retry"]'));
    if (id === 'T04-RATE-429') { ok('C14+', '대기 시간 60초 안내', (await text('#labFail')).includes('60초')); await shot('03-lab-rate-limit', '#lab .labview'); }
  }
  ok('C12-16', '다섯 실패의 이름이 서로 다르다', names.size === 5, [...names].join(' / '));

  await page.click('[data-fail="T04-TIMEOUT"]'); await waitIdle();
  await page.click('#labFail [data-action="retry"]'); await waitIdle(); s = await state();
  ok('C19', '다시 시도 → fresh / none, 행 2건, 2026-08-25 행 1건, 값 120', s.freshness === 'fresh' && s.error_code === 'none' && s.row_count === '2' && s.stored_value === '120' && s.record_date === '2026-08-25' && (await page.locator('#labRows tbody tr', { hasText: '2026-08-25' }).count()) === 1, JSON.stringify(s));
  ok('lab', '재생 기록의 기대·실제가 전부 일치', (await page.$$eval('#labLog tbody td:last-child', (els) => els.every((e) => e.textContent === '일치'))));
  ok('C26', '실패 재생은 합성 값만 쓴다(합성 출처 표기)', (await text('#labFacts [data-fact="source"]')).includes('fixtures.aleph.invalid'));
  if (last) ok('분리', '재생은 실제 기록을 바꾸지 않는다', (await page.getAttribute('#liveValue', 'data-value')) === String(last.normalized_value) && (await page.locator('#dailyTable tbody tr[data-date]').count()) === ledger.daily_readings.length);
  await shot('04-lab-recovered', '#lab');

  await page.reload(); await page.waitForSelector('body[data-ready="1"]'); s = await state();
  ok('lab', '새로고침 뒤에도 합성 상태 유지', s.row_count === '2');
  await page.click('#labReset'); s = await state();
  ok('reset', '초기화 = 합성 상태만 비움', s.row_count === '0' && s.freshness === '—');

  await page.setViewportSize({ width: 390, height: 800 });
  ok('반응형', '좁은 화면에서 가로로 넘치지 않는다', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await shot('05-mobile');
  ok('콘솔', '콘솔 오류 0건(가짜 실패 응답 제외)', errors.filter((e) => !/429|ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e)).length === 0, errors.join(' | ').slice(0, 300));

  await browser.close(); server.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} 통과`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
