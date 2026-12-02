// 부엉이 비행 — 0xathena 자기소개 페이지(owl-flyover.js)의 연출을 스튜디오에 맞게 옮긴 것.
// 머리말의 아테나 인장에서 날아올라 화면 앞을 스쳐 지나간다. 클릭을 막지 않고(pointer-events:none),
// 움직임을 끄면 그리지 않는다. 한 번 열 때(탭 세션당) 한 번만 자동으로 날고, 「비행 다시 보기」로 다시 볼 수 있다.
const canvas = document.querySelector('.owl-flyover');
const ctx = canvas && canvas.getContext('2d');
const replay = document.getElementById('owlReplay');
const origin = document.querySelector('.seal-stage');
const root = document.documentElement;
const SEEN = 'ss_studio_owl_seen';
const owl = new Image();
let frame = 0, loaded = false;

const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const enabled = () => root.dataset.motion === 'on' && !document.hidden;

function stop() {
  cancelAnimationFrame(frame); frame = 0;
  if (canvas) { canvas.hidden = true; canvas.width = canvas.height = 1; }
}

function fly() {
  if (!ctx || !enabled() || !loaded) return;
  stop();
  try { sessionStorage.setItem(SEEN, '1'); } catch (e) {}
  const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(w * pr); canvas.height = Math.round(h * pr); canvas.hidden = false;
  const r = origin.getBoundingClientRect();
  const ox = r.left + r.width / 2, oy = Math.max(0, r.top + r.height / 2);
  const start = performance.now();
  function draw(now) {
    const t = (now - start) / 1000;
    if (t >= 5.6 || !enabled()) { stop(); return; }
    const approach = smooth(t / 3.2), exit = Math.max(0, (t - 4.15) / 1.45);
    // 원근: 카메라와의 거리가 줄수록 커지며 마지막에 화면 위로 빠르게 빠져나간다
    const near = Math.min(w * 1.18, h * 1.7);
    const width = near / (5.8 - 4.8 * approach - 0.88 * exit * exit);
    const height = width * owl.naturalHeight / owl.naturalWidth;
    const cx = ox + (w * 0.5 - ox) * approach + w * 0.12 * exit * exit;
    const cy = oy + (h * 0.43 - oy) * approach - h * 2.85 * exit * exit * exit;
    ctx.setTransform(pr, 0, 0, pr, 0, 0); ctx.clearRect(0, 0, w, h);
    ctx.translate(cx, cy);
    ctx.rotate(0.048 * Math.sin(t * 1.8) * (1 - approach) - 0.14 * exit);
    ctx.globalAlpha = smooth(t / 0.35) * (1 - smooth((exit - 0.8) / 0.2)) * 0.92;
    // 날개를 세로 띠 96개로 잘라, 바깥쪽일수록 늦게 접히며 퍼덕이게 한다
    const strips = 96, stride = owl.naturalWidth / strips;
    const point = u => {
      const span = Math.max(0, (Math.abs(u) - 0.23) / 0.77), stroke = Math.sin(t * 4.4 - span * 0.9);
      const depth = 1 / (1 - 0.10 * span * stroke);
      return { x: u * width * 0.5 * (1 - 0.17 * span * stroke * stroke) * depth, y: height * span ** 1.5 * stroke * 0.26, scale: depth };
    };
    let a = point(-1);
    for (let i = 0; i < strips; i++) {
      const b = point((i + 1) * 2 / strips - 1), sh = height * (a.scale + b.scale) / 2;
      ctx.drawImage(owl, i * stride, 0, stride, owl.naturalHeight, a.x, (a.y + b.y) / 2 - sh * 0.37, b.x - a.x + 0.45, sh);
      a = b;
    }
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
}

function sync() {
  if (replay) replay.hidden = !enabled() || !loaded;
  if (!enabled()) { stop(); return; }
  if (!owl.src) owl.src = 'assets/owl-approach.webp';
  let seen = false; try { seen = sessionStorage.getItem(SEEN) === '1'; } catch (e) {}
  if (loaded && !seen && !frame) setTimeout(fly, 400);
}

if (canvas && ctx && origin) {
  owl.onload = () => { loaded = true; sync(); };
  if (replay) replay.addEventListener('click', fly);
  document.addEventListener('visibilitychange', sync);
  addEventListener('pagehide', stop);
  addEventListener('resize', () => { if (frame) stop(); });
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-motion'] });
  sync();
}
