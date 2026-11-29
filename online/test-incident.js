const { chromium } = require('playwright');
const { spawn } = require('child_process');
const srv = spawn('node', ['server.js'], { cwd: __dirname, env: { ...process.env, PORT: '8094' } });
srv.stderr.on('data', d => process.stdout.write('[srv-err]' + d));
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await wait(600);
  const b = await chromium.launch();
  const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8094/incident.html');
  await p.waitForSelector('#startCase');
  console.log('loaded. hud:', (await p.$eval('#hud', e => e.textContent)).replace(/\s+/g, ' ').trim());
  console.log('clues locked at start:', await p.$$eval('#board .clue.locked', els => els.length), '(expect 5)');
  await p.click('#startCase'); await wait(150);
  // terminal: reveal all clues
  await p.fill('#command', 'cat events.log'); await p.click('#query button[type=submit]'); await wait(200);
  console.log('after cat: clue count =', await p.$eval('#clueCount', e => e.textContent));
  await p.click('#toAccuse'); await wait(150);
  // accusation: correct answers
  await p.click('#pickCause .opt[data-v="account"]');
  await p.click('#pickDecision .opt[data-v="suspect"]');
  await p.click('#board .clue[data-id="mismatch"]');
  await p.click('#board .clue[data-id="login"]');
  console.log('tagged:', await p.$$eval('#board .clue.key', els => els.length), '(expect 2)');
  await p.click('#submitCase'); await wait(250);
  console.log('reward overlay shown:', await p.$eval('#rewardOverlay', e => !e.hidden));
  console.log('reward title:', await p.$eval('#rewardTitle', e => e.textContent));
  console.log('drops:', await p.$$eval('#rewardDrops .drop b', els => els.map(e => e.textContent)));
  await p.click('#rewardClose'); await wait(150);
  const s1 = await p.evaluate(() => JSON.parse(localStorage.getItem('ss_incident')));
  console.log('after case: tokens', s1.tokens, 'medals', s1.medals, 'items', Object.keys(s1.items), 'codex', Object.keys(s1.codex));
  console.log('ss_insight =', await p.evaluate(() => localStorage.getItem('ss_insight')));
  // hardening pass
  console.log('replay visible:', await p.$eval('#replay', e => !e.hidden));
  await p.click('#pickPolicy .opt[data-v="trusted"]');
  await p.click('#submitPolicy'); await wait(250);
  console.log('after policy: tokens', await p.evaluate(() => JSON.parse(localStorage.getItem('ss_incident')).tokens), '| outcome good:', await p.$eval('#outcome', e => e.className.includes('good')));
  if (await p.$eval('#rewardOverlay', e => !e.hidden)) await p.click('#rewardClose');
  await wait(150);
  // tools: better rule
  console.log('tools visible:', await p.$eval('#tools', e => !e.hidden));
  await p.click('#pickRule .opt[data-v="unexpected"]'); await wait(250);
  if (await p.$eval('#rewardOverlay', e => !e.hidden)) await p.click('#rewardClose');
  const sf = await p.evaluate(() => JSON.parse(localStorage.getItem('ss_incident')));
  console.log('FINAL: tokens', sf.tokens, 'medals', sf.medals, 'items', Object.keys(sf.items).length + '/5', 'codex', Object.keys(sf.codex).length + '/3');
  // wrong-answer path check: next case, submit wrong
  await p.click('#next'); await wait(200);
  await p.click('#startCase'); await wait(100);
  await p.fill('#command', 'cat events.log'); await p.click('#query button[type=submit]'); await wait(150);
  await p.click('#toAccuse'); await wait(100);
  await p.click('#pickCause .opt[data-v="root"]'); await p.click('#pickDecision .opt[data-v="confirmed"]');
  await p.click('#board .clue[data-id="approved"]'); await p.click('#board .clue[data-id="approval"]');
  await p.click('#submitCase'); await wait(150);
  console.log('wrong submit: assessment bad =', await p.$eval('#assessment', e => e.className.includes('bad')), '| text:', (await p.$eval('#assessment .scorepill', e => e.textContent)).trim());
  console.log('errs:', errs.slice(0, 6).join(' | '));
  await b.close(); srv.kill(); process.exit(0);
})().catch(e => { console.error('FAIL', e); srv.kill(); process.exit(1); });
