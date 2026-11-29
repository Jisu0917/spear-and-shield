const { chromium } = require('playwright');
const fs = require('fs');
const { spawn } = require('child_process');
const SP = '/tmp/claude-0/-home-user-spear-and-shield/ffcc38a1-8687-5443-8fed-1443fb778b20/scratchpad';
const srv = spawn('node', ['server.js'], { cwd: __dirname, env: { ...process.env, PORT: '8091' } });
srv.stderr.on('data', d => process.stdout.write('[srv-err]' + d));
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await wait(600);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1100, height: 760 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/three.min.js', r => r.fulfill({ body: fs.readFileSync(SP + '/three/package/build/three.min.js'), contentType: 'application/javascript' }));
  await p.goto('http://localhost:8091/incident.html');
  await p.waitForFunction(() => window.__inc, null, { timeout: 60000 });
  await wait(600);
  console.log('scene booted. loader hidden:', await p.$eval('#loader', e => e.hidden));
  console.log('canvas size:', await p.$eval('#stage', c => c.width + 'x' + c.height));
  console.log('state:', JSON.stringify(await p.evaluate(() => window.__inc.state())));
  // reveal all via terminal (DOM)
  await p.evaluate(() => window.__inc.openTerm());
  await p.fill('#command', 'cat events.log'); await p.click('#query button[type=submit]'); await wait(200);
  await p.click('#termX'); await wait(100);
  console.log('after cat, clue count:', await p.$eval('#clueCount', e => e.textContent));
  // to accuse (HUD button)
  await p.click('#toAccuse'); await wait(150);
  // pick cause/decision (DOM opts)
  await p.click('.opt[data-v="account"]'); await p.click('.opt[data-v="suspect"]');
  // tag 2 clues (via hook simulating 3D click)
  await p.evaluate(() => { window.__inc.onClue('mismatch'); window.__inc.onClue('login'); });
  await wait(100);
  console.log('tagged:', JSON.stringify((await p.evaluate(() => window.__inc.state())).tagged));
  await p.click('#submitCase'); await wait(250);
  console.log('reward shown:', await p.$eval('#rewardOverlay', e => !e.hidden), '| title:', await p.$eval('#rewardTitle', e => e.textContent));
  console.log('drops:', await p.$$eval('#rewardDrops .drop b', els => els.map(e => e.textContent)));
  await p.click('#rewardClose'); await wait(100);
  // policy pass
  await p.click('.opt[data-v="trusted"]'); await p.click('#submitPolicy'); await wait(200);
  if (await p.$eval('#rewardOverlay', e => !e.hidden)) await p.click('#rewardClose'); await wait(100);
  // rule
  await p.click('.opt[data-v="unexpected"]'); await wait(200);
  if (await p.$eval('#rewardOverlay', e => !e.hidden)) await p.click('#rewardClose');
  const s = await p.evaluate(() => window.__inc.state());
  console.log('FINAL state:', JSON.stringify(s));
  console.log('ss_insight:', await p.evaluate(() => localStorage.getItem('ss_insight')));
  await p.screenshot({ path: '/tmp/inc3d.png' });
  console.log('errs:', errs.slice(0, 8).join(' | '));
  await b.close(); srv.kill(); process.exit(0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
