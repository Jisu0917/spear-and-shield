// 창과 방패 (Spear & Shield) · Copyright (c) 2026 Jisu0917. All rights reserved. 무단 복제·수정·재배포 금지 — LICENSE 참고
/* 창과 방패 공통 — 움직임 줄이기 설정 · 플레이 기록(브라우저 저장) */
(function () {
  'use strict';
  const MOTION_KEY = 'ss_motion';
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const subs = [];
  function motionPref() { let v = null; try { v = localStorage.getItem(MOTION_KEY); } catch (e) {} return v === 'reduce' || v === 'full' ? v : null; }
  function reduced() { const p = motionPref(); return p ? p === 'reduce' : !!(mq && mq.matches); }
  function applyMotion() { const on = reduced(); document.documentElement.classList.toggle('rm', on); subs.forEach(f => { try { f(on); } catch (e) {} }); return on; }
  function setReduced(on) { try { localStorage.setItem(MOTION_KEY, on ? 'reduce' : 'full'); } catch (e) {} return applyMotion(); }
  if (mq) { const h = () => { if (!motionPref()) applyMotion(); }; if (mq.addEventListener) mq.addEventListener('change', h); else if (mq.addListener) mq.addListener(h); }
  window.addEventListener('storage', e => { if (e.key === MOTION_KEY) applyMotion(); });
  applyMotion();

  const MAX = 200, RESULTS = ['win', 'lose', 'quit'];
  const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  function clean(e) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
    if (!Number.isFinite(e.at) || e.at <= 0 || !Number.isFinite(e.dur) || e.dur < 0 || e.dur > 86400) return null;
    if ((e.side !== 'red' && e.side !== 'blue') || !RESULTS.includes(e.result)) return null;
    const diff = str(e.diff, 12); if (!diff) return null;
    return { at: e.at, dur: Math.round(e.dur), side: e.side, result: e.result, diff, mode: str(e.mode, 16), label: str(e.label, 60), note: str(e.note, 80) };
  }
  function write(key, list) { try { localStorage.setItem(key, JSON.stringify(list.slice(-MAX))); } catch (e) {} }
  function read(key) {
    let raw; try { raw = localStorage.getItem(key); } catch (e) { return []; }
    if (raw === null) return [];
    let arr = null; try { arr = JSON.parse(raw); } catch (e) {}
    if (!Array.isArray(arr)) { try { localStorage.removeItem(key); } catch (e) {} return []; }
    const out = arr.map(clean).filter(Boolean);
    if (out.length !== arr.length) write(key, out);
    return out;
  }
  function add(key, entry) { const e = clean(Object.assign({ at: Date.now() }, entry)); if (!e) return null; const list = read(key); list.push(e); write(key, list); return e; }
  function clear(key) { try { localStorage.removeItem(key); } catch (e) {} }

  function quant(sorted, q) { if (!sorted.length) return null; const p = (sorted.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return sorted[lo] + (sorted[hi] - sorted[lo]) * (p - lo); }
  function stats(list) {
    const done = list.filter(e => e.result !== 'quit'), wins = done.filter(e => e.result === 'win').length;
    const d = done.map(e => e.dur).sort((a, b) => a - b);
    return { n: list.length, done: done.length, wins, quits: list.length - done.length, winRate: done.length ? wins / done.length : null,
      med: quant(d, .5), q1: quant(d, .25), q3: quant(d, .75), min: d.length ? d[0] : null, max: d.length ? d[d.length - 1] : null };
  }
  const pad = n => String(n).padStart(2, '0');
  function fmtDur(s) { if (s == null) return '—'; s = Math.round(s); return Math.floor(s / 60) + ':' + pad(s % 60); }
  function fmtDate(at) { const d = new Date(at); return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function isoLocal(at) { const d = new Date(at); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
  const span = (a, b) => a == null ? '—' : fmtDur(a) + '–' + fmtDur(b);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const RES_KO = { win: '승리', lose: '패배', quit: '중단' };

  function csv(list, opt) {
    const o = opt || {}, dl = o.diffLabel || {}, ml = o.modeLabel || {};
    const q = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const rows = [['번호', '일시', '모드', '작전', '진영', '난이도', '결과', '플레이시간(초)', '메모']];
    list.forEach((e, i) => rows.push([i + 1, isoLocal(e.at), ml[e.mode] || e.mode, e.label, e.side === 'red' ? '창' : '방패', dl[e.diff] || e.diff, RES_KO[e.result], e.dur, e.note]));
    return '﻿' + rows.map(r => r.map(q).join(',')).join('\r\n');
  }
  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // 기록 패널 HTML — 요약 · 그룹별 분포(중앙값·사분위·범위) · 최근 20판
  function recordsHtml(list, opt) {
    const o = opt || {}, dl = o.diffLabel || {}, ml = o.modeLabel || {}, order = o.diffOrder || [];
    if (!list.length) return '<p class="rec-empty">아직 기록이 없어요. 한 판을 끝내면 결과·시간이 여기에 자동으로 쌓여요.</p>';
    const pct = v => v == null ? '—' : Math.round(v * 100) + '%';
    const all = stats(list), recent = list.slice(-20), rs = stats(recent);
    const tile = (b, s) => '<div class="rec-tile"><b>' + b + '</b><small>' + s + '</small></div>';
    let h = '<div class="rec-tiles">' + tile(all.n, '전체 판') + tile(pct(all.winRate), '승률 (완료 ' + all.done + '판)') + tile(fmtDur(all.med), '시간 중앙값') + tile(span(all.min, all.max), '시간 범위 (최소–최대)') + '</div>';
    h += '<p class="rec-note">최근 ' + recent.length + '판: 승률 ' + pct(rs.winRate) + ' · 중앙값 ' + fmtDur(rs.med) + ' · 사분위 ' + span(rs.q1, rs.q3) + ' · 범위 ' + span(rs.min, rs.max)
      + (list.length < 20 ? ' · 20판 이상 쌓이면 난이도별 비교가 더 믿을 만해요' : '') + '</p>';
    const groups = [];
    const keys = [...new Set(list.map(e => e.diff))].sort((a, b) => { const ia = order.indexOf(a), ib = order.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b); });
    keys.forEach(k => groups.push([dl[k] || k, list.filter(e => e.diff === k)]));
    groups.push(['창(공격)', list.filter(e => e.side === 'red')], ['방패(방어)', list.filter(e => e.side === 'blue')]);
    h += '<div class="rec-scroll"><table class="rec-tab"><thead><tr><th>구분</th><th>판</th><th>승률</th><th>중앙값</th><th>사분위</th><th>범위</th><th>중단</th></tr></thead><tbody>'
      + groups.filter(g => g[1].length).map(g => { const s = stats(g[1]); return '<tr><td>' + esc(g[0]) + '</td><td>' + s.n + '</td><td>' + pct(s.winRate) + '</td><td>' + fmtDur(s.med) + '</td><td>' + span(s.q1, s.q3) + '</td><td>' + span(s.min, s.max) + '</td><td>' + s.quits + '</td></tr>'; }).join('')
      + '</tbody></table></div>';
    h += '<h4 class="rec-h">최근 ' + recent.length + '판</h4><div class="rec-scroll"><table class="rec-tab rec-list"><thead><tr><th>#</th><th>일시</th><th>작전</th><th>진영</th><th>난이도</th><th>결과</th><th>시간</th></tr></thead><tbody>'
      + recent.map((e, i) => '<tr><td>' + (list.length - recent.length + i + 1) + '</td><td>' + fmtDate(e.at) + '</td><td>' + esc(e.label || ml[e.mode] || e.mode) + (e.note ? '<small>' + esc(e.note) + '</small>' : '') + '</td><td>' + (e.side === 'red' ? '창' : '방패') + '</td><td>' + esc(dl[e.diff] || e.diff) + '</td><td class="rec-' + e.result + '">' + RES_KO[e.result] + '</td><td>' + fmtDur(e.dur) + '</td></tr>').reverse().join('')
      + '</tbody></table></div>';
    return h;
  }

  // 전투 기록 카드 스튜디오(studio/ · GitHub Pages)로 기록 한 건을 넘기는 주소를 만든다.
  // 기록은 주소의 # 뒤(서버로 전송되지 않는 부분)에 base64url로 싣고, 스튜디오가 받아서 다시 검증한다.
  const STUDIO_URL = 'https://jisu0917.github.io/spear-and-shield/';
  function cardUrl(entry, game, opt) {
    const e = clean(entry); if (!e) return STUDIO_URL;
    const o = opt || {}, dl = o.diffLabel || {}, ml = o.modeLabel || {};
    const rec = { v: 1, at: e.at, dur: e.dur, side: e.side, result: e.result, game: game === 'arena' ? 'arena' : 'incident',
      label: e.label, diff: str(dl[e.diff] || e.diff, 16), mode: str(ml[e.mode] || e.mode, 16), note: e.note };
    const bytes = new TextEncoder().encode(JSON.stringify(rec)); let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); });
    return STUDIO_URL + '#record=' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  // ── 결과 화면 스냅샷 ── 한 판이 끝나 기록이 남는 순간의 화면을 찍어 둔다(메모리에만, 마지막 한 장).
  // render()는 그 자리에서 다시 그린 캔버스를 돌려줘야 한다 — WebGL은 그린 직후에만 픽셀을 읽을 수 있다.
  const SNAP = new Map(), HLSNAP = new Map(), PENDING = new Map();   // PENDING: 아직 인코딩 중인 판 → { snap: Promise, hl: Promise }
  // ── 하이라이트 녹화 ── 플레이 중 장면을 작게 찍어 최근 몇 장만 들고 있다가, 기록이 남는 순간 그 판의 하이라이트로 고정한다.
  //   전투 아레나: 렌더할 때마다 tick() — 0.125초 간격으로 실제 시간 마지막 16초(최대 140장)
  //   사건 조사실: 명령 결과가 나올 때마다 capture() — 최근 12장(킬체인 슬라이드)
  const HL = { list: [], times: [], on: false, accept: false, keep: 40, every: 100, w: 640, delay: 10, real: false, windowMs: 16000, last: 0, busy: 0 };
  function hlReset(opt) { const o = opt || {}; HL.list = []; HL.times = []; HL.real = !!o.realTime; HL.windowMs = o.windowMs || 16000; HL.on = true; HL.accept = true; HL.keep = o.keep || 40; HL.every = o.every || 100; HL.w = o.w || 640; HL.delay = o.delay || 10; HL.last = 0; }
  function hlGrab(src, overlay) {
    const s = HL.w / Math.max(src.width, src.height), w = Math.round(src.width * s), h = Math.round(src.height * s);   // 긴 변 기준 — 세로 화면(휴대폰)에서도 장면이 커지지 않게
    const c = document.createElement('canvas'); c.width = w; c.height = h;   // 장면마다 새 캔버스 — 앞 장면 인코딩이 끝나기 전에 덮어쓰지 않게
    const g = c.getContext('2d'); g.drawImage(src, 0, 0, w, h); if (overlay) overlay(g, w, h);
    HL.busy++; const t = performance.now();
    c.toBlob(b => {
      HL.busy--; if (!b || !HL.accept) return;
      let i = HL.times.length; while (i > 0 && HL.times[i - 1] > t) i--;   // 인코딩이 늦게 끝난 장면도 찍힌 순서 자리에 넣는다
      HL.list.splice(i, 0, b); HL.times.splice(i, 0, t);
      while (HL.list.length > HL.keep) { HL.list.shift(); HL.times.shift(); }
    }, 'image/jpeg', 0.8);
  }
  function hlTick(src) {                       // 렌더 직후에만 부른다(WebGL은 그린 직후에만 읽힌다)
    if (!HL.on || !src || !src.width) return; const now = performance.now();
    if (now - HL.last < HL.every || HL.busy > 2) return; HL.last = now;
    try { hlGrab(src); } catch (e) { HL.on = false; }
  }
  function hlCapture(render, overlay) { if (!HL.on) return; try { const src = render(); if (src && src.width) hlGrab(src, overlay); } catch (e) { /* 못 찍으면 건너뛴다 */ } }
  function hlFreeze(at) {             // 새로 찍기는 멈추고, 이미 만들고 있던 장면 인코딩이 모두 끝난 뒤(최대 2초) 그 판의 하이라이트로 고정
    if (!HL.on) return; HL.on = false;
    const t0 = performance.now(); let done; const p = new Promise(r => { done = r; });
    PENDING.set(at, Object.assign(PENDING.get(at) || {}, { hl: p }));
    const settle = () => {
      if (HL.busy > 0 && performance.now() - t0 < 2000) { setTimeout(settle, 50); return; }
      HL.accept = false; let list = HL.list.slice();
      if (HL.real && HL.times.length === list.length && list.length) {   // 실시간 녹화는 실제 시간으로 마지막 windowMs(기본 16초)만
        const end = HL.times[HL.times.length - 1], from = HL.times.findIndex(t => t >= end - HL.windowMs);
        list = list.slice(from); HL.times = HL.times.slice(from);
      }
      // 실시간 녹화(아레나)는 실제로 찍힌 간격의 중앙값으로 재생 — 느린 컴퓨터에서 빨리 감기처럼 보이지 않게
      let delay = HL.delay;
      if (HL.real && HL.times.length >= 2) { const d = HL.times.slice(1).map((t, i) => t - HL.times[i]).sort((a, b) => a - b); delay = Math.max(4, Math.min(50, Math.round(d[d.length >> 1] / 10))); }
      if (list.length >= 2) { HLSNAP.clear(); HLSNAP.set(at, { list, delay }); }
      done(HLSNAP.get(at) || null);
    };
    setTimeout(settle, 50);
  }
  function snapshot(at, render, overlay) {
    try {
      const src = render(); if (!src || !src.width || !src.height) return;
      const w = Math.min(1600, src.width), h = Math.round(src.height * w / src.width);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.drawImage(src, 0, 0, w, h);
      if (overlay) overlay(g, w, h);
      let done; const p = new Promise(r => { done = r; });
      PENDING.clear(); PENDING.set(at, Object.assign(PENDING.get(at) || {}, { snap: p }));
      c.toBlob(b => { if (b) { SNAP.clear(); SNAP.set(at, b); } done(b || null); }, 'image/jpeg', 0.9);
    } catch (e) { /* 찍지 못하면 기록 글자만 넘긴다 */ }
  }

  // 카드 스튜디오 열기. 그 판의 스냅샷이 있으면 그림도 넘긴다:
  //   ① 주소에 일회용 값(h)을 실어 스튜디오를 연다(그림을 넘기려면 창 참조가 필요해 noopener를 쓰지 않는다)
  //   ② 스튜디오가 보낸 「준비」 신호가 스튜디오 출처 · 방금 연 창 · 같은 일회용 값일 때만
  //   ③ 그 창에, 스튜디오 출처를 지정해 그림을 보낸다(다른 출처의 창으로 바뀌었으면 브라우저가 전달하지 않는다)
  const STUDIO_ORIGIN = new URL(STUDIO_URL).origin;
  function nonce() { const a = new Uint8Array(18); crypto.getRandomValues(a); return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  const HL_SEND = { MAX: 160, FRAME: 400 * 1024, TOTAL: 14 * 1024 * 1024 };   // 스튜디오 상한(160장 · 장당 400KB · 16MB)보다 조금 아래
  function openCard(key, game, opt) {
    const list = read(key); if (!list.length) return false;
    const entry = list[list.length - 1], url = cardUrl(entry, game, opt), wait = PENDING.get(entry.at) || {};
    // 결과 화면을 누르자마자 와도 되게: 아직 인코딩 중이면 끝날 때까지 기다렸다가 보낸다(스튜디오가 열리는 데도 1초쯤 걸린다)
    const snapP = SNAP.has(entry.at) ? Promise.resolve(SNAP.get(entry.at)) : wait.snap;
    const hlP = HLSNAP.has(entry.at) ? Promise.resolve(HLSNAP.get(entry.at)) : (wait.hl || Promise.resolve(null));
    if (!snapP || url.indexOf('#record=') < 0) { window.open(url, '_blank', 'noopener'); return true; }
    const n = nonce(), win = window.open(url + '&h=' + n, '_blank');
    if (!win) return false;
    // 보낼 메시지는 창을 열자마자 미리 만들어 둔다 — 휴대폰은 이 탭이 뒤로 가면 잠들 수 있어, 깨어난 순간 바로 보내야 한다.
    const msgP = Promise.all([snapP, hlP]).then(async ([snap, hl]) => {
      if (!snap) return null;                                // 화면을 못 찍었으면 보내지 않는다 → 스튜디오는 기록 글자만 쓴다
      let list = hl ? hl.list.filter(f => f.size <= HL_SEND.FRAME) : [];
      let total = list.reduce((a, f) => a + f.size, 0);
      while (list.length > HL_SEND.MAX || total > HL_SEND.TOTAL) { total -= list[0].size; list = list.slice(1); }   // 스튜디오 상한 안으로 — 앞(오래된 장면)부터 뺀다
      const [bytes, ...frames] = await Promise.all([snap.arrayBuffer(), ...list.map(f => f.arrayBuffer())]);
      const msg = { type: 'ss-card-handoff', v: 1, nonce: n, image: { mime: 'image/jpeg', bytes } };
      if (frames.length >= 2) { msg.v = 2; msg.highlight = { mime: 'image/jpeg', delay: hl.delay, frames }; }   // 하이라이트가 있으면 판 2
      return msg;
    }).catch(() => null);
    let timer = 0;
    const done = () => { clearTimeout(timer); window.removeEventListener('message', onMsg); };
    const onMsg = ev => {
      if (ev.origin !== STUDIO_ORIGIN || ev.source !== win) return;
      const d = ev.data; if (!d || d.type !== 'ss-card-ready' || d.v !== 1 || d.nonce !== n) return;
      done();
      msgP.then(msg => { if (msg && !win.closed) win.postMessage(msg, STUDIO_ORIGIN, [msg.image.bytes, ...(msg.highlight ? msg.highlight.frames : [])]); });
    };
    window.addEventListener('message', onMsg);
    timer = setTimeout(done, 180000);                        // 스튜디오가 기다리는 시간과 같은 3분
    return true;
  }

  window.SSKit = { reduced, setReduced, onMotion: f => { subs.push(f); }, log: { read, add, clear, stats, csv, download }, recordsHtml, fmtDur, fmtDate, cardUrl, openCard, snapshot, hl: { reset: hlReset, tick: hlTick, capture: hlCapture, freeze: hlFreeze } };
})();
