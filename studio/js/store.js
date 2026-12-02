// 창과 방패 스튜디오 — 브라우저 저장소 (템플릿 · 작업 초안 · 보안 이벤트 로그)
//
// localStorage도 "신뢰할 수 없는 입력"으로 본다. 개발자 도구로 누구나 값을 바꿀 수 있기 때문이다.
// 읽을 때마다 같은 검증기를 통과시키고, 통과하지 못한 항목은 버린 뒤 R-10 이벤트로 남긴다.

import { validateTemplate, validateRedaction, RATIOS, SIDES, VERDICTS, ALIGNS, LIMITS, RULES } from './validate.js';

const K_TEMPLATES = 'ss_studio_templates_v1';
const K_DRAFT = 'ss_studio_draft_v1';
const K_EVENTS = 'ss_studio_events_v1';
const MAX_EVENTS = 200;

const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
const uuid = () => crypto.randomUUID();

// ───────── 보안 이벤트 로그 ─────────
// 한 줄 = { id, ts, rule, verdict, sev, title, detail, action }
//   verdict: BLOCKED(막음) · PASS(검증 통과) · INFO(기록)
const VERDICT_SET = ['BLOCKED', 'PASS', 'INFO'], SEV_SET = ['high', 'med', 'low', 'info'];
const s = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
function cleanEvent(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  if (!Number.isFinite(e.ts) || !VERDICT_SET.includes(e.verdict) || !SEV_SET.includes(e.sev)) return null;
  return { id: s(e.id, 40), ts: e.ts, rule: s(e.rule, 8), verdict: e.verdict, sev: e.sev, title: s(e.title, 120), detail: s(e.detail, 400), action: s(e.action, 160) };
}
const listeners = new Set();
export const events = {
  read() {
    let arr; try { arr = JSON.parse(get(K_EVENTS) || '[]'); } catch (e) { arr = []; }
    return Array.isArray(arr) ? arr.map(cleanEvent).filter(Boolean) : [];
  },
  add(e) {
    const entry = cleanEvent({ id: uuid(), ts: Date.now(), ...e });
    if (!entry) return null;
    const list = events.read(); list.push(entry);
    set(K_EVENTS, JSON.stringify(list.slice(-MAX_EVENTS)));
    listeners.forEach(f => f(entry));
    return entry;
  },
  /** 검증 실패 결과({rule, reason})를 BLOCKED 이벤트로 남긴다. */
  blocked(result, action) {
    const rule = RULES[result.rule] || { sev: 'med', title: '검증 실패' };
    return events.add({ rule: result.rule, verdict: 'BLOCKED', sev: rule.sev, title: rule.title, detail: result.reason, action });
  },
  pass(rule, title, detail = '', action = '') { return events.add({ rule, verdict: 'PASS', sev: 'info', title, detail, action }); },
  info(rule, title, detail = '', action = '') { return events.add({ rule, verdict: 'INFO', sev: 'info', title, detail, action }); },
  clear() { set(K_EVENTS, '[]'); listeners.forEach(f => f(null)); },
  onChange(f) { listeners.add(f); }
};

// ───────── 템플릿 CRUD ─────────
// 식별은 항상 변하지 않는 고유 ID(UUID)로 한다. 배열 순번으로 고르면 삭제·정렬 뒤 엉뚱한 템플릿을 건드리게 된다.
export const templates = {
  list() {
    const raw = get(K_TEMPLATES);
    if (raw === null) return [];
    let arr; try { arr = JSON.parse(raw); } catch (e) { arr = null; }
    if (!Array.isArray(arr)) {
      events.blocked({ rule: 'R-10', reason: '저장된 템플릿 목록을 해석할 수 없어 빈 목록으로 시작합니다.' }, '손상된 값을 무시함');
      set(K_TEMPLATES, '[]'); return [];
    }
    const good = [], seen = new Set();
    for (const t of arr.slice(0, LIMITS.TEMPLATES)) {
      const r = validateTemplate(t);
      if (r.ok && !seen.has(r.template.id)) { seen.add(r.template.id); good.push(r.template); }
    }
    if (good.length !== arr.length) {
      events.blocked({ rule: 'R-10', reason: `저장된 템플릿 ${arr.length}건 중 ${arr.length - good.length}건이 형식에 맞지 않습니다.` }, '맞지 않는 항목만 버리고 나머지는 유지');
      set(K_TEMPLATES, JSON.stringify(good));
    }
    return good;
  },
  _write(list) { return set(K_TEMPLATES, JSON.stringify(list)); },
  /** 새 템플릿 생성 (C). fields = id·updatedAt을 뺀 템플릿 값 */
  create(fields) {
    const list = templates.list();
    if (list.length >= LIMITS.TEMPLATES) return { ok: false, rule: 'R-08', reason: `템플릿은 최대 ${LIMITS.TEMPLATES}개까지 저장할 수 있습니다.` };
    const r = validateTemplate({ ...fields, id: uuid(), updatedAt: Date.now() });
    if (!r.ok) return r;
    list.push(r.template);
    return templates._write(list) ? r : { ok: false, rule: 'R-08', reason: '브라우저 저장 공간이 부족합니다.' };
  },
  get(id) { return templates.list().find(t => t.id === id) || null; },           // (R)
  /** 수정 (U) — 같은 ID를 유지한 채 값만 바꾼다. */
  update(id, fields) {
    const list = templates.list(), i = list.findIndex(t => t.id === id);
    if (i < 0) return { ok: false, rule: 'R-06', reason: '수정할 템플릿을 찾을 수 없습니다.' };
    const r = validateTemplate({ ...fields, id, updatedAt: Date.now() });
    if (!r.ok) return r;
    list[i] = r.template;
    return templates._write(list) ? r : { ok: false, rule: 'R-08', reason: '브라우저 저장 공간이 부족합니다.' };
  },
  remove(id) {                                                                   // (D)
    const list = templates.list(), next = list.filter(t => t.id !== id);
    if (next.length === list.length) return false;
    return templates._write(next);
  },
  /**
   * 검증을 "이미 전부 통과한" 템플릿 묶음을 합친다. 같은 ID는 덮어쓰고 새 ID는 추가한다.
   * 합친 결과가 상한을 넘으면 아무것도 바꾸지 않는다(전부 아니면 전무).
   */
  merge(incoming) {
    const list = templates.list(), byId = new Map(list.map(t => [t.id, t]));
    let added = 0, updated = 0;
    for (const t of incoming) { if (byId.has(t.id)) updated++; else added++; byId.set(t.id, t); }
    if (byId.size > LIMITS.TEMPLATES) return { ok: false, rule: 'R-08', reason: `가져오면 템플릿이 ${byId.size}개가 됩니다. 최대 ${LIMITS.TEMPLATES}개까지 저장할 수 있습니다.` };
    if (!templates._write([...byId.values()])) return { ok: false, rule: 'R-08', reason: '브라우저 저장 공간이 부족합니다.' };
    return { ok: true, added, updated, total: byId.size };
  }
};

// ───────── 작업 초안 (새로고침해도 편집 중이던 설정 유지 · 이미지는 저장하지 않음) ─────────
export const DEFAULT_DRAFT = Object.freeze({
  ratio: '1:1', side: 'red', verdict: 'BREACH',
  tag: '경로 B · T1190 · 초기 침투',
  text: '웹 입력을 통한\n서버 명령 실행',
  note: '서버가 외부 입력을 실행해도 되는 명령의 일부로 다룬 것이 근본 원인.',
  x: 0.06, y: 0.42, size: 92, color: '#f1ede4', align: 'left', dim: 0.35, fit: 'cover', frame: 'classic', redactions: []
});
export const draft = {
  load() {
    let d; try { d = JSON.parse(get(K_DRAFT) || 'null'); } catch (e) { d = null; }
    const out = { ...DEFAULT_DRAFT, redactions: [] };
    if (!d || typeof d !== 'object' || Array.isArray(d)) return out;
    const probe = validateTemplate({ id: '00000000-0000-4000-8000-000000000000', name: 'x', updatedAt: 0,
      ratio: d.ratio, side: d.side, verdict: d.verdict, tag: d.tag, text: d.text, note: d.note, x: d.x, y: d.y, size: d.size, color: d.color, align: d.align, dim: d.dim,
      ...(d.frame === undefined ? {} : { frame: d.frame }) });
    if (!probe.ok) return out;
    const { id, name, updatedAt, ...fields } = probe.template;
    Object.assign(out, fields);
    if (d.fit === 'cover' || d.fit === 'contain') out.fit = d.fit;
    return out;   // 가림 사각형은 이미지에 딸린 것이라 초안에 저장하지 않는다
  },
  save(d) {
    const { ratio, side, verdict, tag, text, note, x, y, size, color, align, dim, fit, frame } = d;
    set(K_DRAFT, JSON.stringify({ ratio, side, verdict, tag, text, note, x, y, size, color, align, dim, fit, frame }));
  }
};

export { validateRedaction, RATIOS, SIDES, VERDICTS, ALIGNS };
