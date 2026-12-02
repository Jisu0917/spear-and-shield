// 창과 방패 스튜디오 — 게임에서 결과 화면 그림 받기 (교차 출처 메시지)
//
// 게임(onrender.com)과 스튜디오(github.io)는 출처가 달라 저장소를 같이 못 쓴다. 그래서 게임이 스튜디오 창을
// 열고, 스튜디오가 "준비됐다"고 알린 뒤에만 게임이 그림을 postMessage로 넘긴다.
//
// postMessage를 받을 때 보낸 쪽을 확인하지 않는 것은 실제 웹 취약점의 단골 원인이다. 여기서는 네 겹으로 막는다.
//   ① 출처(origin)가 허용 목록과 정확히 같아야 한다
//   ② 보낸 창(source)이 나를 연 창(window.opener)이어야 한다
//   ③ 주소에 실려 온 일회용 값(nonce)이 메시지의 값과 같아야 한다 — 이번에 열린 창에만 유효
//   ④ 메시지 형식이 허용 목록과 정확히 같아야 하고, 그림은 업로드 파일과 똑같은 검사(매직 바이트·크기)를 다시 거친다
// 이 파일은 순수 함수만 있다 — Node에서 그대로 단위 검사한다.

import { LIMITS } from './validate.js';

export const GAME_ORIGIN = 'https://spear-and-shield-online.onrender.com';
// 게임을 내 컴퓨터에서 돌릴 때(npm start, 8080 포트)는 스튜디오도 내 컴퓨터에서 열었을 때만 허용한다.
const LOCAL_GAME = ['http://localhost:8080', 'http://127.0.0.1:8080'];

export function allowedOrigins(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' ? [GAME_ORIGIN, ...LOCAL_GAME] : [GAME_ORIGIN];
}

const fail = (rule, reason) => ({ ok: false, rule, reason });
const NONCE = /^[A-Za-z0-9_-]{16,64}$/;

/** 주소의 # 뒤를 읽는다:  #record=<기록>&h=<일회용 값>  (h는 그림을 함께 보낼 때만 있다) */
export function parseHash(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  if (!raw.startsWith('record=')) return null;
  const params = new URLSearchParams(raw);
  const h = params.get('h');
  return { record: params.get('record') || '', nonce: h && NONCE.test(h) ? h : null, badNonce: !!h && !NONCE.test(h) };
}

export const HL_LIMITS = Object.freeze({ MIN: 2, MAX: 160, FRAME_BYTES: 400 * 1024, TOTAL_BYTES: 16 * 1024 * 1024, DELAY_MIN: 4, DELAY_MAX: 200 });

/**
 * 게임이 보낸 메시지의 형식을 검사한다(출처·보낸 창 확인은 부르는 쪽에서 먼저 한다).
 * 판 1: { type: 'ss-card-handoff', v: 1, nonce, image: { mime: 'image/png'|'image/jpeg', bytes: ArrayBuffer } }
 * 판 2: 판 1 + highlight: { mime: 'image/jpeg', delay: 1/100초, frames: ArrayBuffer[] }  — 움직이는 하이라이트 장면
 *
 * 메시지 뼈대(항목 구성 · 판 · 일회용 값 · 정지 그림)가 틀리면 전부 버린다. 뼈대가 맞고 하이라이트 내용만 틀리면
 * 하이라이트만 버리고 정지 그림은 쓴다 — { ok: true, highlight: null, hlError: { rule, reason } }.
 */
export function validateHandoff(d, nonce) {
  if (!d || typeof d !== 'object' || Array.isArray(d) || Object.getPrototypeOf(d) !== Object.prototype) return fail('R-12', '메시지가 평범한 객체가 아닙니다.');
  const keys = Object.keys(d).sort().join(',');
  const want = d.v === 2 ? 'highlight,image,nonce,type,v' : 'image,nonce,type,v';
  if (d.type !== 'ss-card-handoff' || (d.v !== 1 && d.v !== 2)) return fail('R-12', '메시지 종류나 판이 다릅니다.');
  if (keys !== want) return fail('R-12', `허용되지 않은 항목 구성입니다 (${keys.slice(0, 60)}).`);
  if (typeof d.nonce !== 'string' || d.nonce !== nonce) return fail('R-12', '일회용 값이 이번에 열린 창과 맞지 않습니다.');
  const im = d.image;
  if (!im || typeof im !== 'object' || Array.isArray(im) || Object.keys(im).sort().join(',') !== 'bytes,mime') return fail('R-12', '그림 항목의 구성이 다릅니다.');
  if (im.mime !== 'image/png' && im.mime !== 'image/jpeg') return fail('R-12', '그림 형식은 PNG·JPEG만 받습니다.');
  if (!(im.bytes instanceof ArrayBuffer)) return fail('R-12', '그림 데이터가 바이트가 아닙니다.');
  if (im.bytes.byteLength === 0 || im.bytes.byteLength > LIMITS.FILE_BYTES) return fail('R-02', `그림 크기(${im.bytes.byteLength}바이트)가 허용 범위를 벗어났습니다.`);
  const out = { ok: true, image: { mime: im.mime, bytes: im.bytes }, highlight: null, hlError: null };
  if (d.v === 2) {
    const r = checkHighlight(d.highlight);
    if (r.ok) out.highlight = r.highlight; else out.hlError = { rule: r.rule, reason: r.reason };
  }
  return out;
}

function checkHighlight(h) {
  const L = HL_LIMITS;
  if (!h || typeof h !== 'object' || Array.isArray(h) || Object.keys(h).sort().join(',') !== 'delay,frames,mime') return fail('R-12', '하이라이트 항목의 구성이 다릅니다.');
  if (h.mime !== 'image/jpeg') return fail('R-12', '하이라이트 장면은 JPEG만 받습니다.');
  if (!Number.isInteger(h.delay) || h.delay < L.DELAY_MIN || h.delay > L.DELAY_MAX) return fail('R-12', '하이라이트 장면 간격이 허용 범위를 벗어났습니다.');
  if (!Array.isArray(h.frames) || h.frames.length < L.MIN || h.frames.length > L.MAX) return fail('R-12', `하이라이트 장면은 ${L.MIN}~${L.MAX}장이어야 합니다.`);
  let total = 0;
  for (const f of h.frames) {
    if (!(f instanceof ArrayBuffer) || f.byteLength === 0 || f.byteLength > L.FRAME_BYTES) return fail('R-12', `하이라이트 장면 한 장의 크기가 허용 범위(최대 ${L.FRAME_BYTES / 1024}KB)를 벗어났습니다.`);
    total += f.byteLength;
  }
  if (total > L.TOTAL_BYTES) return fail('R-12', `하이라이트 장면 전체 크기가 ${L.TOTAL_BYTES / 1048576}MB를 넘습니다.`);
  return { ok: true, highlight: { mime: h.mime, delay: h.delay, frames: h.frames } };
}

/** 이 메시지가 우리 형식을 흉내 낸 것인지(=기록할 가치가 있는지). 확장 프로그램 등이 보내는 무관한 메시지는 조용히 무시한다. */
export const looksLikeHandoff = d => !!d && typeof d === 'object' && d.type === 'ss-card-handoff';
