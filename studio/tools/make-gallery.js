// 완성 카드 3장을 실제 편집기 화면을 조작해 만든다 (사람이 누르는 것과 같은 경로: 불러오기 → 템플릿 → 가림 → 저장).
//   node studio/tools/make-gallery.js <게임 화면 캡처 폴더>
// 캡처 폴더에는 incident-play.png · arena-blue.png · arena-red.png (직접 만든 게임 「창과 방패」의 화면)이 있어야 한다.
'use strict';
const path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), CAP = process.argv[2];
const CARDS = [
  { file: '01-breach-1x1.png', src: 'incident-play.png', tpl: '침투 보고 카드 (창)', fit: 'cover', dim: '0.55',
    tag: '경로 A · T1110.001 · 정찰', text: '열린 문부터 찾는다\n22번 · 80번 포트', note: '사건 조사실 「첫 모의 침투」 — nmap 정찰로 SSH·HTTP 서비스가 열려 있음을 확인.',
    redact: [[0.80, 0.555, 0.185, 0.04], [0.80, 0.70, 0.185, 0.04]] },   // 터미널에서 대상 주소가 찍힌 줄 두 곳을 가린다
  { file: '02-blocked-4x5.png', src: 'arena-blue.png', tpl: '탐지 경보 카드 (방패)', fit: 'cover', dim: '0.5' },
  { file: '03-trapped-9x16.png', src: 'arena-red.png', tpl: '기만 인텔 카드 (미끼)', fit: 'cover', dim: '0.8' }
];
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '8767', '-d', ROOT], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  const b = await chromium.launch(), page = await (await b.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true })).newPage();
  await page.goto('http://localhost:8767/'); await page.waitForSelector('html[data-ready="1"]');
  await page.click('#tplStarter'); await page.waitForSelector('#tplList li[data-id]');
  const set = (id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }, [id, v]);
  const manifest = [];
  for (const c of CARDS) {
    await page.setInputFiles('#fileInput', path.join(CAP, c.src)); await page.waitForTimeout(600);
    await page.click(`#tplList li:has(.nm:text-is("${c.tpl}")) [data-act="load"]`);
    await set('fit', c.fit); await set('dim', c.dim);
    for (const k of ['tag', 'text', 'note']) if (c[k]) await set(k, c[k]);
    if (c.redact) {
      await page.click('#redactToggle');
      const box = await page.locator('#canvas').boundingBox();
      for (const [x, y, w, h] of c.redact) { await page.mouse.move(box.x + box.width * x, box.y + box.height * y); await page.mouse.down(); await page.mouse.move(box.x + box.width * (x + w), box.y + box.height * (y + h), { steps: 3 }); await page.mouse.up(); }
      await page.click('#redactToggle');
    }
    await page.waitForTimeout(200);
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#dlPng')]);
    fs.copyFileSync(await d.path(), path.join(ROOT, 'gallery', c.file));
    await page.click('#tab-ev');
    const ev = await page.$$eval('#evList dd', ds => ds.map(d => d.textContent));
    await page.click('#tab-tpl');
    manifest.push({ file: c.file, evidence: ev });
    console.log(c.file, ev.join(' | '));
  }
  await b.close(); srv.kill();
})();
