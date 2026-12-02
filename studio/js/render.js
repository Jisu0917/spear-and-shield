// 창과 방패 스튜디오 — 카드 렌더러
//
// 미리보기와 다운로드가 "같은 캔버스"를 쓴다. 캔버스는 항상 실제 출력 크기(예: 1080×1350)로 그리고,
// 화면에는 CSS로 줄여서 보여 줄 뿐이다. 그래서 미리보기와 저장 파일의 배치가 어긋날 수 없다.
// 글자는 fillText로만 그린다 — 문구가 HTML로 해석될 일이 없다.

import { RATIOS } from './validate.js';

export const FONT_DISPLAY = '"Black Han Sans", "IBM Plex Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
export const FONT_BODY = '"IBM Plex Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
export const FONT_MONO = '"IBM Plex Mono", "IBM Plex Sans KR", ui-monospace, Menlo, Consolas, monospace';

export const SIDE_COLOR = { red: '#e8553f', blue: '#4fb3e8', honey: '#f2b33d' };
export const VERDICT_STYLE = {
  BREACH:  { label: 'BREACH · 침투 성공', bg: '#e8553f', fg: '#1a0b08' },
  BLOCKED: { label: 'BLOCKED · 방어 성공', bg: '#4fb3e8', fg: '#06141d' },
  TRAPPED: { label: 'TRAPPED · 미끼 탐지', bg: '#f2b33d', fg: '#1a1206' }
};
const NIGHT = '#0e131c';
const MARGIN = 64;          // 기본 스타일의 카드 가장자리 여백(px, 출력 기준)
export const FRAMES = ['classic', 'athena'];
const BRONZE = '#e6c58b', BRONZE_DIM = 'rgba(230,197,139,.42)', MINT = '#8edac6';

/** 스타일별 배치 틀. 문구 묶음은 [left·right 여백, topLimit~bottomLimit] 안에만 놓인다. */
function geometry(frame, W, H) {
  if (frame === 'athena') {
    const inset = 34;                                   // 안쪽 청동 틀의 위치
    const medal = { cx: W / 2, cy: inset + 96, r: 78 }; // 위쪽 가운데 인장
    const footerH = 88;
    return { frame, inset, medal, margin: inset + 54, footerTop: H - inset - footerH, footerH,
      topLimit: medal.cy + medal.r + 30, bottomLimit: H - inset - footerH - 18 };
  }
  return { frame: 'classic', margin: MARGIN, footerTop: H - 84, footerH: 84, topLimit: 10 + 36, bottomLimit: H - 84 - 20 };
}
const MIN_SIZE = 24;        // 문구가 넘칠 때 줄일 수 있는 최소 글자 크기

const segGrapheme = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ko', { granularity: 'grapheme' }) : null;
/** 글자를 "사람이 보는 한 글자" 단위로 나눈다. 가족 이모지(👨‍👩‍👧)나 국기처럼 여러 코드가 합쳐진 글자를 쪼개지 않기 위해서다. */
export function graphemes(s) {
  return segGrapheme ? Array.from(segGrapheme.segment(s), x => x.segment) : Array.from(s);
}

/**
 * 줄바꿈 계산. 직접 넣은 줄바꿈(\n)은 그대로 지키고, 폭을 넘으면 띄어쓰기에서 끊는다.
 * 띄어쓰기 없는 긴 낱말(긴 URL·해시 등)은 글자 단위로 끊는다.
 */
export function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  for (const para of String(text).replace(/\r\n?/g, '\n').split('\n')) {
    if (para === '') { lines.push(''); continue; }
    let line = '';
    for (const tok of para.split(/(\s+)/)) {
      if (tok === '') continue;
      if (ctx.measureText(line + tok).width <= maxWidth) { line += tok; continue; }
      if (/^\s+$/.test(tok)) { if (line) { lines.push(line.trimEnd()); line = ''; } continue; }
      if (line.trim() && ctx.measureText(tok).width <= maxWidth) { lines.push(line.trimEnd()); line = tok; continue; }
      // 낱말 하나가 한 줄보다 길다 → 글자 단위로 채워 넣는다
      for (const g of graphemes(tok)) {
        if (line && ctx.measureText(line + g).width > maxWidth) { lines.push(line.trimEnd()); line = g; }
        else line += g;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// 이미지 없이도 카드를 만들 수 있도록 코드로 그리는 배경(전부 자체 생성 — 외부 이미지 없음).
function drawGeneratedBackground(ctx, W, H, side) {
  const c = SIDE_COLOR[side] || SIDE_COLOR.blue;
  ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.78, H * 0.16, 0, W * 0.78, H * 0.16, Math.max(W, H) * 0.9);
  g.addColorStop(0, c + '55'); g.addColorStop(0.45, c + '14'); g.addColorStop(1, '#00000000');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(241,237,228,.055)'; ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 54) { ctx.beginPath(); ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += 54) { ctx.beginPath(); ctx.moveTo(0, y + .5); ctx.lineTo(W, y + .5); ctx.stroke(); }
  // 진영 문양: 창은 사선, 방패는 동심 호, 미끼는 육각 벌집
  ctx.save(); ctx.globalAlpha = 0.16; ctx.strokeStyle = c; ctx.lineWidth = 3;
  if (side === 'red') {
    for (let i = -4; i < 14; i++) { ctx.beginPath(); ctx.moveTo(W * 0.45 + i * 70, -20); ctx.lineTo(W * 0.45 + i * 70 - H * 0.55, H * 0.55); ctx.stroke(); }
  } else if (side === 'honey') {
    const r = 46, dx = r * 1.5, dy = r * Math.sqrt(3);
    for (let cx = W * 0.5, col = 0; cx < W + r; cx += dx, col++) for (let cy = (col % 2 ? dy / 2 : 0) - dy; cy < H * 0.5; cy += dy) {
      ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k; ctx[k ? 'lineTo' : 'moveTo'](cx + r * Math.cos(a), cy + r * Math.sin(a)); } ctx.closePath(); ctx.stroke();
    }
  } else {
    for (let r = 90; r < W * 1.1; r += 90) { ctx.beginPath(); ctx.arc(W * 0.78, H * 0.16, r, 0, Math.PI * 2); ctx.stroke(); }
  }
  ctx.restore();
}

// ───────── 아테나 프레임 (0xathena 디자인: 청동 이중 틀 · 모서리 장식 · 인장 · 회로망) ─────────

function drawAthenaBackground(ctx, W, H, img) {
  // 회로망 그림을 카드 비율에 맞게 꽉 채우고, 부엉이 머리가 위쪽 3분의 1에 오도록 맞춘다
  const scale = Math.max(W / img.width, H / img.height);
  const dw = img.width * scale, dh = img.height * scale;
  const dx = (W - dw) * 0.57, dy = (H - dh) * 0.28;
  ctx.drawImage(img, dx, dy, dw, dh);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(4,14,25,.25)'); g.addColorStop(0.55, 'rgba(4,14,25,.55)'); g.addColorStop(1, 'rgba(3,12,20,.88)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

function bracket(ctx, x, y, sx, sy, len) {
  // 모서리의 ㄱ자 청동 장식 + 작은 마름모
  ctx.beginPath(); ctx.moveTo(x, y + sy * len); ctx.lineTo(x, y); ctx.lineTo(x + sx * len, y); ctx.stroke();
  const d = 7, cx = x + sx * 16, cy = y + sy * 16;
  ctx.beginPath(); ctx.moveTo(cx, cy - d); ctx.lineTo(cx + d, cy); ctx.lineTo(cx, cy + d); ctx.lineTo(cx - d, cy); ctx.closePath(); ctx.fill();
}

function drawAthenaFrame(ctx, W, H, G, assets) {
  const a = G.inset, b = a - 12;
  ctx.save();
  // 가장자리를 살짝 어둡게 (액자 느낌)
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  // 이중 틀
  ctx.strokeStyle = BRONZE; ctx.lineWidth = 2; ctx.strokeRect(b + 1, b + 1, W - 2 * b - 2, H - 2 * b - 2);
  ctx.strokeStyle = BRONZE_DIM; ctx.lineWidth = 1; ctx.strokeRect(a + 0.5, a + 0.5, W - 2 * a - 1, H - 2 * a - 1);
  // 네 모서리 장식
  ctx.strokeStyle = BRONZE; ctx.fillStyle = BRONZE; ctx.lineWidth = 3;
  const L = 58;
  bracket(ctx, a + 8, a + 8, 1, 1, L); bracket(ctx, W - a - 8, a + 8, -1, 1, L);   // 아래 두 모서리는 바닥 띠 위에 그린다
  // 인장 양옆으로 뻗는 청동 선
  const { cx, cy, r } = G.medal;
  ctx.lineWidth = 1.5; ctx.strokeStyle = BRONZE_DIM;
  ctx.beginPath(); ctx.moveTo(a + 90, cy); ctx.lineTo(cx - r - 18, cy); ctx.moveTo(cx + r + 18, cy); ctx.lineTo(W - a - 90, cy); ctx.stroke();
  // 인장: 바깥 원 · 빛 고리(정지 화면) · 점선 고리 · 투구 그림
  ctx.fillStyle = 'rgba(6,16,22,.72)'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#93805a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.lineCap = 'round'; ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffdf94'; ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI * 0.62, -Math.PI * 0.38); ctx.stroke();
  ctx.setLineDash([6, 7]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(207,172,113,.6)';
  ctx.beginPath(); ctx.arc(cx, cy, r - 8, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffe3a5'; ctx.beginPath(); ctx.arc(cx, cy, r - 8, Math.PI * 0.85, Math.PI * 1.15); ctx.stroke();
  ctx.strokeStyle = MINT; ctx.beginPath(); ctx.arc(cx, cy, r - 8, -Math.PI * 0.15, Math.PI * 0.15); ctx.stroke();
  ctx.lineCap = 'butt';
  if (assets && assets.seal) {
    const d = (r - 14) * 2;
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 4;
    ctx.drawImage(assets.seal, cx - d / 2, cy - d / 2, d, d);
  }
  ctx.restore();
}

function drawAthenaFooter(ctx, W, H, G) {
  const a = G.inset, top = G.footerTop, mid = top + G.footerH / 2 + 2;
  ctx.save();
  ctx.fillStyle = 'rgba(4,12,18,.72)'; ctx.fillRect(a + 1, top, W - 2 * a - 2, G.footerH - 1);
  ctx.strokeStyle = BRONZE_DIM; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(a + 1, top + 0.5); ctx.lineTo(W - a - 1, top + 0.5); ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left'; ctx.fillStyle = BRONZE; ctx.font = `700 26px ${FONT_MONO}`;
  ctx.fillText('0xΛTHΞNΛ', G.margin, mid);
  const wm = ctx.measureText('0xΛTHΞNΛ').width;
  ctx.font = `400 26px ${FONT_DISPLAY}`; ctx.fillStyle = '#f2f3f5';
  ctx.fillText('창과 방패', G.margin + wm + 22, mid);
  ctx.textAlign = 'right'; ctx.font = `400 20px ${FONT_MONO}`; ctx.fillStyle = '#9aa3b2';
  ctx.fillText('SPEAR & SHIELD · BATTLE RECORD', W - G.margin, mid);
  ctx.strokeStyle = BRONZE; ctx.fillStyle = BRONZE; ctx.lineWidth = 3;
  bracket(ctx, a + 8, H - a - 8, 1, -1, 58); bracket(ctx, W - a - 8, H - a - 8, -1, -1, 58);
  ctx.restore();
}

export const ZOOM_MIN = 0.5, ZOOM_MAX = 4;
/**
 * 배경 그림을 맞춤(꽉 채우기·전체 보이기) 크기 × 확대 배율로 그린다.
 * view.cx·cy는 "카드 한가운데에 오는 그림의 지점"(그림 기준 0~1)이다. 기본값 0.5·0.5는 가운데 맞춤.
 */
function drawImageFitted(ctx, img, W, H, fit, view) {
  const iw = img.width, ih = img.height;
  if (!iw || !ih) return null;
  const v = view || {};
  const zoom = clamp(Number.isFinite(v.zoom) ? v.zoom : 1, ZOOM_MIN, ZOOM_MAX);
  const cx = clamp(Number.isFinite(v.cx) ? v.cx : 0.5, 0, 1), cy = clamp(Number.isFinite(v.cy) ? v.cy : 0.5, 0, 1);
  const scale = (fit === 'contain' ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih)) * zoom;
  const dw = iw * scale, dh = ih * scale, dx = W / 2 - cx * dw, dy = H / 2 - cy * dh;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, dx, dy, dw, dh);
  return { dx, dy, dw, dh };
}

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * 카드 한 장을 그린다.
 * @param {HTMLCanvasElement|OffscreenCanvas} canvas
 * @param {object} s  편집 상태: ratio, side, verdict, tag, text, note, x, y, size, color, align, dim, fit, redactions[]
 * @param {{image?: CanvasImageSource, view?: {zoom,cx,cy}, pending?: {x,y,w,h}, assets?: object}} extra
 *        배경 이미지, 확대·이동 상태, 그리는 중인 가림 사각형(그림 기준), 아테나 프레임 그림
 * @returns 배치 정보 — 문구가 줄었는지/잘렸는지를 화면과 검사에서 확인하는 데 쓴다
 */
export function renderCard(canvas, s, extra = {}) {
  const [W, H] = RATIOS[s.ratio] || RATIOS['1:1'];
  const G = geometry(s.frame, W, H);
  // 움직이는 카드용 장면 값 — 배치(줄 나눔·글자 크기)는 항상 완성된 문구 기준으로 계산하고, 그리기만 바꾼다
  //   reveal: 문구를 앞에서부터 몇 글자까지 보일지 · hideBadge: 배지 자리는 두고 그리지 않음
  //   stamp: 배지 도장 진행(0~1) · scan: 스캔선 세로 위치(0~1) · scanLabel: 스캔선 옆 글
  const A = extra.anim || {};
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
  const accent = SIDE_COLOR[s.side] || SIDE_COLOR.blue;

  // 1) 배경
  ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, W, H);
  let imageRect = null;
  if (extra.image) imageRect = drawImageFitted(ctx, extra.image, W, H, s.fit, extra.view);
  else if (G.frame === 'athena' && extra.assets && extra.assets.network) drawAthenaBackground(ctx, W, H, extra.assets.network);
  else drawGeneratedBackground(ctx, W, H, s.side);

  // 1-0) 가독성을 위한 어둡기 (가림보다 먼저 — 가린 자리는 어둡기와 상관없이 순수한 검정)
  if (s.dim > 0) { ctx.fillStyle = `rgba(8,11,17,${s.dim})`; ctx.fillRect(0, 0, W, H); }
  // 1-1) 스캔선 (움직이는 카드 전용) — 관제 화면처럼 위에서 아래로 훑는다.
  //      가림 사각형보다 먼저 그려서, 가린 자리 위에는 어떤 장식도 올라가지 않게 한다.
  if (A.scan != null) {
    const sy = A.scan * H;
    ctx.save();
    const band = ctx.createLinearGradient(0, sy - 120, 0, sy);
    band.addColorStop(0, 'rgba(115,227,207,0)'); band.addColorStop(1, 'rgba(115,227,207,.22)');
    ctx.fillStyle = band; ctx.fillRect(0, sy - 120, W, 120);
    ctx.fillStyle = 'rgba(166,255,239,.95)'; ctx.fillRect(0, sy - 2, W, 4);
    if (A.scanLabel) {
      ctx.font = `700 26px ${FONT_MONO}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
      const tw = ctx.measureText(A.scanLabel).width, lx = W - G.margin, ly = Math.min(Math.max(sy - 34, 40), H - 40);
      ctx.fillStyle = 'rgba(4,16,20,.85)'; roundRect(ctx, lx - tw - 24, ly - 22, tw + 48, 44, 10); ctx.fill();
      ctx.fillStyle = '#a6ffef'; ctx.fillText(A.scanLabel, lx, ly + 1);
    }
    ctx.restore();
  }

  // 2) 가림 처리 — 흐림(블러)·모자이크는 원래 글자를 추정해 되살릴 수 있으므로 불투명한 단색으로 덮는다.
  //    사각형 좌표는 "그림 기준" 비율이다. 그림을 확대·이동해도 가린 자리가 그림을 따라가서, 가렸던 정보가 빠져나오지 않는다.
  const basis = imageRect || { dx: 0, dy: 0, dw: W, dh: H };
  const toCard = r => ({ x: basis.dx + r.x * basis.dw, y: basis.dy + r.y * basis.dh, w: r.w * basis.dw, h: r.h * basis.dh });
  const rects = [...(s.redactions || [])];
  if (extra.pending) rects.push(extra.pending);
  ctx.fillStyle = '#000';
  for (const r of rects.map(toCard)) {
    const x0 = Math.floor(r.x), y0 = Math.floor(r.y);
    ctx.fillRect(x0, y0, Math.ceil(r.x + r.w) - x0, Math.ceil(r.y + r.h) - y0);   // 바깥쪽으로 반올림 — 가장자리 픽셀이 새지 않게
  }
  if (extra.pending) {
    const r = toCard(extra.pending); ctx.strokeStyle = SIDE_COLOR.honey; ctx.lineWidth = 3; ctx.setLineDash([10, 8]);
    ctx.strokeRect(r.x + 1.5, r.y + 1.5, r.w - 3, r.h - 3); ctx.setLineDash([]);
  }

  // 3) 진영 색 띠 · 아테나 틀
  if (G.frame === 'athena') drawAthenaFrame(ctx, W, H, G, extra.assets);
  else { ctx.fillStyle = accent; ctx.fillRect(0, 0, W, 10); }

  // 4) 문구 묶음: [판정 배지] → [태그] → [문구] → [보조 문구]
  const M = G.margin, maxW = W - M * 2;
  const { topLimit, bottomLimit } = G;
  const badge = VERDICT_STYLE[s.verdict] || null;
  const badgeFont = `400 34px ${FONT_DISPLAY}`, tagFont = `400 27px ${FONT_MONO}`;
  const noteSize = 30, noteFont = `400 ${noteSize}px ${FONT_BODY}`;

  ctx.font = tagFont;
  const tagLines = s.tag ? wrapLines(ctx, s.tag, maxW).slice(0, 2) : [];
  ctx.font = noteFont;
  let noteLines = s.note ? wrapLines(ctx, s.note, maxW) : [];
  const badgeH = badge ? 58 : 0;
  const fixedH = () => (badge ? badgeH + 22 : 0) + (tagLines.length ? tagLines.length * 36 + 14 : 0) + (noteLines.length ? 22 + noteLines.length * noteSize * 1.45 : 0);

  // 문구가 카드 높이를 넘으면 ① 글자 크기를 줄이고 ② 그래도 넘으면 끝을 "…"로 줄인다. 잘린 사실은 돌려줘서 화면에 알린다.
  const avail = bottomLimit - topLimit;
  let size = clamp(Math.round(s.size), MIN_SIZE, 160), lines = [], lineH = 0;
  const measure = () => { ctx.font = `400 ${size}px ${FONT_DISPLAY}`; lines = s.text ? wrapLines(ctx, s.text, maxW) : []; lineH = Math.round(size * 1.28); };
  measure();
  while (size > MIN_SIZE && fixedH() + lines.length * lineH > avail) { size = Math.max(MIN_SIZE, Math.floor(size * 0.92)); measure(); }
  let truncated = false;
  if (fixedH() + lines.length * lineH > avail) {
    if (noteLines.length > 2) { noteLines = noteLines.slice(0, 2); noteLines[1] = ellipsize(ctx, noteFont, noteLines[1], maxW); truncated = true; }
    const room = Math.max(1, Math.floor((avail - fixedH()) / lineH));
    if (lines.length > room) { lines = lines.slice(0, room); lines[room - 1] = ellipsize(ctx, `400 ${size}px ${FONT_DISPLAY}`, lines[room - 1], maxW); truncated = true; }
  }

  // 묶음 폭 = 가장 긴 줄
  let blockW = 0;
  const widthOf = (font, arr) => { ctx.font = font; for (const l of arr) blockW = Math.max(blockW, ctx.measureText(l).width); };
  widthOf(`400 ${size}px ${FONT_DISPLAY}`, lines); widthOf(tagFont, tagLines); widthOf(noteFont, noteLines);
  ctx.font = badgeFont;
  const badgeW = badge ? ctx.measureText(badge.label).width + 44 : 0;
  blockW = Math.min(maxW, Math.max(blockW, badgeW));
  const blockH = fixedH() + lines.length * lineH;

  // 위치: (x, y)는 묶음의 기준점(왼쪽 정렬=왼쪽 위, 가운데 정렬=위쪽 가운데). 카드 밖으로 나가지 않게 당긴다.
  const center = s.align === 'center';
  const left = clamp(s.x * W - (center ? blockW / 2 : 0), M, W - M - blockW);
  const top = clamp(s.y * H, topLimit, bottomLimit - blockH);
  const ax = center ? left + blockW / 2 : left;
  ctx.textAlign = center ? 'center' : 'left';
  ctx.textBaseline = 'top';
  let y = top;

  if (badge) {
    const bx = center ? ax - badgeW / 2 : left;
    if (!A.hideBadge) {
      ctx.save();
      if (A.stamp != null) {
        // 도장: 크게 떠 있다가 내려찍히며 제자리에, 마지막에 테두리 충격파
        const t = Math.min(1, Math.max(0, A.stamp)), k = 1 + 0.9 * (1 - t) ** 2;
        ctx.translate(bx + badgeW / 2, y + badgeH / 2); ctx.rotate(-0.06 * (1 - t)); ctx.scale(k, k); ctx.translate(-(bx + badgeW / 2), -(y + badgeH / 2));
        ctx.globalAlpha = Math.min(1, t * 1.6);
      }
      ctx.fillStyle = badge.bg; roundRect(ctx, bx, y, badgeW, badgeH, 12); ctx.fill();
      ctx.font = badgeFont; ctx.fillStyle = badge.fg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(badge.label, bx + 22, y + badgeH / 2 + 2);
      ctx.restore();
      if (A.stamp != null && A.stamp > 0.7) {
        const p = (A.stamp - 0.7) / 0.3, g = 6 + 22 * p;
        ctx.save(); ctx.globalAlpha = 0.85 * (1 - p); ctx.strokeStyle = badge.bg; ctx.lineWidth = 4;
        roundRect(ctx, bx - g, y - g, badgeW + 2 * g, badgeH + 2 * g, 12 + g); ctx.stroke(); ctx.restore();
      }
    }
    ctx.textAlign = center ? 'center' : 'left'; ctx.textBaseline = 'top';
    y += badgeH + 22;
  }
  const shadow = on => { ctx.shadowColor = on ? 'rgba(0,0,0,.85)' : 'transparent'; ctx.shadowBlur = on ? 14 : 0; ctx.shadowOffsetY = on ? 2 : 0; };
  shadow(true);
  if (tagLines.length) {
    ctx.font = tagFont; ctx.fillStyle = accent;
    for (const l of tagLines) { ctx.fillText(l, ax, y); y += 36; }
    y += 14;
  }
  ctx.font = `400 ${size}px ${FONT_DISPLAY}`; ctx.fillStyle = s.color;
  ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(4, size * 0.09); ctx.strokeStyle = 'rgba(8,11,17,.82)';
  let budget = A.reveal == null ? Infinity : Math.max(0, A.reveal);   // 타자 효과: 줄 나눔은 그대로, 앞에서부터 글자 수만큼만 그린다
  for (const full of lines) {
    let l = full;
    if (budget !== Infinity) { const gs = graphemes(full); l = gs.slice(0, budget).join(''); budget = Math.max(0, budget - gs.length); }
    if (l) { shadow(false); ctx.strokeText(l, ax, y + size * 0.08); shadow(true); ctx.fillText(l, ax, y + size * 0.08); }
    y += lineH;
  }
  if (noteLines.length) {
    y += 22; ctx.font = noteFont; ctx.fillStyle = '#f1ede4';
    for (const l of noteLines) { ctx.fillText(l, ax, y); y += noteSize * 1.45; }
  }
  shadow(false);

  // 5) 바닥 표기
  if (G.frame === 'athena') drawAthenaFooter(ctx, W, H, G);
  else {
    const footerH = G.footerH;
    ctx.fillStyle = 'rgba(8,11,17,.78)'; ctx.fillRect(0, H - footerH, W, footerH);
    ctx.fillStyle = accent; ctx.fillRect(M, H - footerH + 30, 6, 26);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.font = `400 28px ${FONT_DISPLAY}`; ctx.fillStyle = '#f1ede4';
    ctx.fillText('창과 방패', M + 20, H - footerH / 2 + 2);
    ctx.textAlign = 'right'; ctx.font = `400 22px ${FONT_MONO}`; ctx.fillStyle = '#9aa3b2';
    ctx.fillText('SPEAR & SHIELD · BATTLE RECORD', W - M, H - footerH / 2 + 2);
  }
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';

  return {
    width: W, height: H, imageRect, frame: G.frame, limits: { left: M, right: W - M, top: topLimit, bottom: bottomLimit },
    block: { left, top, width: blockW, height: blockH },
    fontSize: size, shrunk: size < Math.round(s.size), truncated,
    lines, tagLines, noteLines
  };
}

function ellipsize(ctx, font, line, maxW) {
  ctx.font = font;
  const gs = graphemes(line);
  while (gs.length && ctx.measureText(gs.join('') + '…').width > maxW) gs.pop();
  return gs.join('').trimEnd() + '…';
}
