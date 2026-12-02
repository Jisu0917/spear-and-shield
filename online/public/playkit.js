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
  function openCard(key, game, opt) { const list = read(key); if (!list.length) return false; window.open(cardUrl(list[list.length - 1], game, opt), '_blank', 'noopener'); return true; }

  window.SSKit = { reduced, setReduced, onMotion: f => { subs.push(f); }, log: { read, add, clear, stats, csv, download }, recordsHtml, fmtDur, fmtDate, cardUrl, openCard };
})();
