// GIF 인코딩을 화면과 다른 스레드에서 돌린다. 프레임을 한 장씩 받아 바로 압축하고(GifStream),
// 한 장마다 「받았다」고 답해서 화면 쪽이 다음 장을 보내게 한다 — 프레임이 대기열에 쌓여 메모리를 먹지 않게.
import { GifStream } from './gif.js';

let st = null;
self.onmessage = e => {
  const m = e.data;
  try {
    if (m.cmd === 'start') { st = new GifStream(m.width, m.height, m.samples.map(b => new Uint8ClampedArray(b))); self.postMessage({ ok: true, cmd: 'started' }); }
    else if (m.cmd === 'frame') { st.add(new Uint8ClampedArray(m.buffer), m.delay); self.postMessage({ ok: true, cmd: 'ack' }); }
    else if (m.cmd === 'finish') { const r = st.finish(); st = null; self.postMessage({ ok: true, cmd: 'done', bytes: r.bytes, frames: r.frames, duration: r.duration }, [r.bytes.buffer]); }
  } catch (err) {
    st = null; self.postMessage({ ok: false, error: String(err && err.message || err) });
  }
};
