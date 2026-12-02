// 창과 방패 스튜디오 — 입력 검증 (순수 함수 · DOM 없음 · Node에서 그대로 테스트)
//
// 원칙: 바깥에서 들어오는 것은 전부 "신뢰할 수 없는 데이터"다.
//   · 이미지 파일   → 확장자·MIME이 아니라 파일 앞부분의 실제 바이트(매직 바이트)로 판별
//   · 템플릿 JSON   → 허용 목록(화이트리스트) 스키마를 전부 통과해야만 저장
//   · 게임 기록 링크 → 주소(#record=)도 공격자가 만들 수 있는 입력이므로 같은 방식으로 검증
// 검증에 실패하면 규칙 ID(R-xx)와 사람이 읽을 수 있는 사유를 돌려준다. 저장·화면 반영은 호출한 쪽이 한다.

import { gifInfo } from './gif.js';

export const LIMITS = Object.freeze({
  FILE_BYTES: 15 * 1024 * 1024,   // 이미지 파일 최대 15MB
  PIXELS: 40_000_000,             // 가로×세로 최대 4천만 픽셀 (픽셀 폭탄 방지)
  SIDE: 12_000,                   // 한 변 최대 12,000px
  JSON_BYTES: 512 * 1024,         // 템플릿 JSON 최대 512KB
  TEMPLATES: 50,                  // 템플릿 최대 50개
  RECORD_CHARS: 2000,             // 게임 기록 링크 최대 길이
  REDACTIONS: 40                  // 가림 사각형 최대 40개
});

export const RULES = Object.freeze({
  'R-01': { sev: 'high', title: '형식 불일치 — 매직 바이트가 PNG/JPEG가 아님' },
  'R-02': { sev: 'med',  title: '파일 크기 상한 초과' },
  'R-03': { sev: 'high', title: '해상도 상한 초과 (픽셀 폭탄 의심)' },
  'R-04': { sev: 'med',  title: '손상된 이미지 — 머리말은 맞지만 해석 실패' },
  'R-05': { sev: 'med',  title: 'JSON 구문 오류' },
  'R-06': { sev: 'med',  title: 'JSON 필수 항목·형식 위반' },
  'R-07': { sev: 'high', title: '금지 키 발견 (프로토타입 오염 시도 의심)' },
  'R-08': { sev: 'med',  title: '개수·크기 상한 초과' },
  'R-09': { sev: 'med',  title: '게임 기록 링크 검증 실패' },
  'R-10': { sev: 'high', title: '브라우저 저장소 변조·손상 감지' },
  'R-11': { sev: 'high', title: '교차 출처 메시지 차단 — 허용되지 않은 출처·창' },
  'R-12': { sev: 'med',  title: '게임 그림 전달 메시지 형식 위반' }
});

export const RATIOS = Object.freeze({ '1:1': [1080, 1080], '4:5': [1080, 1350], '9:16': [1080, 1920] });
export const SIDES = ['red', 'blue', 'honey'];
export const VERDICTS = ['BREACH', 'BLOCKED', 'TRAPPED', 'EVADED', 'NONE'];
export const ALIGNS = ['left', 'center'];
export const FILE_SCHEMA = 'ss-studio/templates@1';

const fail = (rule, reason) => ({ ok: false, rule, reason });

// ───────────────────────── 이미지 ─────────────────────────

const startsWith = (b, sig, at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (b, from, n) => String.fromCharCode(...b.subarray(from, from + n));
const be16 = (b, o) => (b[o] << 8) | b[o + 1];
const be32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

// PNG/JPEG가 아닐 때, 실제로 무엇인지 알려 주면 거부 사유가 분명해진다.
function guessKind(b) {
  if (b.length === 0) return '빈 파일';
  if (ascii(b, 0, 4) === 'GIF8') return 'GIF 이미지';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'WebP 이미지';
  if (ascii(b, 0, 2) === 'BM') return 'BMP 이미지';
  if (ascii(b, 0, 4) === '%PDF') return 'PDF 문서';
  if (ascii(b, 0, 2) === 'PK') return 'ZIP 계열 압축 파일';
  if (ascii(b, 0, 2) === 'MZ') return 'Windows 실행 파일';
  if (ascii(b, 4, 4) === 'ftyp') return 'HEIC/AVIF/MP4 계열 파일';
  const head = new TextDecoder('utf-8', { fatal: false }).decode(b.subarray(0, 512)).replace(/^﻿/, '').trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'SVG(스크립트를 담을 수 있는 벡터 문서)';
  if (head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('<script')) return 'HTML 문서';
  if (head.startsWith('<?php') || head.startsWith('<?xml')) return '텍스트 스크립트/문서';
  if (head.startsWith('{') || head.startsWith('[')) return 'JSON/텍스트';
  return '알 수 없는 형식';
}

function pngSize(b) {
  if (b.length < 24 || ascii(b, 12, 4) !== 'IHDR') return null;
  return { width: be32(b, 16), height: be32(b, 20) };
}

function jpegSize(b) {
  let o = 2;
  while (o + 4 <= b.length) {
    if (b[o] !== 0xFF) return null;
    const m = b[o + 1];
    if (m === 0xFF) { o++; continue; }                       // 채움 바이트
    if (m === 0xD8 || (m >= 0xD0 && m <= 0xD7) || m === 0x01) { o += 2; continue; }
    if (m === 0xD9 || m === 0xDA) return null;               // 크기 정보 없이 본문/끝에 도달
    const len = be16(b, o + 2);
    if (len < 2) return null;
    const isSOF = m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC;
    if (isSOF) {
      if (o + 9 > b.length) return null;
      return { height: be16(b, o + 5), width: be16(b, o + 7) };
    }
    o += 2 + len;
  }
  return null;
}

/**
 * 이미지 파일의 실제 바이트를 보고 수락 여부를 정한다. 디코딩(픽셀 펼치기) "전에" 부른다.
 * @param {Uint8Array} bytes 파일 전체
 * @param {{name?:string, type?:string}} claimed 브라우저가 알려 준 파일명·MIME (참고용 — 판단에는 쓰지 않는다)
 */
export function inspectImage(bytes, claimed = {}) {
  if (!(bytes instanceof Uint8Array)) return fail('R-01', '파일 내용을 읽지 못했습니다.');
  if (bytes.length > LIMITS.FILE_BYTES) {
    return fail('R-02', `파일이 ${(bytes.length / 1048576).toFixed(1)}MB입니다. 최대 ${LIMITS.FILE_BYTES / 1048576}MB까지 불러올 수 있습니다.`);
  }
  let format = null;
  if (startsWith(bytes, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) format = 'PNG';
  else if (startsWith(bytes, [0xFF, 0xD8, 0xFF])) format = 'JPEG';
  if (!format) {
    const kind = guessKind(bytes);
    const ext = (claimed.name || '').split('.').pop().toLowerCase();
    const disguised = ['png', 'jpg', 'jpeg'].includes(ext) || /^image\/(png|jpeg)$/.test(claimed.type || '');
    return fail('R-01', disguised
      ? `이름은 .${ext || '이미지'}인데 실제 내용은 ${kind}입니다. 확장자만 바꾼 파일은 불러오지 않습니다.`
      : `PNG·JPEG만 불러올 수 있습니다. 이 파일의 실제 내용은 ${kind}입니다.`);
  }
  const size = format === 'PNG' ? pngSize(bytes) : jpegSize(bytes);
  if (!size || !size.width || !size.height) return fail('R-04', `${format} 머리말은 맞지만 크기 정보를 읽을 수 없습니다. 파일이 손상된 것 같습니다.`);
  const { width, height } = size;
  if (width > LIMITS.SIDE || height > LIMITS.SIDE || width * height > LIMITS.PIXELS) {
    return fail('R-03', `해상도가 ${width}×${height}px입니다. 최대 ${LIMITS.PIXELS / 1e7}천만 픽셀(한 변 ${LIMITS.SIDE}px)까지 불러옵니다. 메모리를 고갈시키는 이미지를 막기 위한 상한입니다.`);
  }
  return { ok: true, format, width, height };
}

/**
 * 파일 안에 남아 있는 메타데이터를 센다 (공개 전 확인용).
 * JPEG: EXIF(APP1)·GPS 정보·XMP·ICC·주석 / PNG: eXIf·tEXt·iTXt·zTXt·tIME 청크
 */
export function scanMetadata(bytes) {
  const found = { exif: false, gps: false, xmp: false, comment: false, textChunks: 0, items: [] };
  if (startsWith(bytes, [0xFF, 0xD8, 0xFF])) {
    let o = 2;
    while (o + 4 <= bytes.length && bytes[o] === 0xFF) {
      const m = bytes[o + 1];
      if (m === 0xDA || m === 0xD9) break;
      if (m === 0xFF) { o++; continue; }
      const len = be16(bytes, o + 2);
      if (len < 2) break;
      const body = bytes.subarray(o + 4, o + 2 + len);
      if (m === 0xE1 && ascii(body, 0, 4) === 'Exif') {
        found.exif = true; found.items.push('EXIF');
        if (exifHasGps(body.subarray(6))) { found.gps = true; found.items.push('GPS 위치'); }
      } else if (m === 0xE1 && ascii(body, 0, 28).startsWith('http://ns.adobe.com/xap')) { found.xmp = true; found.items.push('XMP'); }
      else if (m === 0xFE) { found.comment = true; found.items.push('주석'); }
      o += 2 + len;
    }
  } else if (startsWith(bytes, [0x89, 0x50, 0x4E, 0x47])) {
    let o = 8;
    while (o + 12 <= bytes.length) {
      const len = be32(bytes, o), type = ascii(bytes, o + 4, 4);
      if (type === 'eXIf') { found.exif = true; found.items.push('EXIF'); if (exifHasGps(bytes.subarray(o + 8, o + 8 + len))) { found.gps = true; found.items.push('GPS 위치'); } }
      else if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt' || type === 'tIME') { found.textChunks++; found.items.push(type); }
      if (type === 'IEND') break;
      o += 12 + len;
    }
  } else if (ascii(bytes, 0, 4) === 'GIF8') {
    // 저장한 GIF 확인용: 주석(Comment) · 글자(Plain Text) · 반복 설정 외의 앱 확장(XMP 등)을 메타데이터로 센다
    const g = gifInfo(bytes);
    if (g) {
      if (g.comments) { found.comment = true; found.items.push('주석'); }
      if (g.plainText) { found.textChunks += g.plainText; found.items.push('글자 확장'); }
      for (const id of g.appIds) if (id !== 'NETSCAPE2.0') { if (id.startsWith('XMP')) found.xmp = true; found.items.push(id.startsWith('XMP') ? 'XMP' : '앱 확장'); }
    }
  }
  found.count = found.items.length;
  return found;
}

// TIFF 머리말에서 첫 IFD를 훑어 GPS 정보 포인터(태그 0x8825)가 있는지 본다.
function exifHasGps(t) {
  if (t.length < 14) return false;
  const le = ascii(t, 0, 2) === 'II';
  if (!le && ascii(t, 0, 2) !== 'MM') return false;
  const u16 = o => le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1];
  const u32 = o => (le ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16) | (t[o + 3] << 24)) : ((t[o] << 24) | (t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3])) >>> 0;
  const ifd = u32(4);
  if (ifd + 2 > t.length) return false;
  const n = u16(ifd);
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > t.length) break;
    if (u16(e) === 0x8825) return true;
  }
  return false;
}

// ───────────────────────── 템플릿 JSON ─────────────────────────

const FORBIDDEN_KEYS = ['__proto__', 'constructor', 'prototype'];

// JSON 어디에든 금지 키가 있으면 그 위치를 돌려준다. (JSON.parse는 "__proto__"를 평범한 키로 만들기 때문에
// 여기서 직접 찾아내지 않으면, 나중에 객체를 합치는 코드에서 프로토타입 오염으로 이어질 수 있다.)
function findForbiddenKey(v, path = '$', depth = 0) {
  if (depth > 12) return path + ' (너무 깊은 중첩)';
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) { const r = findForbiddenKey(v[i], `${path}[${i}]`, depth + 1); if (r) return r; }
  } else if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) {
      if (FORBIDDEN_KEYS.includes(k)) return `${path}.${k}`;
      const r = findForbiddenKey(v[k], `${path}.${k}`, depth + 1); if (r) return r;
    }
  }
  return null;
}

const isStr = (v, min, max) => typeof v === 'string' && v.length >= min && v.length <= max;
const isNum = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
// 화면 방향을 뒤집는 제어 문자 등은 이름·문구에 넣을 수 없다 (줄바꿈·탭은 허용).
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/;
const cleanStr = (v, min, max) => isStr(v, min, max) && !CONTROL.test(v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// 템플릿 한 건의 허용 필드. 여기에 없는 키가 하나라도 있으면 거부한다.
const TEMPLATE_FIELDS = {
  id:        v => typeof v === 'string' && UUID.test(v) || '고유 ID(UUID) 형식이 아닙니다',
  name:      v => cleanStr(v, 1, 40) && v.trim().length > 0 || '이름은 1~40자여야 합니다',
  ratio:     v => Object.hasOwn(RATIOS, v) || '화면비는 1:1 · 4:5 · 9:16 중 하나여야 합니다',
  side:      v => SIDES.includes(v) || '진영은 red · blue · honey 중 하나여야 합니다',
  verdict:   v => VERDICTS.includes(v) || '판정은 BREACH · BLOCKED · TRAPPED · EVADED · NONE 중 하나여야 합니다',
  tag:       v => cleanStr(v, 0, 60) || '태그는 60자 이하의 글자여야 합니다',
  text:      v => cleanStr(v, 0, 600) || '문구는 600자 이하의 글자여야 합니다',
  note:      v => cleanStr(v, 0, 240) || '보조 문구는 240자 이하의 글자여야 합니다',
  x:         v => isNum(v, 0, 1) || '가로 위치는 0~1 사이 숫자여야 합니다',
  y:         v => isNum(v, 0, 1) || '세로 위치는 0~1 사이 숫자여야 합니다',
  size:      v => isNum(v, 24, 160) || '글자 크기는 24~160 사이 숫자여야 합니다',
  color:     v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) || '색상은 #RRGGBB 형식이어야 합니다',
  align:     v => ALIGNS.includes(v) || '정렬은 left · center 중 하나여야 합니다',
  dim:       v => isNum(v, 0, 0.9) || '배경 어둡기는 0~0.9 사이 숫자여야 합니다',
  updatedAt: v => isNum(v, 0, 8.64e15) || '수정 시각이 숫자가 아닙니다'
};
export const TEMPLATE_KEYS = Object.keys(TEMPLATE_FIELDS);
// 예전 판에서 쓰던 항목은 가져오기를 막지 않도록 받아 주되(값은 검사), 결과에는 넣지 않는다.
//   frame — 이전에 있던 카드 스타일(classic · athena). 지금은 스타일이 하나뿐이라 무시한다.
const LEGACY_FIELDS = {
  frame: v => ['classic', 'athena'].includes(v) || '카드 스타일 값이 올바르지 않습니다'
};

/** 템플릿 한 건 검증. 통과하면 허용 필드만 담은 새 객체를 돌려준다(원본 객체를 그대로 쓰지 않는다). */
export function validateTemplate(t, where = '템플릿') {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return fail('R-06', `${where}: 객체가 아닙니다.`);
  for (const k of Object.keys(t)) {
    if (!Object.hasOwn(TEMPLATE_FIELDS, k) && !Object.hasOwn(LEGACY_FIELDS, k)) return fail('R-06', `${where}: 허용되지 않은 항목 "${k.slice(0, 30)}"이(가) 있습니다.`);
  }
  const out = {};
  for (const k of TEMPLATE_KEYS) {
    if (!Object.hasOwn(t, k)) return fail('R-06', `${where}: 필수 항목 "${k}"이(가) 없습니다.`);
    const r = TEMPLATE_FIELDS[k](t[k]);
    if (r !== true) return fail('R-06', `${where}: "${k}" — ${r}.`);
    out[k] = t[k];
  }
  for (const [k, check] of Object.entries(LEGACY_FIELDS)) {
    if (!Object.hasOwn(t, k)) continue;
    const r = check(t[k]);
    if (r !== true) return fail('R-06', `${where}: "${k}" — ${r}.`);
  }
  return { ok: true, template: out };
}

/**
 * 템플릿 묶음 파일(JSON 문자열) 전체 검증. 한 건이라도 틀리면 전부 거부한다(부분 반영 없음).
 * 호출한 쪽은 ok일 때에만 저장한다 → 실패 시 기존 템플릿은 건드려지지 않는다.
 */
export function parseTemplateFile(text) {
  if (typeof text !== 'string') return fail('R-05', '파일 내용을 글자로 읽지 못했습니다.');
  if (text.length > LIMITS.JSON_BYTES) return fail('R-08', `JSON이 ${(text.length / 1024).toFixed(0)}KB입니다. 최대 ${LIMITS.JSON_BYTES / 1024}KB까지 가져옵니다.`);
  let data;
  try { data = JSON.parse(text); }
  catch (e) { return fail('R-05', `JSON 구문 오류로 읽을 수 없습니다 (${String(e.message).slice(0, 80)}).`); }
  const bad = findForbiddenKey(data);
  if (bad) return fail('R-07', `금지된 키가 들어 있습니다: ${bad.slice(0, 80)}`);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return fail('R-06', '최상위가 객체가 아닙니다. { "schema": …, "templates": [ … ] } 형태여야 합니다.');
  for (const k of Object.keys(data)) {
    if (!['schema', 'exportedAt', 'templates'].includes(k)) return fail('R-06', `최상위에 허용되지 않은 항목 "${k.slice(0, 30)}"이(가) 있습니다.`);
  }
  if (data.schema !== FILE_SCHEMA) return fail('R-06', `필수 항목 "schema"가 없거나 다릅니다. "${FILE_SCHEMA}"이어야 합니다.`);
  if (!Array.isArray(data.templates)) return fail('R-06', '필수 항목 "templates"(배열)가 없습니다.');
  if (data.templates.length === 0) return fail('R-06', '"templates"가 비어 있습니다.');
  if (data.templates.length > LIMITS.TEMPLATES) return fail('R-08', `템플릿이 ${data.templates.length}개입니다. 한 번에 최대 ${LIMITS.TEMPLATES}개까지 가져옵니다.`);
  const templates = [], seen = new Set();
  for (let i = 0; i < data.templates.length; i++) {
    const r = validateTemplate(data.templates[i], `${i + 1}번째 템플릿`);
    if (!r.ok) return r;
    const id = r.template.id.toLowerCase();
    if (seen.has(id)) return fail('R-06', `${i + 1}번째 템플릿: 같은 ID가 파일 안에 두 번 나옵니다.`);
    seen.add(id);
    templates.push({ ...r.template, id });
  }
  return { ok: true, templates };
}

export function buildTemplateFile(templates, now = Date.now()) {
  return JSON.stringify({ schema: FILE_SCHEMA, exportedAt: new Date(now).toISOString(), templates }, null, 2);
}

// ───────────────────────── 가림 처리 사각형 ─────────────────────────

export function validateRedaction(r) {
  return !!r && typeof r === 'object' && isNum(r.x, 0, 1) && isNum(r.y, 0, 1) && isNum(r.w, 0.005, 1) && isNum(r.h, 0.005, 1)
    && r.x + r.w <= 1.0001 && r.y + r.h <= 1.0001;
}

// ───────────────────────── 게임 기록 링크 (#record=…) ─────────────────────────

const RECORD_FIELDS = {
  v:      v => v === 1,
  at:     v => isNum(v, 1, 8.64e15),
  dur:    v => isNum(v, 0, 86400),
  side:   v => v === 'red' || v === 'blue',
  result: v => ['win', 'lose', 'quit'].includes(v),
  game:   v => v === 'arena' || v === 'incident',
  label:  v => cleanStr(v, 0, 60),
  diff:   v => cleanStr(v, 0, 16),
  mode:   v => cleanStr(v, 0, 16),
  note:   v => cleanStr(v, 0, 80)
};

export function encodeRecord(rec) {
  const bytes = new TextEncoder().encode(JSON.stringify(rec));
  let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 주소의 #record= 값(base64url로 감싼 JSON)을 풀어 검증한다. */
export function decodeRecord(token) {
  if (typeof token !== 'string' || !token) return fail('R-09', '기록 값이 비어 있습니다.');
  if (token.length > LIMITS.RECORD_CHARS) return fail('R-09', `기록 값이 너무 깁니다 (${token.length}자).`);
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return fail('R-09', '기록 값에 허용되지 않은 글자가 있습니다.');
  let rec;
  try {
    const bin = atob(token.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    rec = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (e) { return fail('R-09', '기록 값을 풀 수 없습니다 (인코딩 또는 JSON 오류).'); }
  if (findForbiddenKey(rec)) return fail('R-07', '기록 값에 금지된 키가 들어 있습니다.');
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return fail('R-09', '기록 값이 객체가 아닙니다.');
  for (const k of Object.keys(rec)) if (!Object.hasOwn(RECORD_FIELDS, k)) return fail('R-09', `허용되지 않은 항목 "${k.slice(0, 30)}"이(가) 있습니다.`);
  const out = {};
  for (const k of Object.keys(RECORD_FIELDS)) {
    if (!Object.hasOwn(rec, k) || RECORD_FIELDS[k](rec[k]) !== true) return fail('R-09', `"${k}" 항목이 없거나 형식이 다릅니다.`);
    out[k] = rec[k];
  }
  return { ok: true, record: out };
}

const fmtDur = s => `${Math.floor(s / 60)}분 ${String(Math.round(s) % 60).padStart(2, '0')}초`;

/** 검증을 통과한 게임 기록을 카드 초안(판정·진영·문구)으로 바꾼다. */
export function recordToDraft(rec) {
  const attackerWon = (rec.side === 'red') === (rec.result === 'win');
  const verdict = rec.result === 'quit' ? 'NONE' : attackerWon ? 'BREACH' : 'BLOCKED';
  const who = rec.side === 'red' ? '창(공격)' : '방패(방어)';
  const headline = rec.result === 'quit' ? '작전 중단'
    : rec.side === 'red' ? (rec.result === 'win' ? '침투 성공' : '침투 실패 — 방어에 막힘')
    : (rec.result === 'win' ? '방어 성공' : '방어 실패 — 침투 허용');
  const d = new Date(rec.at), p = n => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  const gameName = rec.game === 'arena' ? '전투 아레나' : '사건 조사실';
  return {
    side: rec.side, verdict,
    tag: [gameName, rec.mode, rec.diff].filter(Boolean).join(' · ').slice(0, 60),
    text: `${rec.label || gameName}\n${headline}`.slice(0, 600),
    note: `${who} · 소요 ${fmtDur(rec.dur)} · ${date}${rec.note ? ' · ' + rec.note : ''}`.slice(0, 240)
  };
}

// ───────────────────────── 공용 ─────────────────────────

export function toHex(buf) { return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join(''); }
