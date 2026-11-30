const { chromium } = require('playwright');
const fs = require('fs');
const { spawn } = require('child_process');
const SP = '/tmp/claude-0/-home-user-spear-and-shield/ffcc38a1-8687-5443-8fed-1443fb778b20/scratchpad';
const THREE = { 'three.min.js': SP + '/three/package/build/three.min.js', 'GLTFLoader.js': SP + '/three/package/examples/js/loaders/GLTFLoader.js', 'SkeletonUtils.js': SP + '/three/package/examples/js/utils/SkeletonUtils.js' };
const HOOK = "window.__g={net:()=>({on:NET.on,role:NET.role,side:NET.side,code:NET.code,peer:NET.peer}),mode:()=>MODE,player:()=>PLAYER,snap:()=>!!NET.snap,ent:()=>({rx:+ENT.red.x.toFixed(2),rz:+ENT.red.z.toFixed(2),bx:+ENT.blue.x.toFixed(2),bz:+ENT.blue.z.toFixed(2)}),sc:()=>S?{sla:Math.round(S.sla),al:S.alarms,t:+S.t.toFixed(1),over:!!S.over}:null};function boot(){";
// 훅을 넣은 테스트 페이지를 서버가 직접 서빙하도록 기록(문서를 route.fulfill 하면 Playwright에서 WS가 막힘)
fs.writeFileSync(__dirname + '/public/_test.html', fs.readFileSync(__dirname + '/public/arena.html', 'utf8').replace('function boot(){', HOOK));
async function setup(page) {
  for (const [name, f] of Object.entries(THREE)) await page.route('**/' + name, r => r.fulfill({ body: fs.readFileSync(f), contentType: 'application/javascript' }));
  await page.route('https://fonts.**', r => r.abort());
}
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }
(async () => {
  const srv = spawn('node', ['server.js'], { cwd: __dirname, env: { ...process.env, PORT: '8098' } });
  srv.stderr.on('data', d => process.stdout.write('[srv-err]' + d));
  await wait(700);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const H = await b.newPage({ viewport: { width: 1000, height: 700 } });
  const G = await b.newPage({ viewport: { width: 1000, height: 700 } });
  const errs = [];
  H.on('pageerror', e => errs.push('H ' + e.message)); G.on('pageerror', e => errs.push('G ' + e.message));
  await setup(H); await setup(G);
  await H.goto('http://localhost:8098/_test.html'); await H.waitForSelector('#title:not([hidden])', { timeout: 90000 });
  await G.goto('http://localhost:8098/_test.html'); await G.waitForSelector('#title:not([hidden])', { timeout: 90000 });
  // host: enter, open online, create room as red
  await H.click('#startGame'); await wait(300); await H.click('#netBtn'); await wait(200); await H.click('#netHostR'); await wait(1200);
  console.log('H netMsg:', await H.$eval('#netMsg', e => e.innerHTML).catch(() => 'no #netMsg'));
  console.log('H net state:', JSON.stringify(await H.evaluate(() => window.__g ? window.__g.net() : 'no __g')));
  const code = await H.$eval('#netMsg b', e => e.textContent).catch(() => null);
  console.log('room code:', code);
  if (!code) { console.log('errs:', errs.slice(0, 8).join(' | ')); await b.close(); srv.kill(); process.exit(1); }
  // guest: enter, open online, join
  await G.click('#startGame'); await wait(300); await G.click('#netBtn'); await wait(200);
  await G.fill('#netCode', code); await G.click('#netJoin'); await wait(1800);
  console.log('H net:', JSON.stringify(await H.evaluate(() => window.__g.net())), 'mode:', await H.evaluate(() => window.__g.mode()), 'player:', await H.evaluate(() => window.__g.player()));
  console.log('G net:', JSON.stringify(await G.evaluate(() => window.__g.net())), 'mode:', await G.evaluate(() => window.__g.mode()), 'player:', await G.evaluate(() => window.__g.player()));
  await wait(600);
  console.log('G snap present:', await G.evaluate(() => window.__g.snap()));
  // guest (blue defender) sends a move click via canvas -> host should move blue entity
  const bBefore = await H.evaluate(() => window.__g.ent());
  const rc = await G.$eval('canvas', c => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await G.mouse.click(rc.x + rc.w * 0.5, rc.y + rc.h * 0.62);
  await wait(1400);
  const bAfter = await H.evaluate(() => window.__g.ent());
  console.log('host blue before:', JSON.stringify(bBefore), 'after guest click:', JSON.stringify(bAfter));
  // host (red) moves itself; guest should see red move
  const gR1 = await G.evaluate(() => window.__g.ent());
  const rch = await H.$eval('canvas', c => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await H.mouse.click(rch.x + rch.w * 0.42, rch.y + rch.h * 0.5);
  await wait(1600);
  const gR2 = await G.evaluate(() => window.__g.ent());
  console.log('guest-view red before host move:', JSON.stringify(gR1), 'after:', JSON.stringify(gR2));
  console.log('G score synced:', JSON.stringify(await G.evaluate(() => window.__g.sc())));
  console.log('errs:', errs.slice(0, 8).join(' | '));
  await b.close(); srv.kill(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
