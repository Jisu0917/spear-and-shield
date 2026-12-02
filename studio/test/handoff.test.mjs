// 게임 → 스튜디오 그림 전달(교차 출처 메시지) 단위 검사 — 브라우저 없이
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, allowedOrigins, validateHandoff, looksLikeHandoff, GAME_ORIGIN, HL_LIMITS } from '../js/handoff.js';
import { LIMITS } from '../js/validate.js';

const NONCE = 'AbCdEfGhIjKlMnOpQrStUvWx';
const good = () => ({ type: 'ss-card-handoff', v: 1, nonce: NONCE, image: { mime: 'image/jpeg', bytes: new ArrayBuffer(16) } });

test('주소 읽기: 기록과 일회용 값', () => {
  assert.deepEqual(parseHash('#record=eyJ2IjoxfQ&h=' + NONCE), { record: 'eyJ2IjoxfQ', nonce: NONCE, badNonce: false });
  assert.deepEqual(parseHash('#record=eyJ2IjoxfQ'), { record: 'eyJ2IjoxfQ', nonce: null, badNonce: false });
  assert.equal(parseHash('#record=x&h=short').badNonce, true);
  assert.equal(parseHash('#record=x&h=' + 'a'.repeat(65)).badNonce, true);
  assert.equal(parseHash('#record=x&h=%3Cscript%3E' + 'a'.repeat(20)).badNonce, true);
  assert.equal(parseHash('#h-help'), null);
  assert.equal(parseHash(''), null);
});

test('허용 출처: 배포된 스튜디오는 배포된 게임만, 내 컴퓨터의 스튜디오만 내 컴퓨터 게임도', () => {
  assert.deepEqual(allowedOrigins('jisu0917.github.io'), [GAME_ORIGIN]);
  assert.ok(allowedOrigins('localhost').includes('http://localhost:8080'));
  assert.ok(!allowedOrigins('evil.example').includes('http://localhost:8080'));
  assert.ok(!allowedOrigins('localhost.evil.example').includes('http://localhost:8080'));
});

test('형식 검사: 정상 메시지는 통과', () => {
  const r = validateHandoff(good(), NONCE);
  assert.equal(r.ok, true); assert.equal(r.image.mime, 'image/jpeg');
});

test('형식 검사: 일회용 값 · 종류 · 항목 · 그림 형식 · 크기 위반은 모두 거부', () => {
  const cases = [
    [{ ...good(), nonce: 'B'.repeat(24) }, 'R-12'],
    [{ ...good(), type: 'ss-card-ready' }, 'R-12'],
    [{ ...good(), v: 2 }, 'R-12'],
    [{ ...good(), extra: 1 }, 'R-12'],
    [(() => { const g = good(); delete g.image; return g; })(), 'R-12'],
    [{ ...good(), image: { mime: 'image/svg+xml', bytes: new ArrayBuffer(4) } }, 'R-12'],
    [{ ...good(), image: { mime: 'image/png', bytes: 'iVBORw0KGgo=' } }, 'R-12'],
    [{ ...good(), image: { mime: 'image/png', bytes: new ArrayBuffer(4), url: 'javascript:alert(1)' } }, 'R-12'],
    [{ ...good(), image: { mime: 'image/png', bytes: new ArrayBuffer(0) } }, 'R-02'],
    [{ ...good(), image: { mime: 'image/png', bytes: new ArrayBuffer(LIMITS.FILE_BYTES + 1) } }, 'R-02'],
    [[good()], 'R-12'], [null, 'R-12'], ['ss-card-handoff', 'R-12'],
    [Object.assign(Object.create({ polluted: true }), good()), 'R-12']
  ];
  for (const [msg, rule] of cases) assert.equal(validateHandoff(msg, NONCE).rule, rule, JSON.stringify(msg && msg.image ? { ...msg, image: { ...msg.image, bytes: '…' } } : msg));
});

test('우리 형식을 흉내 낸 메시지만 기록 대상으로 본다', () => {
  assert.equal(looksLikeHandoff(good()), true);
  assert.equal(looksLikeHandoff({ type: 'webpackHotUpdate' }), false);
  assert.equal(looksLikeHandoff('hello'), false);
});

test('판 2: 하이라이트 장면 묶음 — 정상 통과와 상한 위반 거부', () => {
  const v2 = (h = {}) => ({ ...good(), v: 2, highlight: { mime: 'image/jpeg', delay: 10, frames: [new ArrayBuffer(10), new ArrayBuffer(10)], ...h } });
  const r = validateHandoff(v2(), NONCE);
  assert.equal(r.ok, true); assert.equal(r.highlight.frames.length, 2); assert.equal(r.highlight.delay, 10);
  assert.equal(validateHandoff(good(), NONCE).highlight, null);                                  // 판 1은 하이라이트 없음
  for (const m of [{ ...good(), v: 2 }, { ...good(), highlight: v2().highlight }])                 // 뼈대가 틀림(판 2인데 highlight 없음 · 판 1인데 있음) → 전부 거부
    assert.equal(validateHandoff(m, NONCE).rule, 'R-12');
  const bad = [
    v2({ mime: 'image/png' }), v2({ delay: 1 }), v2({ delay: 9.5 }), v2({ delay: 500 }),
    v2({ frames: [new ArrayBuffer(10)] }), v2({ frames: Array.from({ length: HL_LIMITS.MAX + 1 }, () => new ArrayBuffer(10)) }),
    v2({ frames: [new ArrayBuffer(10), 'not-bytes'] }), v2({ frames: [new ArrayBuffer(10), new ArrayBuffer(HL_LIMITS.FRAME_BYTES + 1)] }),
    v2({ frames: Array.from({ length: Math.ceil(HL_LIMITS.TOTAL_BYTES / HL_LIMITS.FRAME_BYTES) + 1 }, () => new ArrayBuffer(HL_LIMITS.FRAME_BYTES)) }),   // 합계 상한 초과
    { ...v2(), highlight: { ...v2().highlight, url: 'x' } }
  ];
  for (const m of bad) {                                                                           // 하이라이트 내용만 틀림 → 하이라이트만 버리고 정지 그림은 쓴다
    const r = validateHandoff(m, NONCE);
    assert.equal(r.ok, true); assert.equal(r.highlight, null); assert.equal(r.hlError.rule, 'R-12'); assert.ok(r.image.bytes);
  }
});
