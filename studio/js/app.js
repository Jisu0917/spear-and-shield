// 창과 방패 스튜디오 — 화면 동작
// 화면에 글자를 넣을 때는 textContent만 쓴다(innerHTML 금지). 문구·파일명·템플릿 이름이 HTML로 해석되지 않게 하기 위해서다.

import {
  LIMITS, RATIOS, inspectImage, scanMetadata, parseTemplateFile, buildTemplateFile,
  validateRedaction, decodeRecord, recordToDraft, toHex
} from './validate.js';
import { renderCard, SIDE_COLOR, FONT_DISPLAY, FONT_BODY, FONT_MONO, ZOOM_MIN, ZOOM_MAX, verdictWord } from './render.js';
import { events, templates, draft } from './store.js';
import { scanFields, blocking, summarize } from './dlp.js';
import { planFrames, frameRenderer, SCENES } from './replay.js';
import { GifStream, gifInfo } from './gif.js';
import { parseHash, allowedOrigins, validateHandoff, looksLikeHandoff } from './handoff.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const canvas = $('canvas');

// ───────── 상태 ─────────
const S = draft.load();          // 편집 중인 카드 설정
let image = null;                // 불러온 배경 이미지(ImageBitmap)
let source = null;               // 원본 정보 { name, format, width, height, bytes, sha256, metadata[] }
let lastExport = null;           // 마지막 저장 파일 정보
let layout = null;               // 마지막 렌더 배치 결과
let pending = null;              // 그리는 중인 가림 사각형
let redacting = false;
let panning = false;             // 「그림 옮기기」 모드
let highlight = null;            // 게임에서 받은 하이라이트 장면 { frames: ImageBitmap[], delay, width, height }
let previewFrame = -1;           // 「장면 미리보기」로 보고 있는 하이라이트 장면 번호(-1 = 정지 그림)
let view = { zoom: 1, cx: 0.5, cy: 0.5 };   // 그림 확대 배율 · 카드 가운데에 오는 그림의 지점(그림 기준 0~1)
const resetView = () => { view = { zoom: 1, cx: 0.5, cy: 0.5 }; };
let currentTplId = null;
let catalog = [];

// ───────── 렌더 ─────────
let raf = 0;
function render() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderNow(); }); }
function renderNow() {
  layout = renderCard(canvas, S, { image: previewFrame >= 0 && highlight ? highlight.frames[previewFrame] : image, view, pending });
  const [w, h] = RATIOS[S.ratio];
  $('sizeLabel').textContent = `저장 크기 ${w}×${h}px`;
  const warn = $('fitWarn');
  if (layout.truncated) { warn.hidden = false; warn.textContent = '문구가 카드에 다 들어가지 않아 끝부분을 "…"로 줄였습니다. 문구를 줄이거나 세로가 긴 화면비를 써 보세요.'; }
  else if (layout.shrunk) { warn.hidden = false; warn.textContent = `문구가 길어 글자 크기를 ${layout.fontSize}px로 자동으로 줄였습니다.`; }
  else warn.hidden = true;
  return layout;
}
async function ensureFonts() {
  if (!document.fonts || !document.fonts.load) return;
  const sample = '가나다 ABC 123';
  await Promise.allSettled([
    document.fonts.load(`400 40px ${FONT_DISPLAY}`, sample), document.fonts.load(`400 30px ${FONT_BODY}`, sample),
    document.fonts.load(`400 27px ${FONT_MONO}`, 'ABC 123')
  ]);
}

let saveTimer = 0;
function changed() { render(); clearTimeout(saveTimer); saveTimer = setTimeout(() => draft.save(S), 250); }

// ───────── 알림 ─────────
let toastTimer = 0;
function toast(msg, isErr = false) {
  const t = $('toast'); t.textContent = msg; t.className = 'toast' + (isErr ? ' err' : ''); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, isErr ? 6500 : 3200);
}
function setStatus(node, kind, title, detail) {
  node.className = 'status' + (kind ? ' ' + kind : '');
  node.replaceChildren();
  if (title) node.append(el('b', null, title));
  if (detail) node.append(document.createTextNode(detail));
}
const pad = n => String(n).padStart(2, '0');
const stamp = (d = new Date()) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const clock = ts => { const d = new Date(ts); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const kb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB';
const sha256 = async bytes => toHex(await crypto.subtle.digest('SHA-256', bytes));
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ───────── 화면 ← 상태 ─────────
function syncUI() {
  document.body.dataset.side = S.side;
  $('fit').value = S.fit; $('dim').value = S.dim; $('dimOut').textContent = Math.round(S.dim * 100) + '%';
  $('side').value = S.side; $('verdict').value = S.verdict;
  for (const o of $('verdict').options) if (o.value !== 'NONE') o.textContent = `${o.value} ${verdictWord(o.value, S.side)}`;   // 목록도 진영 입장의 말로
  $('tag').value = S.tag; $('text').value = S.text; $('note').value = S.note;
  $('size').value = S.size; $('sizeOut').textContent = S.size + 'px';
  $('align').value = S.align; $('color').value = S.color;
  $('posX').value = S.x; $('posY').value = S.y;
  $('xOut').textContent = Math.round(S.x * 100) + '%'; $('yOut').textContent = Math.round(S.y * 100) + '%';
  $('textCount').textContent = `${S.text.length}/600자`;
  for (const b of $('ratioSeg').children) b.setAttribute('aria-pressed', String(b.dataset.ratio === S.ratio));
  for (const b of $('swatches').children) b.setAttribute('aria-pressed', String(b.dataset.color.toLowerCase() === S.color.toLowerCase()));
  syncRedactUI();
}
function syncRedactUI() {
  const n = S.redactions.length;
  $('redactCount').textContent = `${n}개`;
  $('redactUndo').disabled = $('redactClear').disabled = n === 0;
  $('redactToggle').setAttribute('aria-pressed', String(redacting));
  $('redactToggle').textContent = redacting ? '그리기 끝내기' : '가릴 영역 그리기';
  canvas.classList.toggle('redacting', redacting);
  syncImageUI(); syncHighlightUI();
}
function syncHighlightUI() {
  const opt = $('gifScene').querySelector('option[value="highlight"]'), n = highlight ? highlight.frames.length : 0;
  opt.disabled = !highlight;
  opt.textContent = highlight ? `게임 하이라이트 — ${n}장 · ${(n * highlight.delay / 100).toFixed(1)}초` : '게임 하이라이트 — 게임에서 받은 뒤';
  if (!highlight && $('gifScene').value === 'highlight') $('gifScene').value = 'intro';
  $('hlRow').hidden = !highlight;
  if (highlight) {
    $('hlLen').options[0].textContent = `전체 (${(n * highlight.delay / 100).toFixed(1)}초)`;
    $('hlScrub').max = String(n - 1); $('hlScrub').value = String(previewFrame); $('hlOut').textContent = previewFrame < 0 ? '정지 그림' : `${previewFrame + 1} / ${n}장`; }
  $('hlWarn').hidden = !(highlight && S.redactions.length && $('gifScene').value === 'highlight');
}
/** 길이 고르기에 맞춘 하이라이트 구간 — 뒤에서부터 N초 */
function highlightSpan() {
  const n = highlight.frames.length, sec = Number($('hlLen').value) || 0;
  const k = sec > 0 ? Math.min(n, Math.max(2, Math.round((sec * 100) / highlight.delay))) : n;
  return { count: k, delay: highlight.delay, start: n - k };
}
function clearHighlight() {
  if (highlight) highlight.frames.forEach(f => f.close && f.close());
  highlight = null; previewFrame = -1; syncHighlightUI();
}
// 게임에서 받은 하이라이트 장면: 장마다 매직 바이트(JPEG)·해상도를 검사하고 크기가 모두 같아야 받는다. 하나라도 틀리면 전부 버린다.
async function acceptHighlight(h, origin) {
  const bitmaps = [];
  let w = 0, ht = 0;
  try {
    for (let i = 0; i < h.frames.length; i++) {
      const r = inspectImage(new Uint8Array(h.frames[i]), { name: `장면${i + 1}.jpg`, type: 'image/jpeg' });
      if (!r.ok) throw Object.assign(new Error(`${i + 1}번째 장면: ${r.reason}`), { rule: r.rule });
      if (r.format !== 'JPEG') throw Object.assign(new Error(`${i + 1}번째 장면이 JPEG가 아닙니다.`), { rule: 'R-12' });
      if (i === 0) { w = r.width; ht = r.height; } else if (r.width !== w || r.height !== ht) throw Object.assign(new Error(`${i + 1}번째 장면의 크기가 다른 장면과 다릅니다.`), { rule: 'R-12' });
      bitmaps.push(await createImageBitmap(new Blob([h.frames[i]], { type: 'image/jpeg' })));
    }
  } catch (e) {
    bitmaps.forEach(b => b.close());
    events.blocked({ rule: e.rule || 'R-04', reason: `하이라이트 장면을 쓰지 않습니다 — ${e.message}` }, '정지 그림만 사용');
    return;
  }
  clearHighlight();
  highlight = { frames: bitmaps, delay: h.delay, width: w, height: ht };
  $('gifScene').value = 'highlight';
  events.pass('I-10', `게임 하이라이트 수신 — ${bitmaps.length}장 검사 통과`, `${origin} · ${w}×${ht}px · 장면 간격 ${h.delay / 100}초`, '움직이는 카드(GIF) 「게임 하이라이트」 장면으로 사용');
  syncHighlightUI();
}
$('hlScrub').addEventListener('input', e => { previewFrame = Math.max(-1, Math.min(Number(e.target.value), highlight ? highlight.frames.length - 1 : -1)); syncHighlightUI(); render(); });
$('gifScene').addEventListener('change', syncHighlightUI);
$('hlLen').addEventListener('change', syncHighlightUI);
function syncImageUI() {
  const has = !!image;
  if (!has) panning = false;
  const z = Math.round(view.zoom * 100);
  $('imgZoom').value = z; $('imgZoomOut').textContent = z + '%';
  $('imgZoom').disabled = $('panToggle').disabled = !has;
  $('imgReset').disabled = !has || (z === 100 && view.cx === 0.5 && view.cy === 0.5);
  $('panToggle').setAttribute('aria-pressed', String(panning));
  $('panToggle').textContent = panning ? '옮기기 끝내기' : '그림 옮기기';
  canvas.classList.toggle('panning', panning);
  $('modeHint').textContent = redacting ? '가릴 곳을 끌어서 사각형을 그리세요. 여러 개를 그릴 수 있습니다.'
    : panning ? '그림을 끌어 옮기세요. 마우스 휠로 확대·축소합니다.'
    : '문구를 끌어 위치를 옮기세요.';
}

// ───────── 입력 연결 ─────────
function bind(id, key, parse = v => v, evt = 'input') {
  $(id).addEventListener(evt, e => { S[key] = parse(e.target.value); syncUI(); changed(); });
}
bind('fit', 'fit', v => v === 'contain' ? 'contain' : 'cover', 'change');
bind('dim', 'dim', Number);
bind('side', 'side', v => Object.hasOwn(SIDE_COLOR, v) ? v : 'red', 'change');
bind('verdict', 'verdict', v => v, 'change');
bind('tag', 'tag'); bind('text', 'text'); bind('note', 'note');
bind('size', 'size', Number);
bind('align', 'align', v => v === 'center' ? 'center' : 'left', 'change');
bind('color', 'color');
bind('posX', 'x', Number); bind('posY', 'y', Number);

for (const c of ['#f1ede4', '#ffffff', '#f2b33d', '#e8553f', '#4fb3e8', '#6fd49a', '#10151e']) {
  const b = el('button', 'sw'); b.type = 'button'; b.dataset.color = c; b.style.background = c; b.setAttribute('aria-label', `글자 색 ${c}`);
  b.addEventListener('click', () => { S.color = c; syncUI(); changed(); });
  $('swatches').append(b);
}
$('ratioSeg').addEventListener('click', e => {
  const r = e.target.dataset && e.target.dataset.ratio;
  if (r && Object.hasOwn(RATIOS, r)) { S.ratio = r; syncUI(); changed(); }
});

// ───────── 미리보기에서 끌기: 문구 이동 / 가림 사각형 그리기 / 그림 옮기기 ─────────
const pointAt = e => { const r = canvas.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
const pointAtRaw = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
// 가림 사각형은 그림 기준 좌표로 다룬다(그림이 없으면 카드 기준).
function basisNow() { return (layout && layout.imageRect) || { dx: 0, dy: 0, dw: canvas.width, dh: canvas.height }; }
function toImage(p) { const b = basisNow(); return { x: (p.x * canvas.width - b.dx) / b.dw, y: (p.y * canvas.height - b.dy) / b.dh }; }
function rectFrom(a, b) {
  // 그림 바깥으로 그린 부분은 잘라 낸다. 남는 것이 없으면 null.
  const x0 = Math.max(0, Math.min(a.x, b.x)), y0 = Math.max(0, Math.min(a.y, b.y));
  const x1 = Math.min(1, Math.max(a.x, b.x)), y1 = Math.min(1, Math.max(a.y, b.y));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
const clamp01 = v => Math.min(1, Math.max(0, v));
function setZoom(z, anchor) {
  // anchor(카드 기준 0~1)에 있던 그림의 지점이 확대 뒤에도 같은 자리에 머물도록 중심을 옮긴다.
  const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
  if (anchor && layout && layout.imageRect) {
    const b = layout.imageRect, k = next / view.zoom, W = canvas.width, H = canvas.height;
    const ix = (anchor.x * W - b.dx) / b.dw, iy = (anchor.y * H - b.dy) / b.dh;
    view.cx = clamp01(ix - (anchor.x * W - W / 2) / (b.dw * k));
    view.cy = clamp01(iy - (anchor.y * H - H / 2) / (b.dh * k));
  }
  view.zoom = next;
  syncImageUI(); render();
}
let drag = null;
canvas.addEventListener('pointerdown', e => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  const p = pointAt(e);
  canvas.setPointerCapture(e.pointerId);
  if (redacting) { drag = { kind: 'redact', a: toImage(pointAtRaw(e)) }; }
  else if (panning && image) {
    const b = basisNow();
    drag = { kind: 'pan', p0: pointAtRaw(e), cx0: view.cx, cy0: view.cy, dw: b.dw, dh: b.dh };
    canvas.classList.add('dragging');
  } else {
    // 화면에 실제로 그려진 위치를 기준점으로 삼아, 잡은 자리에서 그대로 따라오게 한다.
    if (layout) { const b = layout.block; S.x = (S.align === 'center' ? b.left + b.width / 2 : b.left) / layout.width; S.y = b.top / layout.height; }
    drag = { kind: 'move', dx: p.x - S.x, dy: p.y - S.y };
    canvas.classList.add('dragging');
  }
  e.preventDefault();
});
canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  if (drag.kind === 'redact') {
    pending = rectFrom(drag.a, toImage(pointAtRaw(e)));
    render();
  } else if (drag.kind === 'pan') {
    const q = pointAtRaw(e);
    view.cx = clamp01(drag.cx0 - (q.x - drag.p0.x) * canvas.width / drag.dw);
    view.cy = clamp01(drag.cy0 - (q.y - drag.p0.y) * canvas.height / drag.dh);
    syncImageUI(); render();
  } else {
    const p = pointAt(e);
    S.x = Math.min(1, Math.max(0, p.x - drag.dx)); S.y = Math.min(1, Math.max(0, p.y - drag.dy));
    syncUI(); changed();
  }
});
function endDrag() {
  if (!drag) return;
  if (drag.kind === 'redact' && pending) {
    if (S.redactions.length >= LIMITS.REDACTIONS) toast(`가림 사각형은 최대 ${LIMITS.REDACTIONS}개까지 그릴 수 있습니다.`, true);
    else if (validateRedaction(pending)) {
      S.redactions.push(pending);
      events.info('I-05', '가림 처리 추가', `불투명 사각형 ${S.redactions.length}개 적용 중`, '저장 파일에 그대로 반영');
    }
  }
  pending = null; drag = null; canvas.classList.remove('dragging');
  syncRedactUI(); render(); renderEvidence();
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', e => {
  if (!panning || !image) return;            // 옮기기 모드가 아닐 때는 페이지 스크롤을 막지 않는다
  e.preventDefault();
  setZoom(view.zoom * Math.exp(-e.deltaY * 0.0015), pointAtRaw(e));
}, { passive: false });
$('redactToggle').addEventListener('click', () => { redacting = !redacting; if (redacting) panning = false; syncRedactUI(); });
$('panToggle').addEventListener('click', () => { panning = !panning; if (panning) redacting = false; syncRedactUI(); });
$('imgZoom').addEventListener('input', e => setZoom(Number(e.target.value) / 100, { x: 0.5, y: 0.5 }));
$('imgReset').addEventListener('click', () => { resetView(); syncImageUI(); render(); });
$('redactUndo').addEventListener('click', () => { S.redactions.pop(); syncRedactUI(); render(); renderEvidence(); });
$('redactClear').addEventListener('click', () => { S.redactions = []; syncRedactUI(); render(); renderEvidence(); });

// ───────── 이미지 불러오기 ─────────
// 순서: ① 크기 상한 → ② 매직 바이트·해상도 검사(픽셀을 펼치기 전) → ③ 디코딩 → ④ 통과했을 때에만 기존 이미지를 교체.
// 어느 단계에서든 실패하면 편집 중이던 이미지·문구·가림은 그대로 남는다.
async function handleFile(file) {
  if (!file) return;
  const name = String(file.name || '이름 없음').slice(0, 80);
  const status = $('fileStatus');
  const reject = r => {
    setStatus(status, 'err', `불러오지 않았습니다 — ${name}`, `${r.reason} 편집 중이던 내용은 그대로입니다. (규칙 ${r.rule})`);
    events.blocked({ rule: r.rule, reason: `${name}: ${r.reason}` }, '불러오지 않음 · 기존 작업 유지');
    toast('이 파일은 불러오지 않았습니다. 기존 작업은 그대로입니다.', true);
  };
  if (file.size > LIMITS.FILE_BYTES) return reject({ rule: 'R-02', reason: `파일이 ${kb(file.size)}입니다. 최대 ${LIMITS.FILE_BYTES / 1048576}MB까지 불러올 수 있습니다.` });
  let bytes;
  try { bytes = new Uint8Array(await file.arrayBuffer()); }
  catch (e) { return reject({ rule: 'R-04', reason: '파일을 읽는 중 오류가 났습니다.' }); }
  const r = inspectImage(bytes, { name: file.name, type: file.type });
  if (!r.ok) return reject(r);
  let bmp;
  try { bmp = await createImageBitmap(new Blob([bytes], { type: r.format === 'PNG' ? 'image/png' : 'image/jpeg' })); }
  catch (e) { return reject({ rule: 'R-04', reason: `${r.format} 머리말은 맞지만 그림으로 해석할 수 없습니다. 파일이 손상된 것 같습니다.` }); }

  const meta = scanMetadata(bytes);
  const hadRedactions = S.redactions.length;
  if (image && image.close) image.close();
  image = bmp; S.redactions = []; lastExport = null; resetView(); clearHighlight();
  source = { name, format: r.format, width: r.width, height: r.height, bytes: bytes.length, sha256: await sha256(bytes), metadata: meta.items };
  const metaMsg = meta.count ? `원본에서 메타데이터 ${meta.count}건(${[...new Set(meta.items)].join(', ')})을 발견했습니다. 저장 파일에는 따라가지 않습니다.` : '원본 메타데이터 0건.';
  setStatus(status, meta.gps ? 'warn' : 'ok', `${r.format} ${r.width}×${r.height}px · ${kb(bytes.length)}`, `${metaMsg}${hadRedactions ? ' 이전 이미지의 가림 사각형은 지웠습니다.' : ''}`);
  events.pass('I-01', `이미지 수락 — 매직 바이트 ${r.format}`, `${name} · ${r.width}×${r.height}px · ${kb(bytes.length)} · 메타데이터 ${meta.count}건${meta.gps ? '(위치 정보 포함)' : ''} · SHA-256 ${source.sha256.slice(0, 16)}…`, '편집기에 반영');
  $('imageRemove').disabled = false;
  syncRedactUI(); render(); renderEvidence();
  return true;
}
// 캡처한 그림을 Ctrl+V로 붙여넣기 — 파일을 불러올 때와 똑같은 검사를 거친다. 글자 칸에 붙여넣을 때는 건드리지 않는다.
document.addEventListener('paste', e => {
  if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
  const items = e.clipboardData ? Array.from(e.clipboardData.items) : [];
  const item = items.find(i => i.kind === 'file');
  if (!item) return;
  e.preventDefault();
  const f = item.getAsFile();
  const ext = f && /jpe?g/.test(f.type) ? 'jpg' : 'png';
  if (f) handleFile(f.name && f.name !== 'image.png' ? f : new File([f], `붙여넣은 그림.${ext}`, { type: f.type }));
});
$('fileInput').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; handleFile(f); });
const drop = $('drop');
for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); });
for (const t of ['dragleave', 'drop']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); });
drop.addEventListener('drop', e => handleFile(e.dataTransfer && e.dataTransfer.files[0]));
// 창 아무 데나 떨어뜨린 파일을 브라우저가 열어 버려 작업이 사라지는 일을 막는다.
for (const t of ['dragover', 'drop']) window.addEventListener(t, e => e.preventDefault());
$('imageRemove').addEventListener('click', () => {
  if (image && image.close) image.close();
  image = null; source = null; lastExport = null; S.redactions = []; resetView(); panning = false; clearHighlight();
  $('imageRemove').disabled = true;
  setStatus($('fileStatus'), '', '', '이미지를 뺐습니다. 진영 색 배경으로 카드를 만듭니다.');
  syncRedactUI(); render(); renderEvidence();
});

// ───────── 공개 전 점검(DLP) ─────────
// 내보내기 직전에 사람이 적은 글자를 검사한다. 막을 만한 것이 있으면 사용자에게 묻고, 답을 기다린다.
// 원문 값은 화면·로그 어디에도 남기지 않는다(가린 값만).
const FIELD_INPUT = { '태그': 'tag', '문구': 'text', '보조 문구': 'note', '템플릿 이름': 'tplName' };
const SEV_KO = { high: '높음', med: '중간', info: '안내' };
const cardFields = () => ({ '태그': S.tag, '문구': S.text, '보조 문구': S.note });
let dlpAnswer = null;
function askDlp(findings, purpose) {
  const list = $('dlpList'); list.replaceChildren();
  for (const f of findings) {
    const li = el('li', f.sev);
    li.append(el('span', 'r', `${f.rule} · ${SEV_KO[f.sev]}`), el('span', null, `${f.name} — ${f.field}`), el('span', 'v', f.masked + (f.note ? ` · ${f.note}` : '')));
    list.append(li);
  }
  $('dlpLead').textContent = `${purpose} 전에 확인하세요. 아래 값이 그대로 공개될 수 있습니다. 값은 일부만 보여 줍니다.`;
  return new Promise(resolve => { dlpAnswer = resolve; $('dlp').showModal(); $('dlpFix').focus(); });
}
function answerDlp(go) { const r = dlpAnswer; dlpAnswer = null; if ($('dlp').open) $('dlp').close(); if (r) r(go); }
$('dlpFix').addEventListener('click', () => answerDlp(false));
$('dlpGo').addEventListener('click', () => answerDlp(true));
$('dlp').addEventListener('cancel', () => answerDlp(false));          // Esc = 고치러 가기
$('dlp').addEventListener('close', () => answerDlp(false));
/** 통과하면 { ok:true, note }를, 사용자가 멈추면 { ok:false }를 돌려준다. */
async function preflight(fields, purpose) {
  const found = scanFields(fields), stop = blocking(found);
  const info = found.filter(f => f.sev === 'info');
  const note = found.length ? `공개 전 점검 ${stop.length}건${info.length ? ` · 안내 ${info.length}건` : ''}` : '공개 전 점검 0건';
  if (!stop.length) return { ok: true, note };
  const go = await askDlp(found, purpose);
  const worst = stop.some(f => f.sev === 'high') ? 'high' : 'med';
  if (!go) {
    events.add({ rule: stop[0].rule, verdict: 'BLOCKED', sev: worst, title: `공개 전 점검 — ${purpose} 멈춤`, detail: summarize(stop), action: '사용자가 고치러 감 · 저장하지 않음' });
    const first = FIELD_INPUT[stop[0].field]; if (first && $(first)) { $(first).focus(); }
    return { ok: false };
  }
  events.add({ rule: stop[0].rule, verdict: 'INFO', sev: 'info', title: `공개 전 점검 — 사용자 확인 후 ${purpose}`, detail: summarize(stop), action: '실습용 값으로 판단해 그대로 진행' });
  return { ok: true, note: note + ' (사용자 확인)' };
}

// ───────── 저장(다운로드) ─────────
// 화면에 보이는 그 캔버스를 그대로 파일로 만든다. 다시 인코딩하므로 원본의 EXIF·위치 정보는 들어갈 길이 없고,
// 만들어진 파일을 한 번 더 훑어 메타데이터가 0건인지 스스로 확인한다.
async function exportCard(format) {
  const check = await preflight(cardFields(), `${format} 저장`);
  if (!check.ok) { setStatus($('exportStatus'), 'warn', '저장하지 않았습니다', '공개 전 점검에서 멈췄습니다. 표시된 칸을 고친 뒤 다시 저장하세요.'); return; }
  await ensureFonts();
  pending = null; renderNow();
  const type = format === 'JPEG' ? 'image/jpeg' : 'image/png';
  const blob = await new Promise(res => canvas.toBlob(res, type, 0.92));
  const status = $('exportStatus');
  if (!blob) { setStatus(status, 'err', '저장하지 못했습니다', '브라우저가 이미지를 만들지 못했습니다. 다시 시도해 주세요.'); return; }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const meta = scanMetadata(bytes), hash = await sha256(bytes);
  const name = `ss-card-${S.ratio.replace(':', 'x')}-${S.verdict.toLowerCase()}-${stamp()}.${format === 'JPEG' ? 'jpg' : 'png'}`;
  lastExport = { name, format, width: canvas.width, height: canvas.height, bytes: bytes.length, sha256: hash, metadataCount: meta.count, at: Date.now() };
  downloadBlob(blob, name);
  setStatus(status, meta.count ? 'err' : 'ok', `저장했습니다 — ${name}`,
    `${canvas.width}×${canvas.height}px · ${kb(bytes.length)} · 메타데이터 ${meta.count}건 · SHA-256 ${hash.slice(0, 16)}…`);
  events.pass('I-02', `카드 저장 — 메타데이터 ${meta.count}건`, `${name} · ${check.note} · ${canvas.width}×${canvas.height}px · 가림 ${S.redactions.length}개 · SHA-256 ${hash.slice(0, 16)}…`, '다시 인코딩해 원본 메타데이터 제거');
  renderEvidence();
}
// ───────── 움직이는 카드(GIF) ─────────
// 같은 렌더러로 프레임을 그리고(가림은 모든 프레임에), 인코딩은 Web Worker에서 한다. 만든 파일을 다시 읽어
// 프레임 수·메타데이터를 확인한 뒤 내려받는다.
// 한 장씩 보내고, 받았다는 답을 기다린 뒤 다음 장을 보낸다(대기열에 프레임이 쌓여 메모리를 먹지 않게).
// Worker를 못 쓰는 환경이면 같은 방식으로 화면 스레드에서 압축한다.
async function startEncoder(width, height, samples) {
  try {
    const worker = new Worker(new URL('./gif-worker.js', import.meta.url), { type: 'module' });
    let waiting = null;
    worker.onmessage = e => { const w = waiting; waiting = null; if (!w) return; e.data.ok ? w.resolve(e.data) : w.reject(new Error(e.data.error)); };
    worker.onerror = e => { const w = waiting; waiting = null; if (w) w.reject(new Error(e.message || 'worker error')); };
    const call = (msg, transfer) => new Promise((resolve, reject) => { waiting = { resolve, reject }; worker.postMessage(msg, transfer || []); });
    await call({ cmd: 'start', width, height, samples: samples.map(d => d.buffer) }, samples.map(d => d.buffer));
    return {
      add: (data, delay) => call({ cmd: 'frame', buffer: data.buffer, delay }, [data.buffer]),
      finish: async () => { try { return await call({ cmd: 'finish' }); } finally { worker.terminate(); } },
      abort: () => worker.terminate()
    };
  } catch (e) {
    const st = new GifStream(width, height, samples);
    return { add: async (data, delay) => st.add(data, delay), finish: async () => st.finish(), abort: () => {} };
  }
}
async function exportGif() {
  const scene = Object.hasOwn(SCENES, $('gifScene').value) ? $('gifScene').value : 'intro';
  const width = $('gifSize').value === '1080' ? 1080 : 540;
  const check = await preflight(cardFields(), 'GIF 저장');
  const status = $('exportStatus'), btn = $('dlGif');
  if (!check.ok) { setStatus(status, 'warn', '저장하지 않았습니다', '공개 전 점검에서 멈췄습니다. 표시된 칸을 고친 뒤 다시 저장하세요.'); return; }
  await ensureFonts();
  btn.disabled = true; btn.textContent = '만드는 중…';
  setStatus(status, '', '', `「${SCENES[scene]}」 GIF를 만드는 중입니다…`);
  let enc = null;
  try {
    await new Promise(r => requestAnimationFrame(() => r()));
    const useHl = scene === 'highlight' && highlight;
    const span = useHl ? highlightSpan() : null;
    const plan = planFrames({ ...S, redactions: S.redactions.slice() }, useHl ? 'highlight' : (scene === 'highlight' ? 'intro' : scene), span);
    const fr = frameRenderer(plan, { image, view, width, frames: useHl ? highlight.frames : null });
    const w = fr.width, h = fr.height, n = fr.count;
    enc = await startEncoder(w, h, [0, n >> 1, n - 1].map(i => fr.render(i).data));   // 팔레트: 처음·가운데·마지막
    for (let i = 0; i < n; i++) {
      const f = fr.render(i);
      await enc.add(f.data, f.delay);
      if (i % 6 === 5) { btn.textContent = `만드는 중… ${i + 1}/${n}`; await new Promise(r => setTimeout(r, 0)); }
    }
    const out = await enc.finish(); enc = null;
    const bytes = out.bytes instanceof Uint8Array ? out.bytes : new Uint8Array(out.bytes);
    const info = gifInfo(bytes), meta = scanMetadata(bytes), hash = await sha256(bytes);
    if (!info || info.frames < 2) throw new Error('만든 GIF를 다시 읽지 못했습니다');
    const name = `ss-card-${S.ratio.replace(':', 'x')}-${S.verdict.toLowerCase()}-${scene}-${stamp()}.gif`;
    const secs = (info.delays.reduce((a, b) => a + b, 0) / 100).toFixed(1);
    lastExport = { name, format: 'GIF', width: w, height: h, bytes: bytes.length, sha256: hash, metadataCount: meta.count, at: Date.now(), frames: info.frames };
    downloadBlob(new Blob([bytes], { type: 'image/gif' }), name);
    setStatus(status, meta.count ? 'err' : 'ok', `저장했습니다 — ${name}`, `${w}×${h}px · ${info.frames}프레임 · ${secs}초 · ${kb(bytes.length)} · 메타데이터 ${meta.count}건 · SHA-256 ${hash.slice(0, 16)}…`);
    events.pass('I-07', `GIF 저장 — ${SCENES[scene]} · 메타데이터 ${meta.count}건`, `${name} · ${check.note} · ${info.frames}프레임 ${secs}초 · 가림 ${S.redactions.length}개(모든 프레임${useHl && S.redactions.length ? ' · 움직이는 장면이라 장면별 확인 필요' : ''}) · SHA-256 ${hash.slice(0, 16)}…`, '같은 렌더러로 한 장씩 그려 압축 · 256색 GIF');
    renderEvidence();
  } catch (e) {
    if (enc) enc.abort();
    setStatus(status, 'err', 'GIF를 만들지 못했습니다', String(e && e.message || e).slice(0, 120));
  } finally {
    btn.disabled = false; btn.textContent = 'GIF로 저장';
  }
}
$('dlGif').addEventListener('click', exportGif);
$('dlPng').addEventListener('click', () => exportCard('PNG'));
$('dlJpeg').addEventListener('click', () => exportCard('JPEG'));

// ───────── 증적 패널 ─────────
function renderEvidence() {
  const rows = [];
  if (source) rows.push(['원본 파일', source.name], ['원본 형식', `${source.format} · ${source.width}×${source.height}px · ${kb(source.bytes)}`],
    ['원본 SHA-256', source.sha256], ['원본 메타데이터', source.metadata.length ? [...new Set(source.metadata)].join(', ') : '0건']);
  else rows.push(['원본 파일', '없음 (자체 생성 배경)']);
  rows.push(['가림 처리', `${S.redactions.length}개`]);
  if (source) rows.push(['그림 크기', `${Math.round(view.zoom * 100)}%`]);
  if (lastExport) rows.push(['저장 파일', lastExport.name], ['저장 형식', `${lastExport.format} · ${lastExport.width}×${lastExport.height}px · ${kb(lastExport.bytes)}`],
    ['저장 SHA-256', lastExport.sha256], ['저장 메타데이터', `${lastExport.metadataCount}건`]);
  if (lastExport && lastExport.frames) rows.push(['GIF 프레임', `${lastExport.frames}장`]);
  else rows.push(['저장 파일', '아직 저장하지 않았습니다']);
  const dl = $('evList'); dl.replaceChildren();
  for (const [k, v] of rows) dl.append(el('dt', null, k), el('dd', null, v));
  $('evExport').disabled = !lastExport;
}
$('evExport').addEventListener('click', () => {
  if (!lastExport) return;
  const manifest = {
    schema: 'ss-studio/evidence@1', createdAt: new Date().toISOString(),
    source: source ? { name: source.name, format: source.format, width: source.width, height: source.height, bytes: source.bytes, sha256: source.sha256, metadataFound: [...new Set(source.metadata)] } : null,
    output: { name: lastExport.name, format: lastExport.format, width: lastExport.width, height: lastExport.height, bytes: lastExport.bytes, sha256: lastExport.sha256, metadataCount: lastExport.metadataCount, ...(lastExport.frames ? { frames: lastExport.frames } : {}) },
    redactions: S.redactions.length,
    imageView: image ? { zoom: Math.round(view.zoom * 100) / 100, centerX: Math.round(view.cx * 1000) / 1000, centerY: Math.round(view.cy * 1000) / 1000 } : null,
    card: { ratio: S.ratio, side: S.side, verdict: S.verdict }
  };
  downloadBlob(new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }), lastExport.name.replace(/\.(png|jpg|gif)$/, '') + '.evidence.json');
});

// ───────── 템플릿 CRUD ─────────
const tplFields = name => ({ name, ratio: S.ratio, side: S.side, verdict: S.verdict, tag: S.tag, text: S.text, note: S.note, x: S.x, y: S.y, size: S.size, color: S.color, align: S.align, dim: S.dim });
function applyTemplate(t) {
  const { id, name, updatedAt, ...fields } = t;
  Object.assign(S, fields); currentTplId = id; $('tplName').value = name;
  syncUI(); changed(); renderTemplates();
}
function renderTemplates() {
  const list = templates.list(), ul = $('tplList');
  $('tplCount').textContent = `${list.length}/${LIMITS.TEMPLATES}`;
  $('tplExport').disabled = list.length === 0;
  ul.replaceChildren();
  if (!list.length) { ul.append(el('li', 'empty', '저장된 템플릿이 없습니다. 위에서 새로 저장하거나 기본 팩을 넣어 보세요.')); return; }
  for (const t of [...list].sort((a, b) => b.updatedAt - a.updatedAt)) {
    const li = el('li', t.id === currentTplId ? 'current' : ''); li.dataset.id = t.id; li.style.setProperty('--c', SIDE_COLOR[t.side]);
    li.append(el('span', 'nm', t.name), el('span', 'meta', `${t.ratio} · ${t.verdict} · 수정 ${clock(t.updatedAt)}`));
    const row = el('div', 'btnrow');
    const mk = (label, act, cls = 'btn') => { const b = el('button', cls, label); b.type = 'button'; b.dataset.act = act; return b; };
    row.append(mk('불러오기', 'load'), mk('현재 설정으로 수정', 'update'), mk('삭제', 'delete', 'btn ghost'));
    li.append(row); ul.append(li);
  }
}
$('tplList').addEventListener('click', async e => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const id = b.closest('li').dataset.id, t = templates.get(id), status = $('tplStatus');
  if (!t) { renderTemplates(); return; }
  if (b.dataset.act === 'load') { applyTemplate(t); setStatus(status, 'ok', '', `"${t.name}" 템플릿을 불러왔습니다.`); }
  else if (b.dataset.act === 'update') {
    const name = (currentTplId === id && $('tplName').value.trim()) || t.name;
    if (!(await preflight({ '템플릿 이름': name, ...cardFields() }, '템플릿 수정')).ok) { setStatus(status, 'warn', '', '공개 전 점검에서 멈춰 수정하지 않았습니다.'); return; }
    const r = templates.update(id, tplFields(name));
    if (!r.ok) { setStatus(status, 'err', '수정하지 못했습니다', r.reason); return; }
    currentTplId = id; renderTemplates(); setStatus(status, 'ok', '', `"${name}" 템플릿을 현재 설정으로 수정했습니다.`);
  } else if (b.dataset.act === 'delete') {
    if (b.dataset.armed !== '1') {      // 두 번 눌러야 지운다
      b.dataset.armed = '1'; b.textContent = '정말 삭제'; b.className = 'btn danger';
      setTimeout(() => { if (b.isConnected) { b.dataset.armed = ''; b.textContent = '삭제'; b.className = 'btn ghost'; } }, 4000);
      return;
    }
    templates.remove(id); if (currentTplId === id) currentTplId = null;
    renderTemplates(); setStatus(status, 'ok', '', `"${t.name}" 템플릿을 삭제했습니다.`);
  }
});
$('tplCreate').addEventListener('click', async () => {
  const name = $('tplName').value.trim(), status = $('tplStatus');
  if (!name) { setStatus(status, 'err', '', '템플릿 이름을 먼저 적어 주세요.'); $('tplName').focus(); return; }
  if (!(await preflight({ '템플릿 이름': name, ...cardFields() }, '템플릿 저장')).ok) { setStatus(status, 'warn', '', '공개 전 점검에서 멈춰 저장하지 않았습니다.'); return; }
  const r = templates.create(tplFields(name));
  if (!r.ok) { setStatus(status, 'err', '저장하지 못했습니다', r.reason); return; }
  currentTplId = r.template.id; renderTemplates(); setStatus(status, 'ok', '', `"${name}" 템플릿을 저장했습니다.`);
});
$('tplExport').addEventListener('click', async () => {
  const list = templates.list(); if (!list.length) return;
  const fields = {}; for (const t of list) Object.assign(fields, { [`「${t.name}」 이름`]: t.name, [`「${t.name}」 태그`]: t.tag, [`「${t.name}」 문구`]: t.text, [`「${t.name}」 보조 문구`]: t.note });
  if (!(await preflight(fields, 'JSON 내보내기')).ok) { setStatus($('tplStatus'), 'warn', '', '공개 전 점검에서 멈춰 내보내지 않았습니다.'); return; }
  downloadBlob(new Blob([buildTemplateFile(list)], { type: 'application/json' }), `ss-studio-templates-${stamp()}.json`);
  events.info('I-06', '템플릿 내보내기', `${list.length}건`, 'JSON 파일로 저장');
});

// 가져오기: 전체 검증 → 통과했을 때에만 저장. 실패하면 저장소를 아예 건드리지 않는다.
function importTemplates(text, label) {
  const status = $('tplStatus'), before = templates.list().length;
  const parsed = parseTemplateFile(text);
  const r = parsed.ok ? templates.merge(parsed.templates) : parsed;
  if (!r.ok) {
    setStatus(status, 'err', `가져오지 않았습니다 — ${label}`, `${r.reason} 기존 템플릿 ${before}개는 그대로입니다. (규칙 ${r.rule})`);
    events.blocked({ rule: r.rule, reason: `${label}: ${r.reason}` }, `저장 전 거부 · 기존 템플릿 ${before}개 유지`);
    toast('JSON을 가져오지 않았습니다. 기존 템플릿은 그대로입니다.', true);
    return false;
  }
  renderTemplates();
  setStatus(status, 'ok', `가져왔습니다 — ${label}`, `새로 추가 ${r.added}개 · 같은 ID 갱신 ${r.updated}개 · 현재 ${r.total}개`);
  events.pass('I-03', '템플릿 가져오기 — 스키마 검증 통과', `${label} · 추가 ${r.added} · 갱신 ${r.updated}`, '저장소에 반영');
  return true;
}
$('tplImport').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const label = String(f.name || 'JSON').slice(0, 60);
  if (f.size > LIMITS.JSON_BYTES) {
    const r = { rule: 'R-08', reason: `JSON이 ${kb(f.size)}입니다. 최대 ${LIMITS.JSON_BYTES / 1024}KB까지 가져옵니다.` };
    setStatus($('tplStatus'), 'err', `가져오지 않았습니다 — ${label}`, `${r.reason} 기존 템플릿은 그대로입니다. (규칙 R-08)`);
    events.blocked({ rule: r.rule, reason: `${label}: ${r.reason}` }, '읽기 전 거부'); return;
  }
  let text; try { text = await f.text(); } catch (err) { text = null; }
  importTemplates(text, label);
});
$('tplStarter').addEventListener('click', async () => {
  // 기본 팩도 사용자가 가져오는 JSON과 똑같은 검증 경로를 지난다.
  try { const res = await fetch('samples/starter-pack.json'); if (!res.ok) throw 0; importTemplates(await res.text(), '기본 팩 3종'); }
  catch (e) { setStatus($('tplStatus'), 'err', '', '기본 팩 파일을 불러오지 못했습니다.'); }
});

// ───────── 카탈로그 경로로 채우기 ─────────
const STAGE = { initial_access: '초기 침투', lateral: '측면 이동', privesc: '권한 상승' };
async function loadCatalog() {
  try {
    const data = await (await fetch('data/catalog.json')).json();
    const ok = p => p && [p.id, p.name, p.stage, p.rootCause, p.signal, p.harden].every(v => typeof v === 'string') && Array.isArray(p.attack) && p.attack.every(a => typeof a === 'string');
    catalog = Array.isArray(data.paths) ? data.paths.filter(ok) : [];
  } catch (e) { catalog = []; }
  const sel = $('pathPick');
  for (const p of catalog) { const o = el('option', null, `${p.id} · ${p.name}`); o.value = p.id; sel.append(o); }
}
$('pathPick').addEventListener('change', e => { $('pathFill').disabled = !e.target.value; });
$('pathFill').addEventListener('click', () => {
  const p = catalog.find(c => c.id === $('pathPick').value); if (!p) return;
  S.tag = `경로 ${p.id} · ${p.attack.join(' · ')} · ${STAGE[p.stage] || p.stage}`.slice(0, 60);
  S.text = p.name.slice(0, 600);
  if (S.side === 'red') { S.verdict = 'BREACH'; S.note = `근본 원인 — ${p.rootCause}`; }
  else if (S.side === 'blue') { S.verdict = 'BLOCKED'; S.note = `조치 — ${p.harden}`; }
  else { S.verdict = 'TRAPPED'; S.note = `탐지 신호 — ${p.signal}`; }
  S.note = S.note.slice(0, 240);
  syncUI(); changed();
  toast(`경로 ${p.id}의 내용을 ${S.side === 'red' ? '창(근본 원인)' : S.side === 'blue' ? '방패(조치)' : '미끼(탐지 신호)'} 관점으로 채웠습니다.`);
});

// ───────── 보안 로그 패널 ─────────
let unseenBlocked = 0;
function renderLog() {
  const list = events.read(), ol = $('logList');
  const n = v => list.filter(e => e.verdict === v).length;
  const sum = $('logSum'); sum.replaceChildren();
  for (const [num, label] of [[n('BLOCKED'), '막음 (BLOCKED)'], [n('PASS'), '검증 통과 (PASS)'], [list.length, '전체 기록']]) {
    const d = el('div'); d.append(el('b', null, String(num)), el('small', null, label)); sum.append(d);
  }
  ol.replaceChildren();
  if (!list.length) ol.append(el('li', 'empty', '아직 기록이 없습니다. 파일을 불러오거나 JSON을 가져오면 판정이 여기에 쌓입니다.'));
  for (const e of [...list].reverse()) {
    const li = el('li', e.verdict), hd = el('div', 'hd');
    hd.append(el('span', 'vd', e.verdict), el('span', null, e.rule), el('span', null, clock(e.ts)), el('span', null, e.sev === 'info' ? '' : `심각도 ${e.sev === 'high' ? '높음' : e.sev === 'med' ? '중간' : '낮음'}`));
    li.append(hd, el('span', 'tt', e.title));
    if (e.detail) li.append(el('span', 'dt', e.detail));
    if (e.action) li.append(el('span', 'ac', e.action));
    ol.append(li);
  }
  $('logExport').disabled = $('logClear').disabled = list.length === 0;
  const badge = $('logBadge'); badge.hidden = unseenBlocked === 0; badge.textContent = String(unseenBlocked);
}
events.onChange(e => {
  if (e && e.verdict === 'BLOCKED' && $('panel-log').hidden) unseenBlocked++;
  renderLog();
});
$('logExport').addEventListener('click', () => {
  const list = events.read();
  downloadBlob(new Blob([JSON.stringify({ schema: 'ss-studio/events@1', exportedAt: new Date().toISOString(), events: list }, null, 2)], { type: 'application/json' }), `ss-studio-events-${stamp()}.json`);
});
$('logClear').addEventListener('click', () => { unseenBlocked = 0; events.clear(); });

// ───────── 탭 ─────────
const tabs = ['tpl', 'log', 'ev'];
function selectTab(name, focus = false) {
  for (const t of tabs) {
    const on = t === name, b = $('tab-' + t);
    b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; $('panel-' + t).hidden = !on;
    if (on && focus) b.focus();
  }
  if (name === 'log') { unseenBlocked = 0; renderLog(); }
}
for (const t of tabs) {
  $('tab-' + t).addEventListener('click', () => selectTab(t));
  $('tab-' + t).addEventListener('keydown', e => {
    const i = tabs.indexOf(t);
    if (e.key === 'ArrowRight') selectTab(tabs[(i + 1) % tabs.length], true);
    else if (e.key === 'ArrowLeft') selectTab(tabs[(i + tabs.length - 1) % tabs.length], true);
  });
}

// ───────── 사용법 대화상자 ─────────
const help = $('help');
function openHelp() { if (!help.open) { help.showModal(); $('helpClose').focus(); } }
$('helpOpen').addEventListener('click', openHelp);
$('helpClose').addEventListener('click', () => help.close());
help.addEventListener('click', e => {
  if (e.target === help) help.close();                                   // 바깥(어두운 배경)을 누르면 닫힘
  const a = e.target.closest('a');
  if (!a) return;
  if (a.matches('[data-close]')) { help.close(); return; }               // 테스트 링크: 닫고 결과를 보여 줌
  const href = a.getAttribute('href') || '';
  if (href.startsWith('#h-')) { e.preventDefault(); const t = help.querySelector(href); if (t) t.scrollIntoView({ block: 'start' }); }
});
help.addEventListener('close', () => $('helpOpen').focus());
document.addEventListener('keydown', e => {
  if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
  e.preventDefault(); openHelp();
});

// ───────── 게임에서 넘어온 전투 기록 (#record=…) ─────────
// 주소는 누구나 만들어 보낼 수 있다. 템플릿 JSON과 똑같이 검증하고, 통과한 값만 문구로 쓴다.
function receiveRecord() {
  const h = parseHash(location.hash);
  if (!h) return;
  history.replaceState(null, '', location.pathname + location.search);   // 주소에서 값을 지운다(새로고침 때 반복 방지)
  const r = decodeRecord(h.record);
  if (!r.ok) {
    events.blocked(r, '링크의 기록을 쓰지 않음 · 편집 내용 유지');
    toast('게임 기록 링크가 올바르지 않아 사용하지 않았습니다.', true);
    return;
  }
  Object.assign(S, recordToDraft(r.record), { x: 0.06, y: 0.4, align: 'left', size: 92 });
  currentTplId = null; syncUI(); changed(); renderTemplates();
  events.pass('I-04', '게임 전투 기록 수신 — 검증 통과', `${r.record.game === 'arena' ? '전투 아레나' : '사건 조사실'} · ${r.record.label || '기록'}`, '카드 초안에 반영');
  toast('게임 전투 기록으로 카드 초안을 만들었습니다.');
  if (h.badNonce) events.blocked({ rule: 'R-12', reason: '주소의 일회용 값 형식이 올바르지 않아 그림을 기다리지 않습니다.' }, '기록 글자만 사용');
  else if (h.nonce && window.opener) receiveGameImage(h.nonce);
}

// ───────── 게임 결과 화면 그림 받기 (교차 출처 메시지 · handoff.js) ─────────
let handoffListener = null;
function receiveGameImage(nonce) {
  const allowed = allowedOrigins(location.hostname), opener = window.opener;
  if (handoffListener) removeEventListener('message', handoffListener);
  let finished = false, timer = 0;
  const stop = () => { finished = true; clearTimeout(timer); removeEventListener('message', handoffListener); handoffListener = null; };
  handoffListener = async ev => {
    if (!looksLikeHandoff(ev.data)) return;                          // 우리와 무관한 메시지는 조용히 무시
    if (!allowed.includes(ev.origin) || ev.source !== opener) {       // ①출처 ②보낸 창
      events.blocked({ rule: 'R-11', reason: `허용되지 않은 ${allowed.includes(ev.origin) ? '창' : `출처(${String(ev.origin).slice(0, 60)})`}에서 온 그림 전달 메시지입니다.` }, '무시 · 그림을 쓰지 않음');
      return;
    }
    if (finished) return;
    const r = validateHandoff(ev.data, nonce);                       // ③일회용 값 ④형식
    if (!r.ok) { events.blocked(r, '무시 · 그림을 쓰지 않음'); return; }
    stop();
    if (r.hlError) events.blocked({ rule: r.hlError.rule, reason: `하이라이트 장면을 쓰지 않습니다 — ${r.hlError.reason}` }, '정지 그림만 사용');
    const file = new File([r.image.bytes], `게임 결과 화면.${r.image.mime === 'image/png' ? 'png' : 'jpg'}`, { type: r.image.mime });
    if (await handleFile(file)) {                                    // 업로드 파일과 같은 매직 바이트·크기 검사
      if (S.dim < 0.5) { S.dim = 0.5; syncUI(); changed(); }          // 게임 화면은 밝은 편이라 글자가 잘 보이게 조금 어둡게
      events.pass('I-08', '게임 결과 화면 수신 — 출처 · 창 · 일회용 값 · 형식 확인', `${ev.origin} · ${kb(r.image.bytes.byteLength)}`, '배경으로 사용');
      toast('게임 결과 화면을 배경으로 넣었습니다.');
      if (r.highlight) { await acceptHighlight(r.highlight, ev.origin); if (highlight) toast(`게임 결과 화면과 하이라이트 ${highlight.frames.length}장을 받았습니다. 「움직이는 카드」에서 「게임 하이라이트」를 고르세요.`); }
    }
  };
  addEventListener('message', handoffListener);
  // 휴대폰(특히 iPhone)은 뒤로 간 게임 탭을 잠재워서 바로 답하지 못한다. 그래서 3분 동안 기다리며,
  // 이 탭이 다시 보일 때(게임 탭에 갔다 돌아옴)와 몇 초마다 "준비됐다"를 다시 알린다. 게임은 첫 번째 것에만 답한다.
  const ready = () => { if (finished || !opener || opener.closed) return; for (const o of allowed) { try { opener.postMessage({ type: 'ss-card-ready', v: 1, nonce }, o); } catch (e) { /* 출처가 다르면 전달되지 않을 뿐 */ } } };
  const onVis = () => { if (document.visibilityState === 'visible') ready(); };
  const deadline = Date.now() + 180000;
  const tick = () => {
    if (finished) { document.removeEventListener('visibilitychange', onVis); return; }
    if (Date.now() < deadline) { ready(); timer = setTimeout(tick, 3000); return; }
    stop(); document.removeEventListener('visibilitychange', onVis);
    events.info('I-09', '게임 결과 화면을 받지 못함', '3분 안에 전달되지 않아 기록 글자만 사용', '—');
    setStatus($('fileStatus'), 'warn', '', '게임 결과 화면이 오지 않아 기록 글자만 썼습니다. 캡처해서 Ctrl+V로 붙여넣거나 파일로 올릴 수 있습니다.');
  };
  document.addEventListener('visibilitychange', onVis);
  ready();
  setStatus($('fileStatus'), '', '', '게임에서 결과 화면을 받는 중… 휴대폰에서 그림이 안 오면 게임 탭으로 잠깐 돌아갔다가 다시 오세요.');
  timer = setTimeout(tick, 3000);
}

// 이미 열려 있는 화면에서 주소만 바뀌는 경우(게임에서 같은 탭으로 다시 넘어옴)에도 받는다.
window.addEventListener('hashchange', receiveRecord);

// ───────── 시작 ─────────
receiveRecord();
syncUI(); renderTemplates(); renderLog(); renderEvidence();
renderNow();                                   // 글꼴이 오기 전에도 일단 그린다
ensureFonts().then(() => { renderNow(); document.documentElement.dataset.ready = '1'; });
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', render);
loadCatalog();
draft.save(S);
// 처음 온 사람에게 한 번만 사용법 위치를 알려 준다.
try { if (!localStorage.getItem('ss_studio_seen_help')) { localStorage.setItem('ss_studio_seen_help', '1'); setTimeout(() => { if (!help.open) toast('처음이세요? 오른쪽 위 「사용법」에서 순서를 볼 수 있어요.'); }, 900); } } catch (e) {}
