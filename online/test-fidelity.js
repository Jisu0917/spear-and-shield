const { chromium } = require('playwright');
const fs = require('fs');
const { spawn } = require('child_process');
const SP = '/tmp/claude-0/-home-user-spear-and-shield/ffcc38a1-8687-5443-8fed-1443fb778b20/scratchpad';
const THREE = { 'three.min.js': SP + '/three/package/build/three.min.js', 'GLTFLoader.js': SP + '/three/package/examples/js/loaders/GLTFLoader.js', 'SkeletonUtils.js': SP + '/three/package/examples/js/utils/SkeletonUtils.js' };
const HOOK = "window.__g={net:()=>({on:NET.on,role:NET.role,side:NET.side,code:NET.code}),mode:()=>MODE,player:()=>PLAYER,sover:()=>!!(S&&S.over),st:()=>S?+S.t.toFixed(1):null,chests:()=>S?S.chests.map(c=>({dec:!!c.decoy,op:!!c.opened})):[],runes:()=>S?S.runes.length:0,redVis:()=>ENT.red.mesh.visible,forceEnd:()=>{if(NET.role==='host')endGame();},dbgBlue:()=>{const e=ENT.blue;return{reg:region(e.x,e.z),x:+e.x.toFixed(1),z:+e.z.toFixed(1),rdy:ready(e,'decoy'),hasB:typeof B.decoy};},callB:(k)=>{if(NET.role!=='host')return 'nothost';ENT.blue.intent=null;ENT.blue.channel=null;return B[k](ENT.blue);},blueCh:()=>{const c=ENT.blue.channel;return c?{t:+c.t.toFixed(2),dur:c.dur}:null;}};function boot(){";
fs.writeFileSync(__dirname + '/public/_test.html', fs.readFileSync(__dirname + '/public/arena.html', 'utf8').replace('Math.min(.05,(now-last)/1000)', 'Math.min(.2,(now-last)/1000)').replace('function boot(){', HOOK));
async function setup(page) { for (const [n, f] of Object.entries(THREE)) await page.route('**/' + n, r => r.fulfill({ body: fs.readFileSync(f), contentType: 'application/javascript' })); await page.route('https://fonts.**', r => r.abort()); }
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = spawn('node', ['server.js'], { cwd: __dirname, env: { ...process.env, PORT: '8097' } });
  srv.stderr.on('data', d => process.stdout.write('[srv-err]' + d));
  await wait(700);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const H = await b.newPage({ viewport: { width: 900, height: 640 } }); const G = await b.newPage({ viewport: { width: 900, height: 640 } });
  const errs = []; H.on('pageerror', e => errs.push('H ' + e.message)); G.on('pageerror', e => errs.push('G ' + e.message));
  await setup(H); await setup(G);
  await H.goto('http://localhost:8097/_test.html'); await H.waitForSelector('#title:not([hidden])', { timeout: 90000 });
  await G.goto('http://localhost:8097/_test.html'); await G.waitForSelector('#title:not([hidden])', { timeout: 90000 });
  // host = red (attacker), guest = blue (defender)
  await H.click('#startGame'); await wait(300); await H.click('#netBtn'); await wait(150); await H.click('#netHostR'); await wait(600);
  const code = await H.$eval('#netMsg b', e => e.textContent);
  await G.click('#startGame'); await wait(300); await G.click('#netBtn'); await wait(150); await G.fill('#netCode', code); await G.click('#netJoin'); await wait(1600);
  console.log('roles H/G:', await H.evaluate(() => window.__g.player()), '/', await G.evaluate(() => window.__g.player()));
  // guest (blue defender) places decoy (W) then rune (E) via net input — blur the code input first
  await G.evaluate(() => { try { document.activeElement && document.activeElement.blur(); } catch (e) {} });
  await G.keyboard.press('w'); await wait(2200); await G.keyboard.press('e'); await wait(2200);
  const hc = await H.evaluate(() => window.__g.chests()), gc = await G.evaluate(() => window.__g.chests());
  console.log('host chests:', JSON.stringify(hc), 'host runes:', await H.evaluate(() => window.__g.runes()));
  console.log('guest chests:', JSON.stringify(gc), 'guest runes:', await G.evaluate(() => window.__g.runes()));
  console.log('DEFENDER sees own decoy flagged:', gc.some(c => c.dec), '(expect true)');
  console.log('FOG: guest sees red(attacker) mesh visible =', await G.evaluate(() => window.__g.redVis()), '(expect false: far & no alarm)');
  // rematch: host force-end, both see end, both click 재대결 -> new match
  await H.evaluate(() => window.__g.forceEnd()); await wait(900);
  console.log('after end  H.over/G.over:', await H.evaluate(() => window.__g.sover()), '/', await G.evaluate(() => window.__g.sover()));
  await G.click('#again'); await wait(300); await H.click('#again'); await wait(1500);
  console.log('rematch H:', JSON.stringify(await H.evaluate(() => window.__g.net())), 'mode', await H.evaluate(() => window.__g.mode()), 'over', await H.evaluate(() => window.__g.sover()), 't', await H.evaluate(() => window.__g.st()));
  console.log('rematch G: mode', await G.evaluate(() => window.__g.mode()), 'over', await G.evaluate(() => window.__g.sover()), 't', await G.evaluate(() => window.__g.st()));
  console.log('errs:', errs.slice(0, 8).join(' | '));
  fs.unlinkSync(__dirname + '/public/_test.html');
  await b.close(); srv.kill(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
