// GIF 인코딩을 화면과 다른 스레드에서 돌려, 만드는 동안 편집기가 멈추지 않게 한다.
import { encodeGif } from './gif.js';

self.onmessage = e => {
  const { frames, width, height } = e.data;
  try {
    const r = encodeGif(frames.map(f => ({ data: new Uint8ClampedArray(f.buffer), delay: f.delay })), width, height);
    self.postMessage({ ok: true, bytes: r.bytes, frames: r.frames, duration: r.duration }, [r.bytes.buffer]);
  } catch (err) {
    self.postMessage({ ok: false, error: String(err && err.message || err) });
  }
};
