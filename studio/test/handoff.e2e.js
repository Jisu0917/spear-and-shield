// 게임 → 스튜디오 그림 전달 — 실제 출처로 돌리는 브라우저 검사 (Playwright)
//   node studio/test/handoff.e2e.js
//
// 게임(https://spear-and-shield-online.onrender.com)과 스튜디오(https://jisu0917.github.io/spear-and-shield/)를
// 그 주소 그대로 띄우되, 내용은 이 저장소의 파일로 응답한다(page.route). 그래서 브라우저가 진짜 교차 출처 규칙을 적용한다.
// 공격자 페이지(https://evil.example)가 스튜디오를 열고 그림을 밀어 넣는 경우도 함께 본다.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const REPO = path.join(__dirname, '..', '..');
const GAME = 'https://spear-and-shield-online.onrender.com', STUDIO = 'https://jisu0917.github.io/spear-and-shield/';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif' };
const serve = (root, prefix) => async route => {
  let p = decodeURIComponent(new URL(route.request().url()).pathname.slice(prefix.length)) || 'index.html';
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(root, path.normalize(p));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: 'nf' });
  route.fulfill({ status: 200, headers: { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' }, body: fs.readFileSync(file) });
};
const results = [];
const record = (id, name, pass, detail = '') => { results.push(pass); console.log(`${pass ? 'PASS' : 'FAIL'}  ${id}  ${name}${detail ? '  — ' + detail : ''}`); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route(GAME + '/**', serve(path.join(REPO, 'online/public'), '/'));
  await ctx.route('https://jisu0917.github.io/spear-and-shield/**', serve(path.join(REPO, 'studio'), '/spear-and-shield/'));
  await ctx.route('https://evil.example/**', route => route.fulfill({ status: 200, headers: { 'content-type': 'text/html' }, body: '<!doctype html><title>evil</title><p>evil</p>' }));
  await ctx.addInitScript(() => { try { if (location.hostname === 'jisu0917.github.io') localStorage.setItem('ss_studio_seen_help', '1'); } catch (e) {} });
  const studioState = p => p.evaluate(() => ({
    events: JSON.parse(localStorage.getItem('ss_studio_events_v1') || '[]').map(e => `${e.verdict} ${e.rule} ${e.title} ${e.detail}`),
    status: document.getElementById('fileStatus').textContent, hasImage: !document.getElementById('imageRemove').disabled,
    text: document.getElementById('text').value
  }));
  const waitFor = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return null; await new Promise(r => setTimeout(r, 200)); } };

  // ── H1: 게임이 찍은 결과 화면이 스튜디오 배경으로 들어온다 ──
  const game = await ctx.newPage();
  const gameErrs = []; game.on('pageerror', e => gameErrs.push(String(e)));
  await game.goto(GAME + '/incident.html'); await game.waitForFunction(() => window.SSKit && window.THREE, null, { timeout: 30000 });
  await game.evaluate(() => {
    const e = SSKit.log.add('ss_log_incident', { dur: 192, side: 'red', result: 'win', diff: 'easy', mode: 'story', label: '🗡️ 첫 모의 침투', note: '' });
    SSKit.snapshot(e.at, () => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d'); g.fillStyle = '#2b8f5a'; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#f2b33d'; g.fillRect(100, 100, 300, 200); return c; });
  });
  await game.waitForTimeout(400);
  await game.click('#recBtn'); await game.waitForTimeout(300);
  const [studio] = await Promise.all([ctx.waitForEvent('page'), game.click('#recCard')]);
  await studio.waitForSelector('html[data-ready="1"]', { timeout: 20000 });
  const got = await waitFor(async () => { const s = await studioState(studio); return s.events.some(e => e.startsWith('PASS I-08')) ? s : null; });
  const s1 = got || await studioState(studio);
  await studio.bringToFront(); await studio.waitForTimeout(500);   // 뒤에 있는 탭은 브라우저가 다시 그리기를 미룬다
  const px = await studio.evaluate(() => { const c = document.getElementById('canvas'), d = c.getContext('2d').getImageData(c.width - 60, 140, 1, 1).data; return [d[0], d[1], d[2]]; });
  record('H1', '게임 결과 화면이 출처·창·일회용 값·형식 검사를 거쳐 스튜디오 배경으로 들어온다',
    !!got && s1.hasImage && s1.text.includes('첫 모의 침투') && px[1] > px[0] && px[1] > px[2] && s1.events.some(e => e.startsWith('PASS I-01')),
    `${s1.status.slice(0, 40)} · 배경 픽셀 ${px} · ${s1.events.filter(e => /I-0[148]/.test(e)).map(e => e.split(' ').slice(0, 2).join(' ')).join(', ')}`);

  // ── H2: 공격자 페이지가 스튜디오를 열고 그림을 밀어 넣으면 거부(R-11)하고 그림을 쓰지 않는다 ──
  const evil = await ctx.newPage();
  await evil.goto('https://evil.example/');
  const token = await studio.evaluate(async () => (await import('./js/validate.js')).encodeRecord({ v: 1, at: 1, dur: 1, side: 'red', result: 'win', game: 'arena', label: '정상처럼 보이는 기록', diff: '', mode: '', note: '' }));
  const [victim] = await Promise.all([ctx.waitForEvent('page'), evil.evaluate(t => { window.w = window.open('https://jisu0917.github.io/spear-and-shield/#record=' + t + '&h=EVILnonceEVILnonce1234', '_blank'); }, token)]);
  await victim.waitForSelector('html[data-ready="1"]', { timeout: 20000 });
  const readySeen = await evil.evaluate(() => new Promise(res => { let seen = false; addEventListener('message', () => { seen = true; }); setTimeout(() => res(seen), 1500); }));
  await evil.evaluate(async () => {
    const c = new OffscreenCanvas(64, 64), g = c.getContext('2d'); g.fillStyle = '#ff00ff'; g.fillRect(0, 0, 64, 64);
    const bytes = await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer();
    window.w.postMessage({ type: 'ss-card-handoff', v: 1, nonce: 'EVILnonceEVILnonce1234', image: { mime: 'image/png', bytes } }, '*', [bytes]);
  });
  const blocked = await waitFor(async () => { const s = await studioState(victim); return s.events.some(e => e.startsWith('BLOCKED R-11')) ? s : null; }, 8000);
  const s2 = blocked || await studioState(victim);
  record('H2', '다른 출처(evil.example)가 연 스튜디오에 그림을 밀어 넣으면 R-11로 거부하고 그림을 쓰지 않는다',
    !!blocked && !s2.hasImage && !readySeen, `「준비」 신호가 공격자에게 감 ${readySeen} · 그림 적용 ${s2.hasImage} · ${s2.events.filter(e => /R-11/.test(e))[0] || ''}`);

  // ── H3: 게임 출처라도 일회용 값이 다르면 거부(R-12) ──
  const game2 = await ctx.newPage();
  await game2.goto(GAME + '/incident.html'); await game2.waitForFunction(() => window.SSKit, null, { timeout: 30000 });
  const [victim2] = await Promise.all([ctx.waitForEvent('page'), game2.evaluate(t => { window.w = window.open('https://jisu0917.github.io/spear-and-shield/#record=' + t + '&h=RightNonceRightNonce12', '_blank'); }, token)]);
  await victim2.waitForSelector('html[data-ready="1"]', { timeout: 20000 });
  await game2.evaluate(async () => {
    const c = new OffscreenCanvas(64, 64), g = c.getContext('2d'); g.fillStyle = '#ff00ff'; g.fillRect(0, 0, 64, 64);
    const bytes = await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer();
    window.w.postMessage({ type: 'ss-card-handoff', v: 1, nonce: 'WrongNonceWrongNonce1', image: { mime: 'image/png', bytes } }, 'https://jisu0917.github.io', [bytes]);
  });
  const blocked2 = await waitFor(async () => { const s = await studioState(victim2); return s.events.some(e => e.startsWith('BLOCKED R-12')) ? s : null; }, 8000);
  const s3 = blocked2 || await studioState(victim2);
  record('H3', '게임 출처에서 왔어도 일회용 값이 다르면 R-12로 거부한다', !!blocked2 && !s3.hasImage, (s3.events.filter(e => /R-12/.test(e))[0] || '').slice(0, 60));

  // ── H5: 게임 하이라이트 장면 묶음 → 「게임 하이라이트」 GIF 배경이 장면마다 바뀐다 ──
  const game3 = await ctx.newPage(); game3.on('pageerror', e => gameErrs.push(String(e)));
  await game3.goto(GAME + '/incident.html'); await game3.waitForFunction(() => window.SSKit && window.THREE, null, { timeout: 30000 });
  await game3.evaluate(async () => {
    SSKit.hl.reset({ keep: 12, w: 640, delay: 10 });
    const colors = ['#c0392b', '#d35400', '#f39c12', '#27ae60', '#16a085', '#2980b9', '#8e44ad', '#2c3e50'];
    for (const col of colors) { SSKit.hl.capture(() => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 1280, 720); return c; }); await new Promise(r => setTimeout(r, 60)); }
    const e = SSKit.log.add('ss_log_incident', { dur: 95, side: 'red', result: 'win', diff: 'easy', mode: 'story', label: '하이라이트 검사', note: '' });
    SSKit.snapshot(e.at, () => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; c.getContext('2d').fillStyle = '#555'; c.getContext('2d').fillRect(0, 0, 1280, 720); return c; });
    SSKit.hl.freeze(e.at);
  });
  await game3.waitForTimeout(800);
  await game3.click('#recBtn'); await game3.waitForTimeout(300);
  const [hlStudio] = await Promise.all([ctx.waitForEvent('page'), game3.click('#recCard')]);
  await hlStudio.waitForSelector('html[data-ready="1"]', { timeout: 20000 });
  // 모든 스튜디오 탭이 같은 저장소(로그)를 쓰므로, 이 탭에 하이라이트가 들어왔는지는 장면 목록으로 확인한다
  const gotHl = await waitFor(() => hlStudio.evaluate(() => { const o = document.querySelector('#gifScene option[value="highlight"]'); return !o.disabled && o.textContent.includes('8장'); }));
  await hlStudio.bringToFront();
  const sceneOk = await hlStudio.evaluate(() => { const o = document.querySelector('#gifScene option[value="highlight"]'); return { enabled: !o.disabled, selected: document.getElementById('gifScene').value, label: o.textContent }; });
  const previewAt = v => hlStudio.evaluate(async v => {
    const e = document.getElementById('hlScrub'); e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const c = document.getElementById('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', d))].slice(0, 6).join('.');
  }, v);
  const pv = [await previewAt(-1), await previewAt(3), await previewAt(5)];
  const previewPx = pv;
  const [gd] = await Promise.all([hlStudio.waitForEvent('download', { timeout: 60000 }), hlStudio.click('#dlGif')]);
  const gbuf = fs.readFileSync(await gd.path());
  const gifCheck = await hlStudio.evaluate(async b64 => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const dec = new ImageDecoder({ data: bytes, type: 'image/gif' }); await dec.tracks.ready;
    const n = dec.tracks.selectedTrack.frameCount, seen = new Set();
    for (let i = 0; i < n; i++) { const { image } = await dec.decode({ frameIndex: i }); const c = new OffscreenCanvas(image.displayWidth, image.displayHeight), g = c.getContext('2d'); g.drawImage(image, 0, 0); image.close(); const d = g.getImageData(c.width - 20, 70, 1, 1).data; seen.add(`${d[0] >> 4},${d[1] >> 4},${d[2] >> 4}`); }
    return { n, distinctBg: seen.size };
  }, gbuf.toString('base64'));
  record('H5', '게임 하이라이트 8장 → 「게임 하이라이트」 장면이 켜지고, 장면 미리보기·GIF 배경이 장면마다 바뀐다',
    !!gotHl && sceneOk.label.includes('8장') && sceneOk.enabled && sceneOk.selected === 'highlight' && new Set(pv).size === 3 && gifCheck.n >= 9 && gifCheck.distinctBg >= 5,
    `${sceneOk.label} · 미리보기(정지·4번째·6번째) 서로 다름 ${new Set(pv).size === 3} · GIF ${gifCheck.n}프레임 · 배경 색 ${gifCheck.distinctBg}가지 · ${gd.suggestedFilename()}`);

  // ── H6: 하이라이트 중 한 장이 위장 파일이면 하이라이트 전체를 버리고 정지 그림만 쓴다 ──
  const game4 = await ctx.newPage();
  await game4.goto(GAME + '/incident.html'); await game4.waitForFunction(() => window.SSKit, null, { timeout: 30000 });
  const NONCE6 = 'HighlightNonce1234567890';
  const [v6] = await Promise.all([ctx.waitForEvent('page'), game4.evaluate(([t, n]) => {
    window.w = window.open('https://jisu0917.github.io/spear-and-shield/#record=' + t + '&h=' + n, '_blank');
    window.addEventListener('message', async ev => {
      if (ev.source !== window.w || !ev.data || ev.data.type !== 'ss-card-ready') return;
      const jpg = async col => { const c = new OffscreenCanvas(320, 180), g = c.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 320, 180); return (await c.convertToBlob({ type: 'image/jpeg' })).arrayBuffer(); };
      const fake = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').buffer;
      const frames = [await jpg('#f00'), fake, await jpg('#00f')], still = await jpg('#0a0');
      window.w.postMessage({ type: 'ss-card-handoff', v: 2, nonce: n, image: { mime: 'image/jpeg', bytes: still }, highlight: { mime: 'image/jpeg', delay: 10, frames } }, 'https://jisu0917.github.io', [still, ...frames]);
    });
  }, [token, NONCE6])]);
  await v6.waitForSelector('html[data-ready="1"]', { timeout: 20000 });
  const s6 = await waitFor(async () => { const st = await studioState(v6); return st.events.some(e => e.includes('하이라이트 장면을 쓰지 않습니다')) ? st : null; }, 15000) || await studioState(v6);
  const opt6 = await v6.evaluate(() => document.querySelector('#gifScene option[value="highlight"]').disabled);
  record('H6', '하이라이트 중 한 장이 위장 SVG면 하이라이트 전체를 버리고(R-01) 정지 그림만 쓴다',
    s6.hasImage && s6.events.some(e => e.startsWith('PASS I-08')) && s6.events.some(e => e.startsWith('BLOCKED R-01') && e.includes('하이라이트')) && opt6,
    (s6.events.find(e => e.includes('하이라이트 장면을')) || JSON.stringify({ img: s6.hasImage, opt6, ev: s6.events.slice(-4).map(e => e.slice(0, 60)) })).slice(0, 400));

  // ── H7: 16초 하이라이트(128장) — 한 장씩 압축해 끝까지 만들어지고, 「마지막 4초」로 줄일 수 있다 ──
  const game5 = await ctx.newPage(); game5.on('pageerror', e => gameErrs.push(String(e)));
  await game5.goto(GAME + '/incident.html'); await game5.waitForFunction(() => window.SSKit && window.THREE, null, { timeout: 30000 });
  await game5.evaluate(async () => {
    SSKit.hl.reset({ keep: 140, w: 640, delay: 13 });
    for (let k = 0; k < 128; k++) {
      SSKit.hl.capture(() => {                                  // 실제 장면처럼 화면 전체가 조금씩 바뀌는 그림
        const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d');
        const gr = g.createLinearGradient(0, 0, 1280, 720); gr.addColorStop(0, `hsl(${(k * 3) % 360},45%,35%)`); gr.addColorStop(1, `hsl(${(k * 3 + 120) % 360},45%,55%)`);
        g.fillStyle = gr; g.fillRect(0, 0, 1280, 720);
        for (let j = 0; j < 30; j++) { g.fillStyle = `hsla(${(j * 37) % 360},60%,60%,.8)`; g.beginPath(); g.arc((j * 97 + k * 9) % 1280, (j * 53 + k * 5) % 720, 18 + (j % 5) * 6, 0, Math.PI * 2); g.fill(); }
        return c;
      });
      if (k % 8 === 7) await new Promise(r => setTimeout(r, 30));
    }
    const e = SSKit.log.add('ss_log_incident', { dur: 300, side: 'red', result: 'win', diff: 'easy', mode: 'story', label: '16초 하이라이트', note: '' });
    SSKit.snapshot(e.at, () => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; c.getContext('2d').fillStyle = '#345'; c.getContext('2d').fillRect(0, 0, 1280, 720); return c; });
    SSKit.hl.freeze(e.at);
  });
  await game5.waitForTimeout(1500);
  await game5.click('#recBtn'); await game5.waitForTimeout(300);
  const [st7] = await Promise.all([ctx.waitForEvent('page'), game5.click('#recCard')]);
  await st7.waitForSelector('html[data-ready="1"]', { timeout: 20000 });
  await waitFor(() => st7.evaluate(() => { const o = document.querySelector('#gifScene option[value="highlight"]'); return !o.disabled && o.textContent.includes('128장'); }), 30000);
  await st7.bringToFront();
  const lbl7 = await st7.$eval('#gifScene option[value="highlight"]', o => o.textContent);
  const t7 = Date.now();
  const [g7] = await Promise.all([st7.waitForEvent('download', { timeout: 180000 }), st7.click('#dlGif')]);
  const sec7 = ((Date.now() - t7) / 1000).toFixed(1), buf7 = fs.readFileSync(await g7.path());
  const info7 = await st7.evaluate(async b64 => { const g = await import('./js/gif.js'); const i = g.gifInfo(Uint8Array.from(atob(b64), c => c.charCodeAt(0))); return { frames: i.frames, secs: i.delays.reduce((a, b) => a + b, 0) / 100 }; }, buf7.toString('base64'));
  await st7.selectOption('#hlLen', '4');
  const [g7b] = await Promise.all([st7.waitForEvent('download', { timeout: 120000 }), st7.click('#dlGif')]);
  const buf7b = fs.readFileSync(await g7b.path());
  const info7b = await st7.evaluate(async b64 => { const g = await import('./js/gif.js'); const i = g.gifInfo(Uint8Array.from(atob(b64), c => c.charCodeAt(0))); return { frames: i.frames, secs: i.delays.reduce((a, b) => a + b, 0) / 100 }; }, buf7b.toString('base64'));
  record('H7', '16초 하이라이트(128장)가 한 장씩 압축돼 끝까지 만들어지고, 「마지막 4초」로 줄일 수 있다',
    lbl7.includes('128장') && info7.frames >= 128 && info7.secs >= 16 && info7b.frames >= 30 && info7b.frames < 40,
    `${lbl7} · 16초 GIF ${info7.frames}프레임 ${info7.secs}초 ${(buf7.length / 1048576).toFixed(1)}MB ${sec7}초 걸림 · 4초 GIF ${info7b.frames}프레임 ${(buf7b.length / 1048576).toFixed(2)}MB`);

  // ── H8: 하이라이트가 상한(16MB)을 넘어도 정지 그림은 쓴다(하이라이트만 R-12로 버림) — 세로 화면 휴대폰에서 실제로 난 일 ──
  const fakeGame = async (nonce, build, skipReady = 0) => {
    const g = await ctx.newPage();
    await g.goto(GAME + '/incident.html'); await g.waitForFunction(() => window.SSKit, null, { timeout: 30000 });
    const [v] = await Promise.all([ctx.waitForEvent('page'), g.evaluate(([t, n, src, skip]) => {
      window.w = window.open('https://jisu0917.github.io/spear-and-shield/#record=' + t + '&h=' + n, '_blank');
      let seen = 0;
      window.addEventListener('message', async ev => {
        if (ev.source !== window.w || !ev.data || ev.data.type !== 'ss-card-ready') return;
        if (seen++ < skip) return;                       // 잠든 탭처럼 처음 몇 번은 답하지 않는다
        if (window.sent) return; window.sent = true;
        const jpg = async col => { const c = new OffscreenCanvas(320, 180), x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 320, 180); return (await c.convertToBlob({ type: 'image/jpeg' })).arrayBuffer(); };
        const msg = await (new Function('jpg', 'n', 'return (' + src + ')(jpg, n)'))(jpg, n);
        window.w.postMessage(msg, 'https://jisu0917.github.io', [msg.image.bytes, ...(msg.highlight ? msg.highlight.frames : [])]);
      });
    }, [token, nonce, build.toString(), skipReady])]);
    await v.waitForSelector('html[data-ready="1"]', { timeout: 20000 });
    return { g, v };
  };
  const { v: v8 } = await fakeGame('OversizeNonce12345678901', async (jpg, n) => {
    const frames = Array.from({ length: 41 }, () => new ArrayBuffer(400 * 1024));   // 41 × 400KB = 16.4MB
    return { type: 'ss-card-handoff', v: 2, nonce: n, image: { mime: 'image/jpeg', bytes: await jpg('#0a0') }, highlight: { mime: 'image/jpeg', delay: 10, frames } };
  });
  const s8 = await waitFor(async () => { const st = await studioState(v8); return st.hasImage && st.events.some(e => e.startsWith('BLOCKED R-12') && e.includes('16MB')) ? st : null; }, 15000) || await studioState(v8);
  record('H8', '하이라이트가 상한을 넘으면 하이라이트만 버리고(R-12) 결과 화면 그림은 배경으로 쓴다',
    s8.hasImage && s8.events.some(e => e.startsWith('PASS I-08')) && s8.events.some(e => e.startsWith('BLOCKED R-12') && e.includes('16MB')),
    (s8.events.find(e => e.startsWith('BLOCKED R-12') && e.includes('16MB')) || JSON.stringify({ img: s8.hasImage, ev: s8.events.slice(-4) })).slice(0, 200));

  // ── H9: 게임 탭이 잠들어 첫 「준비」 신호에 답하지 못해도(휴대폰), 스튜디오가 다시 알려 결국 받는다 ──
  const t9 = Date.now();
  const { v: v9 } = await fakeGame('SleepyTabNonce1234567890', async (jpg, n) => ({ type: 'ss-card-handoff', v: 1, nonce: n, image: { mime: 'image/jpeg', bytes: await jpg('#0a0') } }), 2);
  const s9 = await waitFor(async () => { const st = await studioState(v9); return st.hasImage ? st : null; }, 20000) || await studioState(v9);
  record('H9', '게임 탭이 처음 두 번의 「준비」 신호에 답하지 못해도 스튜디오가 다시 알려 그림을 받는다',
    s9.hasImage && s9.events.some(e => e.startsWith('PASS I-08')), `받음 ${s9.hasImage} · ${((Date.now() - t9) / 1000).toFixed(1)}초`);

  // ── H10: 세로 화면(휴대폰)에서 찍은 하이라이트도 긴 변 640px 안으로 줄여 보낸다(실제 게임 코드) ──
  const game10 = await ctx.newPage(); game10.on('pageerror', e => gameErrs.push(String(e)));
  await game10.goto(GAME + '/incident.html'); await game10.waitForFunction(() => window.SSKit, null, { timeout: 30000 });
  await game10.evaluate(async () => {
    SSKit.hl.reset({ keep: 140, w: 640, delay: 13 });
    for (let k = 0; k < 6; k++) SSKit.hl.capture(() => { const c = document.createElement('canvas'); c.width = 1170; c.height = 2532; const g = c.getContext('2d'); g.fillStyle = `hsl(${k * 50},50%,40%)`; g.fillRect(0, 0, 1170, 2532); return c; });
    const e = SSKit.log.add('ss_log_incident', { dur: 30, side: 'red', result: 'win', diff: 'easy', mode: 'story', label: '세로 화면', note: '' });
    SSKit.snapshot(e.at, () => { const c = document.createElement('canvas'); c.width = 1170; c.height = 2532; c.getContext('2d').fillStyle = '#345'; c.getContext('2d').fillRect(0, 0, 1170, 2532); return c; });
    SSKit.hl.freeze(e.at);
  });
  await game10.waitForTimeout(800);
  await game10.click('#recBtn'); await game10.waitForTimeout(300);
  const [st10] = await Promise.all([ctx.waitForEvent('page'), game10.click('#recCard')]);
  await st10.waitForSelector('html[data-ready="1"]', { timeout: 20000 });
  const s10 = await waitFor(async () => { const st = await studioState(st10); return st.events.find(e => e.startsWith('PASS I-10') && e.includes('6장')) ? st : null; }, 20000) || await studioState(st10);
  const ev10 = s10.events.find(e => e.startsWith('PASS I-10') && e.includes('6장')) || '';
  const m10 = ev10.match(/(\d+)×(\d+)px/);
  record('H10', '세로 화면 하이라이트는 긴 변 640px로 줄여 보낸다(결과 화면 그림과 함께 도착)',
    s10.hasImage && !!m10 && Math.max(+m10[1], +m10[2]) === 640 && +m10[1] < +m10[2], (ev10 || JSON.stringify(s10.events.slice(-3))).slice(0, 200));

  record('H4', '게임 페이지 스크립트 오류 없음', gameErrs.length === 0, gameErrs.slice(0, 2).join(' | '));
  await browser.close();
  const ok = results.filter(Boolean).length;
  console.log(`\n${ok}/${results.length} 통과`);
  process.exit(ok === results.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
