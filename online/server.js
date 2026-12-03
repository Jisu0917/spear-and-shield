// 창과 방패 (Spear & Shield) · Copyright (c) 2026 Jisu0917. All rights reserved. 무단 복제·수정·재배포 금지 — LICENSE 참고
// 창과 방패 — 실시간 온라인 대전 서버
// 역할: (1) 정적 파일 서빙  (2) 방 코드 매치메이킹  (3) 두 플레이어 간 메시지 릴레이
// 게임 로직은 전혀 돌리지 않는다(호스트 권위 모델: 호스트 브라우저가 시뮬을 돌리고 상태를 중계한다).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const PUBLIC = path.join(__dirname, 'public');

// ───────── 정적 파일 서빙 ─────────
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8'
};
function serveStatic(req, res) {
  if (req.url === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/') urlPath = '/arena.html';
  // 경로 이탈 방지
  const safe = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  const file = path.join(PUBLIC, safe);
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found'); return; }
    const ext = path.extname(file).toLowerCase();
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
    if (ext === '.html') headers['Cache-Control'] = 'no-cache';
    res.writeHead(200, headers);
    res.end(data);
  });
}
const server = http.createServer(serveStatic);

// ───────── 매치메이킹 + 릴레이 ─────────
const wss = new WebSocketServer({ server });
const rooms = new Map(); // code -> { host, guest, hostSide }
const RELAY = new Set(['start', 'state', 'input', 'end', 'chat', 'ping', 'rematch', 'pvp']);
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 혼동 문자 제외

function makeCode() {
  let code;
  do {
    code = '';
    for (let i = 0; i < 4; i++) code += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0];
  } while (rooms.has(code));
  return code;
}
function send(ws, obj) { if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(obj)); } catch (e) {} } }
function peerOf(ws) {
  const r = ws._room && rooms.get(ws._room);
  if (!r) return null;
  return ws._role === 'host' ? r.guest : r.host;
}

wss.on('connection', (ws) => {
  ws._room = null; ws._role = null;
  ws.on('message', (buf) => {
    let m; try { m = JSON.parse(buf.toString()); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;

    if (m.t === 'create') {
      const code = makeCode();
      const hostSide = (m.side === 'blue') ? 'blue' : 'red';
      rooms.set(code, { host: ws, guest: null, hostSide });
      ws._room = code; ws._role = 'host';
      send(ws, { t: 'room', code, role: 'host', side: hostSide });
      return;
    }
    if (m.t === 'join') {
      const code = String(m.code || '').toUpperCase().trim();
      const r = rooms.get(code);
      if (!r) { send(ws, { t: 'joinErr', why: 'no_room' }); return; }
      if (r.guest) { send(ws, { t: 'joinErr', why: 'full' }); return; }
      r.guest = ws; ws._room = code; ws._role = 'guest';
      const guestSide = r.hostSide === 'red' ? 'blue' : 'red';
      send(ws, { t: 'room', code, role: 'guest', side: guestSide });
      send(ws, { t: 'peer', joined: true });          // 게스트에게: 호스트 있음
      send(r.host, { t: 'peer', joined: true, side: guestSide }); // 호스트에게: 게스트 입장
      return;
    }
    // 릴레이: 같은 방의 상대에게 그대로 전달
    if (RELAY.has(m.t)) { send(peerOf(ws), m); return; }
  });
  ws.on('close', () => {
    const code = ws._room; if (!code) return;
    const r = rooms.get(code); if (!r) return;
    const peer = peerOf(ws);
    send(peer, { t: 'peer', joined: false });
    // 방 정리: 남은 피어가 있으면 호스트로 승격시키지 않고 방을 닫는다(간단함 우선)
    if (r.host === ws) { if (r.guest) r.guest._room = null; rooms.delete(code); }
    else if (r.guest === ws) { r.guest = null; } // 호스트는 유지, 새 게스트 재입장 가능
  });
});

setInterval(() => { // 좀비 연결 정리
  wss.clients.forEach((ws) => { if (ws.readyState > 1) try { ws.terminate(); } catch (e) {} });
}, 30000);

server.listen(PORT, () => console.log('창과 방패 online server on :' + PORT));
