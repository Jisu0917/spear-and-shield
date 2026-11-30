const { chromium } = require('playwright');
const fs = require('fs');
const { spawn } = require('child_process');
const SP = '/tmp/claude-0/-home-user-spear-and-shield/ffcc38a1-8687-5443-8fed-1443fb778b20/scratchpad';
const THREE = { 'three.min.js': SP + '/three/package/build/three.min.js', 'GLTFLoader.js': SP + '/three/package/examples/js/loaders/GLTFLoader.js', 'SkeletonUtils.js': SP + '/three/package/examples/js/utils/SkeletonUtils.js' };
const HOOK = "window.__g={role:()=>NET.role,player:()=>PLAYER,mode:()=>MODE,sysLen:()=>S?S.sys.length:0,judges:()=>S?S.judges.length:0,guestJudge:()=>{if(!S||!S.sys.length)return 'nosys';const l=S.sys[S.sys.length-1];S.selLine=l.id;judgeLine(l.kind);return l.kind;},redX:()=>+ENT.red.x.toFixed(2),bufLen:()=>NET.buf?NET.buf.length:0,intel:()=>S?Object.keys(S.intel).length:0};function boot(){";
fs.writeFileSync(__dirname + '/public/_test.html', fs.readFileSync(__dirname + '/public/arena.html', 'utf8').replace('Math.min(.05,(now-last)/1000)', 'Math.min(.2,(now-last)/1000)').replace('function boot(){', HOOK));
async function setup(p) { for (const [n, f] of Object.entries(THREE)) await p.route('**/' + n, r => r.fulfill({ body: fs.readFileSync(f), contentType: 'application/javascript' })); await p.route('https://fonts.**', r => r.abort()); }
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = spawn('node', ['server.js'], { cwd: __dirname, env: { ...process.env, PORT: '8096' } });
  srv.stderr.on('data', d => process.stdout.write('[srv-err]' + d));
  await wait(700);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const H = await b.newPage({ viewport: { width: 900, height: 640 } }); const G = await b.newPage({ viewport: { width: 900, height: 640 } });
  const errs = []; H.on('pageerror', e => errs.push('H ' + e.message)); G.on('pageerror', e => errs.push('G ' + e.message));
  await setup(H); await setup(G);
  await H.goto('http://localhost:8096/_test.html'); await H.waitForSelector('#title:not([hidden])', { timeout: 90000 });
  await G.goto('http://localhost:8096/_test.html'); await G.waitForSelector('#title:not([hidden])', { timeout: 90000 });
  // host = red (attacker) so guest = blue (defender) with the console
  await H.click('#startGame'); await wait(300); await H.click('#netBtn'); await wait(150); await H.click('#netHostR'); await wait(600);
  const code = await H.$eval('#netMsg b', e => e.textContent);
  await G.click('#startGame'); await wait(300); await G.click('#netBtn'); await wait(150); await G.fill('#netCode', code); await G.click('#netJoin'); await wait(1500);
  console.log('roles H/G:', await H.evaluate(() => window.__g.player()), '/', await G.evaluate(() => window.__g.player()));
  // wait for syslog lines to stream to the defender guest
  let gl = 0; for (let i = 0; i < 12; i++) { await wait(1000); gl = await G.evaluate(() => window.__g.sysLen()); if (gl >= 3) break; }
  console.log('guest console lines synced:', gl, '(host has', await H.evaluate(() => window.__g.sysLen()), ')');
  console.log('guest buffer len (interp):', await G.evaluate(() => window.__g.bufLen()));
  // guest judges the latest line correctly -> host should register it authoritatively
  const hj0 = await H.evaluate(() => window.__g.judges());
  const kind = await G.evaluate(() => window.__g.guestJudge());
  await wait(1200);
  const hj1 = await H.evaluate(() => window.__g.judges());
  console.log('guest judged kind:', kind, '| host S.judges', hj0, '->', hj1, '(expect +1)');
  // interpolation sanity: host moves red, guest-view red should track (within ~1 unit after settle)
  const rc = await H.$eval('canvas', c => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await H.mouse.click(rc.x + rc.w * 0.4, rc.y + rc.h * 0.5); await wait(2500);
  const hRed = await H.evaluate(() => window.__g.redX()), gRed = await G.evaluate(() => window.__g.redX());
  console.log('interp: host redX', hRed, 'guest-view redX', gRed, '| diff', Math.abs(hRed - gRed).toFixed(2), '(expect small)');
  console.log('errs:', errs.slice(0, 8).join(' | '));
  fs.unlinkSync(__dirname + '/public/_test.html');
  await b.close(); srv.kill(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
