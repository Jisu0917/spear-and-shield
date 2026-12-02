// 창과 방패 스튜디오 — 공방 리플레이(움직이는 카드) 장면 구성
//
// 장면은 "어떤 상태를, 어떤 장면 값으로, 몇 /100초 보여 줄지"의 목록이다. 실제 그림은 renderCard가 그린다.
// 가림 사각형은 상태(S.redactions)에 들어 있어 모든 프레임에 똑같이 그려진다 — 한 프레임이라도 가림이
// 빠지면 GIF를 멈춰 그 장면만 볼 수 있기 때문이다.
import { renderCard, graphemes } from './render.js';
import { RATIOS } from './validate.js';

export const SCENES = { intro: '등장', duel: '공방 전환', highlight: '게임 하이라이트' };
const STAMP = [0.25, 0.5, 0.72, 0.86, 1];           // 도장 진행 단계(5프레임)

/**
 * @param {{count: number, delay: number}} [hl]  게임 하이라이트 장면 수와 장면 간격(1/100초) — scene이 'highlight'일 때
 * @returns {{state: object, anim: object, delay: number}[]}  anim.bg가 있으면 그 번호의 하이라이트 장면을 배경으로 쓴다
 */
export function planFrames(S, scene, hl) {
  const plan = [], add = (state, anim, delay) => plan.push({ state, anim, delay });
  if (scene === 'highlight' && hl && hl.count >= 2) {
    // 게임 하이라이트: 움직이는 게임 장면 위에 카드 문구, 마지막 장면들에서 판정 도장, 마지막 장면에서 멈춤
    //   hl.start부터 hl.count장(길이 고르기로 뒤쪽 일부만 쓸 때)
    const n = hl.count, s0 = hl.start || 0, hasBadge = S.verdict && S.verdict !== 'NONE', stampFrom = Math.max(0, n - STAMP.length);
    for (let i = 0; i < n; i++) {
      const anim = { bg: s0 + i };
      if (hasBadge) { if (i < stampFrom) anim.hideBadge = true; else anim.stamp = STAMP[i - stampFrom]; }
      add(S, anim, hl.delay);
    }
    add(S, { bg: s0 + n - 1 }, 160);
    return plan;
  }
  const n = graphemes(S.text || '').length;
  const hasBadge = S.verdict && S.verdict !== 'NONE';
  const scan = (state, label) => { for (let i = 0; i <= 11; i++) add(state, { scan: -0.05 + i * 0.1, scanLabel: label }, 5); };
  if (scene === 'duel') {
    // 공방 전환: BREACH 도장 → 하드닝 스캔 → BLOCKED 도장
    const red = { ...S, verdict: 'BREACH', side: 'red' }, blue = { ...S, verdict: 'BLOCKED', side: 'blue' };
    add(red, { hideBadge: true }, 40);
    for (const t of STAMP) add(red, { stamp: t }, 5);
    add(red, {}, 70);
    scan(red, 'HARDENING · 하드닝 적용');
    add(blue, { hideBadge: true }, 25);
    for (const t of STAMP) add(blue, { stamp: t }, 5);
    add(blue, {}, 170);
    return plan;
  }
  // 등장: 타자 효과 → 현재 판정 도장 → 스캔선 → 멈춤
  const steps = Math.min(n, 22);
  add(S, { reveal: 0, hideBadge: true }, steps ? 30 : 40);
  for (let i = 1; i <= steps; i++) add(S, { reveal: Math.ceil((n * i) / steps), hideBadge: true }, 6);
  if (hasBadge) for (const t of STAMP) add(S, { stamp: t }, 5);
  scan(S, '');
  add(S, {}, 150);
  return plan;
}

/**
 * 장면 목록을 한 장씩 그리는 도구. 카드는 원래 크기(예: 1080×1350)로 그린 뒤 width에 맞게 줄인다.
 * 프레임을 모아 두지 않는다 — 부를 때마다 그 한 장의 RGBA만 새로 만들어 돌려준다(긴 하이라이트도 메모리가 작다).
 */
export function frameRenderer(plan, { image, view, width, frames: bgFrames }) {
  const [W, H] = RATIOS[plan[0].state.ratio] || RATIOS['1:1'];
  const outW = width, outH = Math.round((H * width) / W);
  const big = new OffscreenCanvas(W, H), small = new OffscreenCanvas(outW, outH), g = small.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  return {
    width: outW, height: outH, count: plan.length,
    render(i) {
      const f = plan[i];
      renderCard(big, f.state, { image: f.anim.bg != null && bgFrames ? bgFrames[f.anim.bg] : image, view, anim: f.anim });
      g.clearRect(0, 0, outW, outH); g.drawImage(big, 0, 0, outW, outH);
      return { data: g.getImageData(0, 0, outW, outH).data, delay: f.delay };
    }
  };
}

/** 전부 한꺼번에 그린다(짧은 GIF · 검사용). */
export function renderFrames(plan, opts) {
  const r = frameRenderer(plan, opts), frames = [];
  for (let i = 0; i < r.count; i++) frames.push(r.render(i));
  return { frames, width: r.width, height: r.height };
}
