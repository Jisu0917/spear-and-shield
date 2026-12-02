// GIF 인코더 단위 검사 — 인코더와 따로 쓴 작은 디코더로 풀어서 픽셀을 비교한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeGif, gifInfo } from '../js/gif.js';
import { scanMetadata } from '../js/validate.js';

// ── 검사용 디코더: 규격대로 LZW를 풀고, 투명 픽셀을 빼고 겹쳐 그린다 ──
function decodeGif(b) {
  const W = b[6] | (b[7] << 8), H = b[8] | (b[9] << 8);
  const pal = []; let o = 13; const n = 1 << ((b[10] & 7) + 1);
  for (let i = 0; i < n; i++) pal.push([b[o + i * 3], b[o + i * 3 + 1], b[o + i * 3 + 2]]); o += n * 3;
  const canvas = new Uint8Array(W * H * 3), frames = []; let trans = -1;
  while (o < b.length) {
    const t = b[o++];
    if (t === 0x3B) break;
    if (t === 0x21) {
      const label = b[o++];
      if (label === 0xF9) trans = (b[o + 1] & 1) ? b[o + 4] : -1;
      while (b[o] !== 0) o += b[o] + 1; o++;
      continue;
    }
    const x0 = b[o] | (b[o + 1] << 8), y0 = b[o + 2] | (b[o + 3] << 8), w = b[o + 4] | (b[o + 5] << 8), h = b[o + 6] | (b[o + 7] << 8); o += 9;
    const min = b[o++]; const data = [];
    while (b[o] !== 0) { const len = b[o++]; for (let i = 0; i < len; i++) data.push(b[o + i]); o += len; } o++;
    // LZW 풀기
    const clear = 1 << min, eoi = clear + 1; let size = min + 1, dict = [], out = [], prev = null, bit = 0;
    const reset = () => { dict = []; for (let i = 0; i < clear; i++) dict[i] = [i]; dict[clear] = []; dict[eoi] = []; size = min + 1; prev = null; };
    reset();
    for (;;) {
      let code = 0; for (let i = 0; i < size; i++, bit++) code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i;
      if (code === clear) { reset(); continue; }
      if (code === eoi) break;
      let entry;
      if (code < dict.length) entry = dict[code]; else if (code === dict.length && prev) entry = prev.concat(prev[0]); else throw new Error('잘못된 LZW 코드 ' + code);
      out.push(...entry);
      if (prev) { dict.push(prev.concat(entry[0])); if (dict.length === (1 << size) && size < 12) size++; }
      prev = entry;
    }
    assert.equal(out.length, w * h, 'LZW로 푼 픽셀 수');
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = out[y * w + x]; if (v === trans) continue; const p = ((y + y0) * W + x + x0) * 3; canvas.set(pal[v], p); }
    frames.push(canvas.slice());
  }
  return { W, H, frames };
}
const rgbaFromColors = (w, h, colorAt) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { const c = colorAt(i); d.set([c[0], c[1], c[2], 255], i * 4); } return d; };

test('색이 200개뿐인 프레임은 손실 없이 복원된다 (LZW 사전 4096 초과 · 바뀐 영역 · 같은 프레임 합치기)', () => {
  const W = 160, H = 120;
  const colors = Array.from({ length: 200 }, (_, i) => [(i * 37) % 256, (i * 91) % 256, (i * 53) % 256]);
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const base = Array.from({ length: W * H }, () => Math.floor(rnd() * 200));     // 잡음 → LZW 코드가 4096을 여러 번 넘는다
  const second = base.slice(); for (let y = 30; y < 50; y++) for (let x = 40; x < 90; x++) second[y * W + x] = (second[y * W + x] + 17) % 200;
  const f1 = rgbaFromColors(W, H, i => colors[base[i]]), f2 = rgbaFromColors(W, H, i => colors[second[i]]);
  const r = encodeGif([{ data: f1, delay: 10 }, { data: f2, delay: 10 }, { data: f2, delay: 30 }], W, H);
  assert.equal(r.frames, 2, '같은 세 번째 프레임은 앞 프레임에 합쳐진다');
  assert.equal(r.duration, 50);
  const d = decodeGif(r.bytes);
  assert.equal(d.frames.length, 2);
  const expect = (idx, i) => colors[idx[i]];
  for (const [fi, idx] of [[0, base], [1, second]]) for (let i = 0; i < W * H; i++) assert.deepEqual(Array.from(d.frames[fi].subarray(i * 3, i * 3 + 3)), expect(idx, i), `프레임 ${fi + 1} 픽셀 ${i}`);
});

test('구조: 무한 반복 · 표시 시간 · 메타데이터 0건', () => {
  const W = 40, H = 30, a = rgbaFromColors(W, H, () => [10, 20, 30]), b = rgbaFromColors(W, H, i => i < 200 ? [200, 50, 50] : [10, 20, 30]);
  const { bytes } = encodeGif([{ data: a, delay: 8 }, { data: b, delay: 120 }], W, H);
  const info = gifInfo(bytes);
  assert.deepEqual({ w: info.width, h: info.height, frames: info.frames, loop: info.loop, delays: info.delays }, { w: 40, h: 30, frames: 2, loop: 0, delays: [8, 120] });
  assert.deepEqual(info.appIds, ['NETSCAPE2.0']);
  assert.equal(scanMetadata(bytes).count, 0);
});

test('메타데이터 검사: GIF의 주석·XMP 확장 블록을 찾아낸다', () => {
  const { bytes } = encodeGif([{ data: rgbaFromColors(4, 4, () => [1, 2, 3]), delay: 10 }], 4, 4);
  const comment = [0x21, 0xFE, 5, ...Buffer.from('hello'), 0];
  const xmp = [0x21, 0xFF, 11, ...Buffer.from('XMP DataXMP'), 3, 1, 2, 3, 0];
  const tampered = Uint8Array.from([...bytes.subarray(0, bytes.length - 1), ...comment, ...xmp, 0x3B]);
  const m = scanMetadata(tampered);
  assert.equal(m.comment, true); assert.equal(m.xmp, true); assert.equal(m.count, 2);
});

test('한 장씩 압축(GifStream): 프레임 130장을 받아도 손실 없이, 같은 장면은 합쳐서', async () => {
  const { GifStream } = await import('../js/gif.js');
  const W = 48, H = 27, colors = Array.from({ length: 13 }, (_, i) => [i * 19, 255 - i * 17, (i * 53) % 256]);
  const frame = k => rgbaFromColors(W, H, i => colors[(Math.floor(i / W) + k) % 13]);
  const frames = Array.from({ length: 130 }, (_, k) => frame(Math.floor(k / 2)));        // 두 장씩 같은 장면 → 65장으로 합쳐짐
  const st = new GifStream(W, H, [frames[0].data ? frames[0].data : frames[0], frames[64], frames[129]]);
  frames.forEach(f => st.add(f, 8));
  const r = st.finish();
  assert.equal(r.frames, 65); assert.equal(r.duration, 130 * 8);
  const d = decodeGif(r.bytes);
  assert.equal(d.frames.length, 65);
  const last = frame(64);
  for (let i = 0; i < W * H; i++) assert.deepEqual(Array.from(d.frames[64].subarray(i * 3, i * 3 + 3)), Array.from(last.subarray(i * 4, i * 4 + 3)));
});
