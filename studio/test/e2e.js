// 창과 방패 스튜디오 — 실제 브라우저 검사 (Playwright)
//   node studio/test/e2e.js            전체 검사
// 과제 통과 기준(T03-Cxx)과 극단 입력 12건(E01~E12)을 실제 화면에서 조작해 확인한다.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const file = path.join(ROOT, path.normalize(p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (e, d) => { if (e) { res.writeHead(404); return res.end('nf'); } res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }); res.end(d); });
});

// ───── 검사용 파일을 코드로 만든다 (저장소에 이미지 파일을 두지 않는다) ─────
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
function png(w, h, rgba, extraChunks = []) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const row = Buffer.alloc(1 + w * 4); for (let x = 0; x < w; x++) row.set(rgba(x), 1 + x * 4);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([PNG_SIG, chunk('IHDR', ihdr), ...extraChunks, chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// 머리말만 "30000×30000"이라고 주장하는 PNG — 실제로 펼치면 수 GB가 필요한 픽셀 폭탄 모양
function pngBombHeader() { const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(30000, 0); ihdr.writeUInt32BE(30000, 4); ihdr[8] = 8; ihdr[9] = 6; return Buffer.concat([PNG_SIG, chunk('IHDR', ihdr), chunk('IEND', Buffer.alloc(0))]); }
// JPEG에 "GPS 위치 포인터가 있는 EXIF"를 끼워 넣는다 (좌표값은 없음 — 탐지·제거 검사용 가짜)
function withExifGps(jpeg) {
  const tiff = Buffer.alloc(8 + 2 + 12 + 4 + 2 + 4);
  tiff.write('II', 0); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8); tiff.writeUInt16LE(0x8825, 10); tiff.writeUInt16LE(4, 12); tiff.writeUInt32LE(1, 14); tiff.writeUInt32LE(26, 18);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
  const head = Buffer.alloc(4); head[0] = 0xFF; head[1] = 0xE1; head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}

const results = [];
function record(id, name, pass, detail = '') { results.push({ id, name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${id}  ${name}${detail ? '  — ' + detail : ''}`); }

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('ss_studio_seen_help', '1'); } catch (e) {} });   // 첫 방문 안내 알림이 버튼을 가리지 않게
  const page = await ctx.newPage();
  const pageErrors = []; page.on('pageerror', e => pageErrors.push(String(e))); page.on('console', m => { if (m.type() === 'error') pageErrors.push(m.text()); });
  const open = async (hash = '') => { await page.goto(base + '/' + hash); await page.waitForSelector('html[data-ready="1"]'); };
  const frame = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const sig = async () => { await frame(); return page.evaluate(async () => { const c = document.getElementById('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const h = await crypto.subtle.digest('SHA-256', d); return c.width + 'x' + c.height + ':' + [...new Uint8Array(h)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join(''); }); };
  const upload = async (name, mimeType, buffer) => { await page.setInputFiles('#fileInput', { name, mimeType, buffer }); await page.waitForTimeout(250); await frame(); };
  const status = sel => page.evaluate(s => { const n = document.querySelector(s); return { cls: n.className, text: n.textContent }; }, sel);
  const lastEvent = () => page.evaluate(() => { const a = JSON.parse(localStorage.getItem('ss_studio_events_v1') || '[]'); return a[a.length - 1] || null; });
  const tplCount = () => page.evaluate(() => JSON.parse(localStorage.getItem('ss_studio_templates_v1') || '[]').length);
  const setText = async (sel, v) => { await page.fill(sel, v); await frame(); };
  const download = async sel => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); return { name: d.suggestedFilename(), buf: fs.readFileSync(await d.path()) }; };
  // 저장 파일을 다시 열어 미리보기 캔버스와 픽셀 단위로 비교
  const diffWithPreview = buf => page.evaluate(async b64 => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes]));
    const c = document.getElementById('canvas'), o = new OffscreenCanvas(bmp.width, bmp.height), g = o.getContext('2d');
    g.drawImage(bmp, 0, 0);
    if (bmp.width !== c.width || bmp.height !== c.height) return { w: bmp.width, h: bmp.height, diff: -1 };
    const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, b = g.getImageData(0, 0, c.width, c.height).data;
    let diff = 0, opaque = true; for (let i = 0; i < a.length; i += 4) { if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) diff++; if (b[i + 3] !== 255) opaque = false; }
    return { w: bmp.width, h: bmp.height, diff, opaque };
  }, buf.toString('base64'));
  const meta = buf => page.evaluate(async b64 => { const v = await import('/js/validate.js'); return v.scanMetadata(Uint8Array.from(atob(b64), c => c.charCodeAt(0))); }, buf.toString('base64'));
  // 렌더러를 직접 불러 배치 결과(줄 나눔·줄임 여부)를 확인
  const layoutOf = (state) => page.evaluate(async st => {
    const r = await import('/js/render.js'); const c = new OffscreenCanvas(10, 10);
    const base = { ratio: '1:1', side: 'red', verdict: 'BREACH', tag: 'T', text: '', note: '', x: .06, y: .4, size: 92, color: '#ffffff', align: 'left', dim: .3, fit: 'cover', redactions: [] };
    const L = r.renderCard(c, { ...base, ...st });
    const seg = t => Array.from(new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(t), x => x.segment);
    const m = L.limits, inside = L.block.left >= m.left - .5 && L.block.top >= m.top - .5 && L.block.left + L.block.width <= m.right + .5 && L.block.top + L.block.height <= m.bottom + .5;
    // 줄바꿈이 "사람이 보는 한 글자"를 쪼갰는지: 각 줄을 다시 글자 단위로 나눠 이어 붙였을 때 원문 글자열의 앞부분과 같아야 한다
    const want = seg((st.text || '').replace(/\s+/g, '')), got = L.lines.flatMap(l => seg(l.replace(/\s+/g, '').replace(/…$/, '')));
    const intact = got.every((g, i) => g === want[i]);
    return { lines: L.lines.length, fontSize: L.fontSize, shrunk: L.shrunk, truncated: L.truncated, inside, intact, kept: got.length, total: want.length };
  }, state);

  await open();

  // ── 카드 1: 편집과 미리보기 ──
  const boxes = await page.evaluate(() => ['imageTool', 'textTool', 'canvas'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return { top: r.top, h: innerHeight }; }));
  record('T03-C03', '이미지·문구 편집 도구가 첫 화면에 보인다', boxes.every(b => b.top < b.h), boxes.map(b => Math.round(b.top)).join('/') + 'px');

  const s0 = await sig();
  const landscape = png(1600, 900, x => [40 + (x % 200), 90, 140, 255]);
  await upload('arena-capture.png', 'image/png', landscape);
  const s1 = await sig(), st1 = await status('#fileStatus');
  record('T03-C04', 'PNG 이미지를 불러올 수 있다', s1 !== s0 && st1.cls.includes('ok') && st1.text.includes('PNG 1600×900'), st1.text.slice(0, 40));

  const jpegPlain = Buffer.from(await page.evaluate(async () => { const c = new OffscreenCanvas(1200, 800), g = c.getContext('2d'); g.fillStyle = '#284'; g.fillRect(0, 0, 1200, 800); g.fillStyle = '#fc3'; g.fillRect(100, 100, 400, 300); const b = await c.convertToBlob({ type: 'image/jpeg', quality: .9 }); return [...new Uint8Array(await b.arrayBuffer())]; }));
  const jpegGps = withExifGps(jpegPlain);
  await upload('photo-with-gps.jpg', 'image/jpeg', jpegGps);
  const s2 = await sig(), st2 = await status('#fileStatus');
  record('T03-C05', 'JPEG 이미지를 불러올 수 있다', s2 !== s1 && st2.text.includes('JPEG 1200×800'), st2.text.slice(0, 40));
  const gpsNoticed = st2.text.includes('GPS');

  await page.evaluate(() => { const e = document.getElementById('posY'); e.value = '0.2'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  const s3 = await sig(); record('T03-C06', '문구 위치 변경이 미리보기에 즉시 반영된다', s3 !== s2);
  await page.evaluate(() => { const e = document.getElementById('size'); e.value = '60'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  const s4 = await sig(); record('T03-C07', '문구 크기 변경이 미리보기에 즉시 반영된다', s4 !== s3);
  await page.click('.sw[data-color="#f2b33d"]');
  const s5 = await sig(); record('T03-C08', '문구 색상 변경이 미리보기에 즉시 반영된다', s5 !== s4);

  await setText('#text', '지키고 싶은 편집 내용');
  const keep = await sig();
  const bad = [
    ['vector.svg', 'image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'SVG'],
    ['anim.gif', 'image/gif', Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary'), 'GIF'],
    ['notes.txt', 'text/plain', Buffer.from('그냥 글자 파일'), '알 수 없는']
  ];
  let c9 = true, c10 = true, reasons = [];
  for (const [n, m, b, word] of bad) {
    await upload(n, m, b);
    const st = await status('#fileStatus'), ev = await lastEvent();
    c9 = c9 && (await sig()) === keep && (await page.inputValue('#text')) === '지키고 싶은 편집 내용';
    c10 = c10 && st.cls.includes('err') && st.text.includes(word) && ev.verdict === 'BLOCKED' && ev.rule === 'R-01';
    reasons.push(word);
  }
  record('T03-C09', '지원하지 않는 형식을 불러와도 기존 작업 내용이 유지된다', c9, 'SVG·GIF·TXT 3종');
  record('T03-C10', '지원하지 않는 형식을 거부한 이유가 표시된다', c10, '화면 사유 + 로그 R-01');

  // ── 카드 2: 미리보기 = 다운로드 ──
  await setText('#text', '가장자리와 줄바꿈을 확인하는 검사용 문구입니다 EDGE-CHECK 1234567890\n둘째 줄 🛡️🗡️');
  for (const [ratio, id, w, h] of [['1:1', 'T03-C11', 1080, 1080], ['4:5', 'T03-C12', 1080, 1350], ['9:16', 'T03-C13', 1080, 1920]]) {
    await page.click(`#ratioSeg [data-ratio="${ratio}"]`); await frame();
    const d = await download('#dlPng'), cmp = await diffWithPreview(d.buf);
    record(id, `${ratio} 비율에서 미리보기와 다운로드 파일이 일치한다`, cmp.w === w && cmp.h === h && cmp.diff === 0, `${cmp.w}×${cmp.h}px · 다른 픽셀 ${cmp.diff}개`);
  }

  // ── 메타데이터 제거 (C28) ──
  const srcMeta = await meta(jpegGps);
  const outPng = await download('#dlPng'), outJpg = await download('#dlJpeg');
  const m1 = await meta(outPng.buf), m2 = await meta(outJpg.buf);
  record('T03-C28', '저장 이미지의 위치 정보 메타데이터가 0건이다', srcMeta.gps && gpsNoticed && m1.count === 0 && m2.count === 0, `원본 GPS 탐지 ${srcMeta.gps} → PNG ${m1.count}건 · JPEG ${m2.count}건`);

  // ── 가림 처리 ──
  await page.click('#redactToggle');
  const box = await page.locator('#canvas').boundingBox();
  await page.mouse.move(box.x + box.width * .2, box.y + box.height * .1); await page.mouse.down();
  await page.mouse.move(box.x + box.width * .6, box.y + box.height * .2, { steps: 4 }); await page.mouse.up(); await frame();
  await page.click('#redactToggle');
  const red = await download('#dlPng');
  const black = await page.evaluate(async b64 => { const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))])); const o = new OffscreenCanvas(bmp.width, bmp.height), g = o.getContext('2d'); g.drawImage(bmp, 0, 0); const d = g.getImageData(Math.round(bmp.width * .4), Math.round(bmp.height * .15), 1, 1).data; return d[0] + d[1] + d[2]; }, red.buf.toString('base64'));
  record('EXTRA-1', '가림 처리 영역이 저장 파일에서 불투명한 단색으로 덮인다', black < 60 && (await page.textContent('#redactCount')) === '1개', `표본 픽셀 밝기 합 ${black}`);

  // ── 카드 3: 극단 입력 12건 ──
  const long = '창이 성문을 두드리면 방패는 로그를 읽는다. '.repeat(24).slice(0, 600);
  let L = await layoutOf({ text: long });
  record('E01', '긴 한글 문구(600자)', L.inside && (L.shrunk || L.truncated), `글자 ${L.fontSize}px로 축소 · ${L.lines}줄 · 줄임표 ${L.truncated}`);
  L = await layoutOf({ text: '경로 B: Command Injection(T1190) → www-data shell 획득, 그 뒤 sudo misconfiguration으로 root 권한 상승' });
  record('E02', '한글·영문 혼합 문구', L.inside && L.intact && !L.truncated, `${L.lines}줄`);
  L = await layoutOf({ text: Array.from({ length: 14 }, (_, i) => `${i + 1}번째 줄`).join('\n') });
  record('E03', '줄바꿈 14줄', L.inside && L.lines === 14, `${L.lines}줄 · ${L.fontSize}px`);
  const emoji = '👨‍👩‍👧‍👦🏳️‍🌈👍🏽🇰🇷🧑‍💻'.repeat(14);
  L = await layoutOf({ text: emoji, size: 120 });
  record('E04', '이모지(가족·국기·피부색 결합형) 줄바꿈', L.inside && L.intact, `${L.lines}줄 · 쪼개진 글자 ${L.intact ? 0 : '있음'}`);
  L = await layoutOf({ text: '', note: '', tag: '' });
  record('E05', '빈 문구', L.inside && L.lines === 0, '오류 없이 배경만 렌더');
  await page.click('#ratioSeg [data-ratio="1:1"]');
  await upload('tall.png', 'image/png', png(300, 2400, () => [200, 60, 60, 255]));
  record('E06', '세로형 이미지(300×2400)', (await status('#fileStatus')).cls.includes('ok'), (await status('#fileStatus')).text.slice(0, 24));
  await upload('wide.png', 'image/png', png(2400, 300, () => [60, 60, 200, 255]));
  record('E07', '가로형 이미지(2400×300)', (await status('#fileStatus')).cls.includes('ok'), (await status('#fileStatus')).text.slice(0, 24));
  await upload('transparent.png', 'image/png', png(800, 800, x => [255, 255, 255, x % 2 ? 0 : 40]));
  const tr = await diffWithPreview((await download('#dlJpeg')).buf);
  const trPng = await diffWithPreview((await download('#dlPng')).buf);
  record('E08', '투명 PNG', trPng.diff === 0 && trPng.opaque, `저장 파일 불투명 ${trPng.opaque} · PNG 다른 픽셀 ${trPng.diff}개`);
  const before = await sig();
  await upload('screenshot.png', 'image/png', Buffer.from('<!doctype html><html><script>alert(document.domain)</script></html>'));
  let ev = await lastEvent(), st = await status('#fileStatus');
  record('E09', '확장자만 .png인 HTML 파일', ev.rule === 'R-01' && ev.verdict === 'BLOCKED' && st.text.includes('HTML') && (await sig()) === before, st.text.slice(0, 60));
  await upload('huge.png', 'image/png', pngBombHeader());
  ev = await lastEvent(); st = await status('#fileStatus');
  record('E10', '30000×30000 픽셀이라고 주장하는 PNG(픽셀 폭탄)', ev.rule === 'R-03' && ev.verdict === 'BLOCKED' && (await sig()) === before, st.text.slice(0, 60));
  const xss = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>';
  await setText('#text', xss); await setText('#tplName', xss.slice(0, 40)); await page.click('#tplCreate'); await page.click('#tab-log'); await page.click('#tab-tpl');
  const injected = await page.evaluate(() => ({ pwned: !!window.__pwned, nodes: document.querySelectorAll('main img, main script').length, shown: document.querySelector('#tplList .nm').textContent }));
  record('EXTRA-2', 'HTML·스크립트 모양의 문구와 템플릿 이름이 실행되지 않는다', !injected.pwned && injected.nodes === 0 && injected.shown.startsWith('<img'), '글자 그대로 표시 · 실행 0건');
  const nBefore = await tplCount();
  await page.setInputFiles('#tplImport', path.join(ROOT, 'samples/invalid-forbidden-key.json')); await page.waitForTimeout(200);
  ev = await lastEvent();
  const polluted = await page.evaluate(() => ({}).isAdmin);
  record('E11', '__proto__ 키가 든 JSON', ev.rule === 'R-07' && (await tplCount()) === nBefore && polluted === undefined, '저장 전 거부 · 오염 없음');
  void tr;

  // E12: 주소(#record=)로 들어오는 게임 기록 — 이미 열려 있는 화면에서 정상 값과 조작된 값을 차례로 받는다
  const token = await page.evaluate(async () => { const v = await import('/js/validate.js'); return v.encodeRecord({ v: 1, at: Date.now(), dur: 192, side: 'red', result: 'win', game: 'incident', label: '🗡️ 첫 모의 침투', diff: '쉬움', mode: '', note: '' }); });
  await page.goto(base + '/#record=' + token); await page.waitForTimeout(300); await frame();
  const fromGame = { text: await page.inputValue('#text'), verdict: await page.inputValue('#verdict'), hash: await page.evaluate(() => location.hash) };
  const e12a = fromGame.text.includes('첫 모의 침투') && fromGame.verdict === 'BREACH' && fromGame.hash === '';
  const forged = Buffer.from(JSON.stringify({ v: 1, at: 1, dur: 1, side: 'red', result: 'win', game: 'arena', label: 'x', diff: '', mode: '', note: '', admin: true })).toString('base64url');
  await page.goto(base + '/#record=' + forged); await page.waitForTimeout(300); await frame();
  ev = await lastEvent();
  const e12b = ev.rule === 'R-09' && ev.verdict === 'BLOCKED' && (await page.inputValue('#text')).includes('첫 모의 침투');
  record('E12', '게임 기록 링크(정상 값 → 조작된 값)를 열려 있는 화면에서 받기', e12a && e12b, `정상 반영 ${e12a} · 조작 거부 ${e12b} · 문구 "${fromGame.text.replace('\n', ' / ').slice(0, 30)}"`);


  // ── 카드 4: 템플릿 CRUD ──
  await page.evaluate(() => localStorage.removeItem('ss_studio_templates_v1')); await open();
  for (const n of ['침투 카드', '탐지 카드', '미끼 카드']) { await setText('#text', n + ' 문구'); await setText('#tplName', n); await page.click('#tplCreate'); }
  record('T03-C17', '사용자가 템플릿을 3개 이상 생성할 수 있다', (await tplCount()) === 3, '3개');
  await setText('#text', '다른 내용');
  await page.click('#tplList li:has(.nm:text-is("침투 카드")) [data-act="load"]');
  record('T03-C18', '생성한 템플릿을 다시 불러올 수 있다', (await page.inputValue('#text')) === '침투 카드 문구');
  await setText('#text', '침투 카드 수정본');
  await page.click('#tplList li:has(.nm:text-is("침투 카드")) [data-act="update"]');
  const others = await page.evaluate(() => JSON.parse(localStorage.getItem('ss_studio_templates_v1')).map(t => t.name + '=' + t.text).sort().join('|'));
  record('T03-C19', '생성한 템플릿을 수정할 수 있다', others === '미끼 카드=미끼 카드 문구|침투 카드=침투 카드 수정본|탐지 카드=탐지 카드 문구', '다른 템플릿은 그대로');
  const del = '#tplList li:has(.nm:text-is("탐지 카드")) [data-act="delete"]';
  await page.click(del); await page.click(del);
  const left = await page.evaluate(() => JSON.parse(localStorage.getItem('ss_studio_templates_v1')).map(t => t.name).sort().join('|'));
  record('T03-C20', '생성한 템플릿을 삭제할 수 있다', left === '미끼 카드|침투 카드', left);
  await open();
  const shown = await page.$$eval('#tplList .nm', ns => ns.map(n => n.textContent).sort().join('|'));
  await page.click('#tplList li:has(.nm:text-is("침투 카드")) [data-act="load"]');
  record('T03-C21', '템플릿 변경 결과가 새로고침 뒤 유지된다', shown === '미끼 카드|침투 카드' && (await page.inputValue('#text')) === '침투 카드 수정본', shown);

  // ── 카드 5: JSON 가져오기 ──
  await page.setInputFiles('#tplImport', path.join(ROOT, 'samples/valid-templates.json')); await page.waitForTimeout(200);
  const names = await page.$$eval('#tplList .nm', ns => ns.map(n => n.textContent));
  record('T03-C22', '정상 JSON을 가져오면 템플릿이 복원된다', (await tplCount()) === 5 && names.includes('기만 인텔 카드 (미끼)'), `2개 → ${await tplCount()}개`);
  const snapshot = () => page.evaluate(() => localStorage.getItem('ss_studio_templates_v1'));
  let snap = await snapshot();
  await page.setInputFiles('#tplImport', path.join(ROOT, 'samples/invalid-syntax.json')); await page.waitForTimeout(200);
  ev = await lastEvent(); st = await status('#tplStatus');
  record('T03-C23', '구문 오류 JSON은 저장 전에 거부되고 기존 템플릿이 유지된다', ev.rule === 'R-05' && (await snapshot()) === snap && st.cls.includes('err'), st.text.slice(0, 50));
  await page.setInputFiles('#tplImport', path.join(ROOT, 'samples/invalid-missing-field.json')); await page.waitForTimeout(200);
  ev = await lastEvent(); st = await status('#tplStatus');
  record('T03-C24', '필수 항목이 빠진 JSON은 저장 전에 거부되고 기존 템플릿이 유지된다', ev.rule === 'R-06' && (await snapshot()) === snap && st.text.includes('ratio'), st.text.slice(0, 60));

  // ── 그림 확대·이동 — 가림 사각형이 그림을 따라가는지 ──
  await open();
  await upload('zoom.png', 'image/png', png(1600, 900, x => [40 + (x % 200), 90, 140, 255]));
  await page.evaluate(() => { const e = document.getElementById('dim'); e.value = '0'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  const px = (x, y) => page.evaluate(([x, y]) => { const c = document.getElementById('canvas'); const d = c.getContext('2d').getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data; return d[0] + d[1] + d[2]; }, [x, y]);
  const cb = await page.locator('#canvas').boundingBox();
  const at = (x, y) => [cb.x + cb.width * x, cb.y + cb.height * y];
  await page.click('#redactToggle');
  await page.mouse.move(...at(0.75, 0.10)); await page.mouse.down(); await page.mouse.move(...at(0.85, 0.20), { steps: 3 }); await page.mouse.up();
  await page.click('#redactToggle'); await frame();
  const z0 = await px(0.8, 0.15);
  await page.click('#panToggle');
  await page.mouse.move(...at(0.8, 0.15)); await page.mouse.wheel(0, -400); await page.waitForTimeout(150); await frame();
  const zoomPct = await page.textContent('#imgZoomOut'), z1 = await px(0.8, 0.15);
  await page.mouse.move(...at(0.5, 0.6)); await page.mouse.down(); await page.mouse.move(...at(0.4, 0.6), { steps: 4 }); await page.mouse.up(); await frame();
  const z2 = await px(0.7, 0.15), z2out = await px(0.9, 0.15);
  await page.click('#ratioSeg [data-ratio="4:5"]'); await frame();
  const zd = await download('#dlPng'), zcmp = await diffWithPreview(zd.buf);
  await page.click('#imgReset'); await frame();
  const resetPct = await page.textContent('#imgZoomOut');
  record('EXTRA-6', '그림 확대·이동: 휠 확대와 끌기 뒤에도 가림 사각형이 같은 자리를 덮고, 미리보기=저장 파일',
    z0 < 60 && parseInt(zoomPct) > 150 && z1 < 60 && z2 < 60 && z2out > 150 && zcmp.diff === 0 && resetPct === '100%',
    `확대 ${zoomPct} · 가림 픽셀 밝기 ${z0}/${z1}/${z2} · 가림 밖 ${z2out} · 4:5 다른 픽셀 ${zcmp.diff}개`);
  await page.click('#ratioSeg [data-ratio="1:1"]');

  // ── 공개 전 점검(DLP) — 저장 직전에 개인정보·비밀값을 묻는다 ──
  await open();
  const dlpOpen = () => page.evaluate(() => document.getElementById('dlp').open);
  await setText('#note', '담당자 010-1234-5678 · 대상 8.8.8.8');
  let downloaded = false; const onDl = () => { downloaded = true; }; page.on('download', onDl);
  await page.click('#dlPng'); await page.waitForTimeout(300);
  const d1 = { open: await dlpOpen(), items: await page.$$eval('#dlpList li', ls => ls.map(l => l.textContent)) };
  await page.click('#dlpFix'); await page.waitForTimeout(300);
  const e1 = await lastEvent(), focused = await page.evaluate(() => document.activeElement && document.activeElement.id);
  const storeDump = await page.evaluate(() => localStorage.getItem('ss_studio_events_v1'));
  const noRaw = !storeDump.includes('010-1234-5678') && !storeDump.includes('8.8.8.8') && !d1.items.join('').includes('010-1234-5678');
  const stopped = !downloaded;
  const [dl] = await Promise.all([page.waitForEvent('download'), (async () => { await page.click('#dlPng'); await page.waitForTimeout(200); await page.click('#dlpGo'); })()]);
  const e2 = await page.evaluate(() => { const a = JSON.parse(localStorage.getItem('ss_studio_events_v1')); return a.slice(-2); });
  page.off('download', onDl);
  await setText('#note', '실습 서버 ubuntu-arena 10.66.1.100');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#dlPng')]);
  const labNoDialog = !(await dlpOpen());
  const tplBefore = await tplCount();
  await setText('#tplName', '연락 a.b@example.com'); await page.click('#tplCreate'); await page.waitForTimeout(200);
  const tplDialog = await dlpOpen(); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const tplNotSaved = (await tplCount()) === tplBefore;
  record('EXTRA-7', '공개 전 점검: 전화번호·공인 IP는 저장 전에 묻고(가린 값만 표시·기록), 실습 대역은 막지 않으며, 템플릿 이름도 검사한다',
    d1.open && d1.items.length === 2 && e1.verdict === 'BLOCKED' && e1.rule === 'D-01' && focused === 'note' && stopped && noRaw
      && !!dl && e2.some(e => e.verdict === 'INFO' && e.title.includes('사용자 확인')) && !!dl2 && labNoDialog && tplDialog && tplNotSaved,
    `표시 ${d1.items.length}건 「${(d1.items[0] || '').slice(0, 30)}」 · 멈춤 ${stopped} · 원문 미기록 ${noRaw} · 실습 대역 통과 ${labNoDialog} · 템플릿 이름 검사 ${tplDialog && tplNotSaved}`);
  await setText('#note', ''); await setText('#tplName', '');

  // ── 움직이는 카드(GIF) — 모든 프레임에 가림이 있는지 브라우저 디코더로 프레임마다 확인 ──
  await open();
  await upload('gifsrc.png', 'image/png', png(1600, 900, x => [40 + (x % 200), 90, 140, 255]));
  await page.evaluate(() => { const e = document.getElementById('dim'); e.value = '0'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  {
    const gb = await page.locator('#canvas').boundingBox(), at = (x, y) => [gb.x + gb.width * x, gb.y + gb.height * y];
    await page.click('#redactToggle');
    await page.mouse.move(...at(0.72, 0.08)); await page.mouse.down(); await page.mouse.move(...at(0.92, 0.22), { steps: 3 }); await page.mouse.up();
    await page.click('#redactToggle');
  }
  const gifResults = [];
  for (const scene of ['intro', 'duel']) {
    await page.selectOption('#gifScene', scene);
    const [gd] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#dlGif')]);
    const buf = fs.readFileSync(await gd.path());
    const r = await page.evaluate(async b64 => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const v = await import('/js/validate.js'), gif = await import('/js/gif.js');
      const info = gif.gifInfo(bytes), meta = v.scanMetadata(bytes);
      const dec = new ImageDecoder({ data: bytes, type: 'image/gif' }); await dec.tracks.ready;
      const n = dec.tracks.selectedTrack.frameCount; let darkAll = true, w = 0;
      for (let i = 0; i < n; i++) {
        const { image } = await dec.decode({ frameIndex: i }); w = image.displayWidth;
        const c = new OffscreenCanvas(image.displayWidth, image.displayHeight), g = c.getContext('2d'); g.drawImage(image, 0, 0); image.close();
        const d = g.getImageData(Math.round(c.width * 0.82), Math.round(c.height * 0.15), 1, 1).data;
        if (d[0] + d[1] + d[2] > 60) darkAll = false;
      }
      return { n, w, frames: info.frames, loop: info.loop, meta: meta.count, darkAll };
    }, buf.toString('base64'));
    gifResults.push({ scene, name: gd.suggestedFilename(), ...r });
  }
  const okGif = gifResults.every(g => g.n > 10 && g.n === g.frames && g.w === 540 && g.loop === 0 && g.meta === 0 && g.darkAll && g.name.endsWith('.gif'));
  const lastE = await lastEvent();
  record('EXTRA-8', '움직이는 카드(GIF): 등장·공방 전환 모두 프레임 10장 이상 · 무한 반복 · 메타데이터 0건 · 모든 프레임에 가림',
    okGif && lastE.rule === 'I-07', gifResults.map(g => `${g.scene} ${g.n}프레임 가림 ${g.darkAll ? '전 프레임' : '빠짐'}`).join(' · '));
  await page.click('#redactClear');

  // ── 판정 배지: 진영 입장의 말 · 미끼 회피 ──
  await open();
  const optText = () => page.$$eval('#verdict option', os => os.map(o => o.textContent).join(' / '));
  await page.selectOption('#side', 'red'); const redOpts = await optText();
  await page.selectOption('#side', 'blue'); const blueOpts = await optText();
  await page.selectOption('#side', 'honey'); await page.selectOption('#verdict', 'EVADED'); await frame();
  const evadedSig = await sig();
  await page.selectOption('#verdict', 'TRAPPED'); await frame();
  const trappedSig = await sig();
  record('EXTRA-10', '판정 배지 목록이 진영 입장으로 바뀌고(창: 침투 실패 · 방패: 방어 실패), 미끼 회피(EVADED)를 고를 수 있다',
    redOpts.includes('BLOCKED 침투 실패') && redOpts.includes('BREACH 침투 성공') && blueOpts.includes('BREACH 방어 실패') && blueOpts.includes('BLOCKED 방어 성공') && evadedSig !== trappedSig,
    `창 「${redOpts.slice(0, 40)}」 · 방패 「${blueOpts.slice(0, 40)}」`);
  await page.selectOption('#side', 'red'); await page.selectOption('#verdict', 'BREACH');

  // ── 붙여넣기(Ctrl+V) — 캡처한 그림을 붙여넣으면 파일과 같은 검사를 거쳐 배경이 된다 ──
  await open();
  const pasteBefore = await sig();
  const pasted = await page.evaluate(async () => {
    const c = new OffscreenCanvas(800, 450), g = c.getContext('2d'); g.fillStyle = '#2b8f5a'; g.fillRect(0, 0, 800, 450);
    const blob = await c.convertToBlob({ type: 'image/png' }), dt = new DataTransfer();
    dt.items.add(new File([blob], 'image.png', { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
    const bad = new DataTransfer(); bad.items.add(new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'image.png', { type: 'image/png' }));
    await new Promise(r => setTimeout(r, 400));
    const ok = document.getElementById('fileStatus').textContent;
    document.getElementById('text').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));   // 글자 칸에 붙여넣기는 건드리지 않음
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: bad, bubbles: true }));
    await new Promise(r => setTimeout(r, 400));
    return { ok, bad: document.getElementById('fileStatus').textContent };
  });
  const pasteAfter = await sig(), pe = await lastEvent();
  record('EXTRA-4', '붙여넣기(Ctrl+V): 캡처 그림은 배경이 되고, 위장 파일은 R-01로 거부, 글자 칸에 붙여넣기는 건드리지 않음',
    pasted.ok.includes('PNG 800×450') && pasteAfter !== pasteBefore && pasted.bad.includes('SVG') && pe.rule === 'R-01', `${pasted.ok.slice(0, 22)} · 거부 「${pasted.bad.slice(0, 30)}」`);

  // ── 사용법 대화상자 ──
  await open();
  await page.click('#helpOpen');
  const h1 = await page.evaluate(() => document.getElementById('help').open);
  await page.keyboard.press('Escape');
  const h2 = await page.evaluate(() => document.getElementById('help').open);
  await page.keyboard.press('?');
  const h3 = await page.evaluate(() => document.getElementById('help').open);
  const links = await page.$$eval('#help a[download]', as => as.map(a => a.getAttribute('href')));
  const codes = await Promise.all(links.map(async h => (await page.request.get(base + '/' + h)).status()));
  await page.click('#help a[data-close]:text("정상 기록 링크")'); await page.waitForTimeout(300);
  const h4 = { closed: !(await page.evaluate(() => document.getElementById('help').open)), text: await page.inputValue('#text') };
  record('EXTRA-9', '사용법 버튼·? 키로 열리고 Esc로 닫히며, 테스트 파일·링크가 동작한다',
    h1 && !h2 && h3 && codes.every(c => c === 200) && h4.closed && h4.text.includes('첫 모의 침투'), `테스트 파일 ${codes.filter(c => c === 200).length}/${codes.length}개 열림`);

  record('EXTRA-3', '검사 전체에서 스크립트 오류·CSP 위반이 없다', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));

  await browser.close(); server.close();
  const failed = results.filter(r => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} 통과`);
  if (process.argv.includes('--md')) {
    console.log('\n| ID | 검사 | 결과 | 관찰 |\n|---|---|---|---|');
    for (const r of results) console.log(`| ${r.id} | ${r.name} | ${r.pass ? 'PASS' : 'FAIL'} | ${r.detail.replace(/\|/g, '/')} |`);
  }
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
