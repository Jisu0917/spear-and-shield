// 서버 매치메이킹 + 릴레이 검증 (브라우저 없이)
const { spawn } = require('child_process');
const WebSocket = require('ws');
const srv = spawn('node', ['server.js'], { cwd: __dirname, env: { ...process.env, PORT: '8099' } });
srv.stdout.on('data', d => process.stdout.write('[srv] ' + d));
srv.stderr.on('data', d => process.stdout.write('[srv-err] ' + d));
const log = [];
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }
function open() { return new Promise((res, rej) => { const w = new WebSocket('ws://localhost:8099'); w.on('open', () => res(w)); w.on('error', rej); }); }
function next(w) { return new Promise(res => w.once('message', b => res(JSON.parse(b.toString())))); }
(async () => {
  await wait(600);
  const host = await open();
  host.send(JSON.stringify({ t: 'create', side: 'red' }));
  const room = await next(host); log.push('host room: ' + JSON.stringify(room));
  const code = room.code;
  const guest = await open();
  guest.send(JSON.stringify({ t: 'join', code }));
  const groom = await next(guest); log.push('guest room: ' + JSON.stringify(groom));
  const gpeer = await next(guest); log.push('guest peer: ' + JSON.stringify(gpeer));
  const hpeer = await next(host); log.push('host peer: ' + JSON.stringify(hpeer));
  // relay host->guest
  const gotState = next(guest);
  host.send(JSON.stringify({ t: 'state', seq: 1, foo: 'bar' }));
  log.push('guest got state: ' + JSON.stringify(await gotState));
  // relay guest->host
  const gotInput = next(host);
  guest.send(JSON.stringify({ t: 'input', skill: 'q' }));
  log.push('host got input: ' + JSON.stringify(await gotInput));
  // bad join
  const g2 = await open(); g2.send(JSON.stringify({ t: 'join', code: 'ZZZZ' }));
  log.push('bad join: ' + JSON.stringify(await next(g2)));
  // full room
  const g3 = await open(); g3.send(JSON.stringify({ t: 'join', code }));
  log.push('full join: ' + JSON.stringify(await next(g3)));
  // disconnect host -> guest notified
  const guestPeerLeft = next(guest);
  host.close();
  log.push('guest sees host leave: ' + JSON.stringify(await guestPeerLeft));
  console.log('\n' + log.join('\n'));
  guest.close(); g2.close(); g3.close(); srv.kill(); process.exit(0);
})().catch(e => { console.error('FAIL', e); srv.kill(); process.exit(1); });
