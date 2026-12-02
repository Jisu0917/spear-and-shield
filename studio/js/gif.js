// 창과 방패 스튜디오 — GIF89a 인코더 (외부 라이브러리 없음)
//
// 1) 팔레트: 첫·가운데·마지막 프레임에서 고르게 뽑은 픽셀의 색 분포로 255색 + 투명 1색
//    (서로 다른 색이 255개 이하면 그 색을 그대로 써서 손실이 없고, 많으면 중앙값 분할(median cut))
// 2) 프레임: 앞 프레임과 달라진 사각형만 담고, 그 안에서 안 바뀐 픽셀은 투명으로 둔다(용량 절약)
//            아무것도 안 바뀐 프레임은 따로 넣지 않고 앞 프레임의 표시 시간을 늘린다
// 3) 압축: GIF 규격의 가변 길이 LZW (코드 4096개가 차면 clear 코드로 사전을 비운다)
// 넣는 확장 블록은 무한 반복(NETSCAPE2.0)과 프레임 표시 시간(GCE)뿐이다 — 주석·XMP 같은 메타데이터는 없다.
// DOM을 쓰지 않으므로 Web Worker와 Node에서 그대로 돌아간다.

const TRANS = 255;

// colors: [r,g,b,count][] (서로 다른 색) → k개 이하 색. 같은 색이 두 상자로 갈라지지 않도록 고유 색 단위로 나눈다.
function medianCut(colors, k) {
  if (colors.length <= k) return colors.map(c => [c[0], c[1], c[2]]);
  const boxes = [colors.slice()];
  const stat = box => {
    const mn = [255, 255, 255], mx = [0, 0, 0]; let n = 0;
    for (const c of box) { for (let ch = 0; ch < 3; ch++) { if (c[ch] < mn[ch]) mn[ch] = c[ch]; if (c[ch] > mx[ch]) mx[ch] = c[ch]; } n += c[3]; }
    const r = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], ch = r.indexOf(Math.max(...r));
    return { ch, score: box.length < 2 ? 0 : r[ch] * n, n };
  };
  while (boxes.length < k) {
    let best = 0, bi = -1, bch = 0, bn = 0;
    for (let i = 0; i < boxes.length; i++) { const st = stat(boxes[i]); if (st.score > best) { best = st.score; bi = i; bch = st.ch; bn = st.n; } }
    if (bi < 0) break;
    const box = boxes[bi].sort((a, b) => a[bch] - b[bch]);
    let acc = 0, cut = 1;                                        // 픽셀 수 기준 중앙에서 자르되, 양쪽에 적어도 한 색씩
    for (let i = 0; i < box.length - 1; i++) { acc += box[i][3]; cut = i + 1; if (acc >= bn / 2) break; }
    boxes.splice(bi, 1, box.slice(0, cut), box.slice(cut));
  }
  return boxes.map(box => {
    let r = 0, g = 0, b = 0, n = 0;
    for (const c of box) { r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; n += c[3]; }
    return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
  });
}

class ByteWriter {
  constructor(size = 1 << 16) { this.buf = new Uint8Array(size); this.len = 0; }
  ensure(n) { if (this.len + n <= this.buf.length) return; let s = this.buf.length * 2; while (s < this.len + n) s *= 2; const b = new Uint8Array(s); b.set(this.buf.subarray(0, this.len)); this.buf = b; }
  byte(v) { this.ensure(1); this.buf[this.len++] = v; }
  bytes(arr) { this.ensure(arr.length); this.buf.set(arr, this.len); this.len += arr.length; }
  u16(v) { this.byte(v & 255); this.byte((v >> 8) & 255); }
  ascii(s) { for (const c of s) this.byte(c.charCodeAt(0)); }
  result() { return this.buf.slice(0, this.len); }
}

function writeLzw(w, indices) {
  const MIN = 8, CLEAR = 256, EOI = 257;
  let next = EOI + 1, size = MIN + 1, table = new Map(), cur = 0, shift = 0;
  const data = new ByteWriter(indices.length >> 1);
  const emit = code => { cur |= code << shift; shift += size; while (shift >= 8) { data.byte(cur & 255); cur >>>= 8; shift -= 8; } };
  emit(CLEAR);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i], key = (prefix << 8) | k, code = table.get(key);
    if (code !== undefined) { prefix = code; continue; }
    emit(prefix);
    if (next === 4096) { emit(CLEAR); next = EOI + 1; size = MIN + 1; table = new Map(); }
    else { if (next >= (1 << size)) size++; table.set(key, next++); }
    prefix = k;
  }
  emit(prefix); emit(EOI);
  if (shift > 0) data.byte(cur & 255);
  const bytes = data.result();
  w.byte(MIN);
  for (let i = 0; i < bytes.length; i += 255) { const n = Math.min(255, bytes.length - i); w.byte(n); w.bytes(bytes.subarray(i, i + n)); }
  w.byte(0);
}

/**
 * @param {{data: Uint8ClampedArray|Uint8Array, delay: number}[]} frames  RGBA, 모두 width×height. delay는 1/100초.
 * @returns {{bytes: Uint8Array, frames: number, duration: number}}  duration은 1/100초
 */
export function encodeGif(frames, width, height) {
  if (!frames.length) throw new Error('프레임이 없습니다');
  const px = width * height;
  // 1) 팔레트
  const pick = [frames[0], frames[frames.length >> 1], frames[frames.length - 1]];
  const step = Math.max(1, Math.floor((px * pick.length) / 120000));
  const hist = new Map();
  for (const f of pick) for (let p = 0; p < px; p += step) { const key = (f.data[p * 4] << 16) | (f.data[p * 4 + 1] << 8) | f.data[p * 4 + 2]; hist.set(key, (hist.get(key) || 0) + 1); }
  const pal = medianCut(Array.from(hist, ([key, n]) => [key >> 16, (key >> 8) & 255, key & 255, n]), 255);
  while (pal.length < 255) pal.push([0, 0, 0]);
  // 팔레트에 정확히 있는 색은 그대로, 나머지는 가장 가까운 색(5비트 단위로 결과를 기억해 빠르게)
  const exact = new Map(); pal.forEach((c, i) => { const key = (c[0] << 16) | (c[1] << 8) | c[2]; if (!exact.has(key)) exact.set(key, i); });
  const cache = new Int16Array(32768).fill(-1);
  const nearest = (r, g, b) => {
    const hit = exact.get((r << 16) | (g << 8) | b);
    if (hit !== undefined) return hit;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let v = cache[key];
    if (v >= 0) return v;
    let bd = Infinity;
    for (let i = 0; i < 255; i++) { const p = pal[i], d = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2; if (d < bd) { bd = d; v = i; } }
    cache[key] = v; return v;
  };
  // 2) 프레임 차이
  const plan = [];
  let prev = null;
  for (const f of frames) {
    const q = new Uint8Array(px);
    for (let p = 0; p < px; p++) q[p] = nearest(f.data[p * 4], f.data[p * 4 + 1], f.data[p * 4 + 2]);
    let x0 = 0, y0 = 0, x1 = width - 1, y1 = height - 1;
    if (prev) {
      x0 = width; y0 = height; x1 = -1; y1 = -1;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const p = y * width + x;
        if (q[p] !== prev[p]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 < 0) { plan[plan.length - 1].delay += f.delay; continue; }
    }
    const rw = x1 - x0 + 1, rh = y1 - y0 + 1, sub = new Uint8Array(rw * rh);
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
      const p = (y + y0) * width + x + x0;
      sub[y * rw + x] = prev && q[p] === prev[p] ? TRANS : q[p];
    }
    plan.push({ x0, y0, rw, rh, sub, delay: f.delay, trans: !!prev });
    prev = q;
  }
  // 3) 파일 쓰기
  const w = new ByteWriter();
  w.ascii('GIF89a'); w.u16(width); w.u16(height);
  w.byte(0xF7); w.byte(0); w.byte(0);                       // 전역 팔레트 256색, 배경 0, 비율 0
  for (let i = 0; i < 256; i++) { const c = pal[i] || [0, 0, 0]; w.byte(c[0]); w.byte(c[1]); w.byte(c[2]); }
  w.byte(0x21); w.byte(0xFF); w.byte(11); w.ascii('NETSCAPE2.0'); w.byte(3); w.byte(1); w.u16(0); w.byte(0);   // 무한 반복
  let duration = 0;
  for (const fr of plan) {
    const delay = Math.max(2, Math.round(fr.delay));         // 2/100초 미만은 브라우저가 느리게 바꿔 버린다
    duration += delay;
    w.byte(0x21); w.byte(0xF9); w.byte(4); w.byte((1 << 2) | (fr.trans ? 1 : 0)); w.u16(delay); w.byte(fr.trans ? TRANS : 0); w.byte(0);
    w.byte(0x2C); w.u16(fr.x0); w.u16(fr.y0); w.u16(fr.rw); w.u16(fr.rh); w.byte(0);
    writeLzw(w, fr.sub);
  }
  w.byte(0x3B);
  return { bytes: w.result(), frames: plan.length, duration };
}

/**
 * GIF 구조를 읽어 프레임 수·표시 시간·확장 블록을 알려 준다(픽셀은 풀지 않는다).
 * 메타데이터 검사와 단위 검사에 쓴다. 형식이 틀리면 null.
 */
export function gifInfo(bytes) {
  const b = bytes, ascii = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  if (b.length < 13 || !/^GIF8[79]a$/.test(ascii(0, 6))) return null;
  const info = { width: b[6] | (b[7] << 8), height: b[8] | (b[9] << 8), frames: 0, delays: [], loop: null, comments: 0, plainText: 0, appIds: [] };
  let o = 13;
  if (b[10] & 0x80) o += 3 * (1 << ((b[10] & 7) + 1));
  const skipSub = () => { while (o < b.length) { const n = b[o++]; if (n === 0) return true; o += n; } return false; };
  while (o < b.length) {
    const t = b[o++];
    if (t === 0x3B) return info;
    if (t === 0x21) {
      const label = b[o++];
      if (label === 0xF9) { info.delays.push(b[o + 2] | (b[o + 3] << 8)); }
      else if (label === 0xFE) info.comments++;
      else if (label === 0x01) info.plainText++;
      else if (label === 0xFF) { const id = ascii(o + 1, 11); info.appIds.push(id); if (id === 'NETSCAPE2.0') info.loop = b[o + 14] | (b[o + 15] << 8); }
      if (!skipSub()) return null;
    } else if (t === 0x2C) {
      info.frames++;
      const packed = b[o + 8]; o += 9;
      if (packed & 0x80) o += 3 * (1 << ((packed & 7) + 1));
      o++;                                                    // LZW 최소 코드 크기
      if (!skipSub()) return null;
    } else return null;
  }
  return null;                                                // 끝 표시(0x3B)가 없음
}
