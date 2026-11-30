const { chromium } = require('playwright');
const fs = require('fs');
const { spawn } = require('child_process');
const SP = '/tmp/claude-0/-home-user-spear-and-shield/ffcc38a1-8687-5443-8fed-1443fb778b20/scratchpad';
const THREE = { 'three.min.js': SP + '/three/package/build/three.min.js', 'GLTFLoader.js': SP + '/three/package/examples/js/loaders/GLTFLoader.js', 'SkeletonUtils.js': SP + '/three/package/examples/js/utils/SkeletonUtils.js' };
const HOOK = "window.__g={role:()=>NET.role,player:()=>PLAYER,over:()=>!!(S&&S.over),win:()=>({cap:!!S.captured,rw:!!ENT.red.win,bw:!!ENT.blue.win}),hostCapEnd:()=>{if(NET.role==='host'){S.captured=true;endGame();}},term:()=>!document.getElementById('term').hidden};function boot(){";
fs.writeFileSync(__dirname + '/public/_test.html', fs.readFileSync(__dirname + '/public/arena.html', 'utf8').replace('Math.min(.05,(now-last)/1000)', 'Math.min(.2,(now-last)/1000)').replace('function boot(){', HOOK));
async function setup(p) { for (const [n, f] of Object.entries(THREE)) await p.route('**/' + n, r => r.fulfill({ body: fs.readFileSync(f), contentType: 'application/javascript' })); await p.route('https://fonts.**', r => r.abort()); }
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = spawn('node', ['server.js'], { cwd: __dirname, env: { ...process.env, PORT: '8095' } });
  srv.stderr.on('data', d => process.stdout.write('[srv-err]' + d));
  await wait(700);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const H = await b.newPage({ viewport: { width: 900, height: 640 } }); const G = await b.newPage({ viewport: { width: 900, height: 640 } });
  const errs = []; H.on('pageerror', e => errs.push('H ' + e.message)); G.on('pageerror', e => errs.push('G ' + e.message));
  await setup(H); await setup(G);
  await H.goto('http://localhost:8095/_test.html'); await H.waitForSelector('#title:not([hidden])', { timeout: 90000 });
  await G.goto('http://localhost:8095/_test.html'); await G.waitForSelector('#title:not([hidden])', { timeout: 90000 });
  // reproduce user's setup: HOST = 방패(defender), GUEST = 창(attacker)
  await H.click('#startGame'); await wait(300); await H.click('#netBtn'); await wait(150); await H.click('#netHostB'); await wait(600);
  const code = await H.$eval('#netMsg b', e => e.textContent);
  await G.click('#startGame'); await wait(300); await G.click('#netBtn'); await wait(150); await G.fill('#netCode', code); await G.click('#netJoin'); await wait(1500);
  console.log('roles H/G:', await H.evaluate(() => window.__g.player()), '/', await G.evaluate(() => window.__g.player()), '(expect blue / red)');
  // BUG 2: guest (attacker) presses Q -> recon panel should open on guest
  await G.evaluate(() => { try { document.activeElement && document.activeElement.blur(); } catch (e) {} });
  await G.keyboard.press('q'); await wait(600);
  console.log('SCAN: guest recon panel open =', await G.evaluate(() => window.__g.term()), '(expect true)');
  await G.keyboard.press('Escape'); await wait(300);
  // BUG 1: attacker (guest) captures -> host ends match. Both should agree guest(red) WON.
  await H.evaluate(() => window.__g.hostCapEnd()); await wait(1200);
  const hw = await H.evaluate(() => window.__g.win()), gw = await G.evaluate(() => window.__g.win());
  console.log('host over/win:', await H.evaluate(() => window.__g.over()), JSON.stringify(hw));
  console.log('guest over/win:', await G.evaluate(() => window.__g.over()), JSON.stringify(gw));
  console.log('VERDICT ok =', gw.cap === true && gw.rw === true && gw.bw === false, '(guest=red attacker won: cap&redWin true, blueWin false)');
  console.log('errs:', errs.slice(0, 8).join(' | '));
  fs.unlinkSync(__dirname + '/public/_test.html');
  await b.close(); srv.kill(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
