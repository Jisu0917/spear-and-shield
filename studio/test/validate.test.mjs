// 검증 모듈 단위 검사 — 브라우저 없이:  node --test studio/test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspectImage, scanMetadata, parseTemplateFile, validateTemplate, decodeRecord, encodeRecord, recordToDraft, validateRedaction, buildTemplateFile, LIMITS } from '../js/validate.js';

const sample = n => readFileSync(new URL(`../samples/${n}`, import.meta.url), 'utf8');
const bytes = (...a) => Uint8Array.from(a);
const PNG = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
const ihdr = (w, h) => bytes(...PNG, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, w >>> 24, (w >> 16) & 255, (w >> 8) & 255, w & 255, h >>> 24, (h >> 16) & 255, (h >> 8) & 255, h & 255, 8, 6, 0, 0, 0);
const text = s => new TextEncoder().encode(s);

test('이미지: PNG 머리말과 크기를 읽는다', () => {
  assert.deepEqual(inspectImage(ihdr(640, 480)), { ok: true, format: 'PNG', width: 640, height: 480 });
});
test('이미지: JPEG SOF에서 크기를 읽는다', () => {
  const jpg = bytes(0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 0, 0, 0xFF, 0xC0, 0, 11, 8, 0x01, 0xE0, 0x02, 0x80, 3, 0, 0, 0);
  assert.deepEqual(inspectImage(jpg), { ok: true, format: 'JPEG', width: 640, height: 480 });
});
test('이미지: 확장자를 속인 파일은 R-01, 실제 종류를 알려 준다', () => {
  for (const [body, word] of [['<svg xmlns="x"></svg>', 'SVG'], ['<!DOCTYPE html><html>', 'HTML'], ['<?php echo 1;', '스크립트'], ['GIF89a', 'GIF'], ['%PDF-1.7', 'PDF'], ['MZ\x90', '실행 파일']]) {
    const r = inspectImage(text(body), { name: 'evil.png', type: 'image/png' });
    assert.equal(r.rule, 'R-01'); assert.match(r.reason, new RegExp(word)); assert.match(r.reason, /확장자만 바꾼/);
  }
  assert.equal(inspectImage(new Uint8Array(0)).rule, 'R-01');
});
test('이미지: 픽셀 폭탄(R-03)·용량 초과(R-02)·손상(R-04)', () => {
  assert.equal(inspectImage(ihdr(30000, 30000)).rule, 'R-03');
  assert.equal(inspectImage(ihdr(12001, 10)).rule, 'R-03');
  assert.equal(inspectImage(ihdr(8000, 5000)).ok, true);
  assert.equal(inspectImage(new Uint8Array(LIMITS.FILE_BYTES + 1)).rule, 'R-02');
  assert.equal(inspectImage(bytes(...PNG, 1, 2, 3)).rule, 'R-04');
  assert.equal(inspectImage(ihdr(0, 10)).rule, 'R-04');
  assert.equal(inspectImage(bytes(0xFF, 0xD8, 0xFF, 0xD9)).rule, 'R-04');
});
test('메타데이터: JPEG EXIF·GPS를 찾는다', () => {
  const tiff = [0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x25, 0x88, 4, 0, 1, 0, 0, 0, 26, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const m = scanMetadata(bytes(0xFF, 0xD8, 0xFF, 0xE1, 0, body.length + 2, ...body, 0xFF, 0xDA));
  assert.equal(m.exif, true); assert.equal(m.gps, true); assert.equal(m.count, 2);
  assert.equal(scanMetadata(bytes(0xFF, 0xD8, 0xFF, 0xDA)).count, 0);
});
test('템플릿 JSON: 정상 파일은 통과하고 다시 내보낸 것도 통과한다', () => {
  const r = parseTemplateFile(sample('valid-templates.json'));
  assert.equal(r.ok, true); assert.equal(r.templates.length, 3);
  assert.equal(parseTemplateFile(buildTemplateFile(r.templates)).ok, true);
});
test('템플릿 JSON: 구문 오류 R-05 · 필수 항목 누락 R-06 · 금지 키 R-07', () => {
  assert.equal(parseTemplateFile(sample('invalid-syntax.json')).rule, 'R-05');
  const miss = parseTemplateFile(sample('invalid-missing-field.json'));
  assert.equal(miss.rule, 'R-06'); assert.match(miss.reason, /ratio/);
  assert.equal(parseTemplateFile(sample('invalid-forbidden-key.json')).rule, 'R-07');
  assert.equal(({}).isAdmin, undefined);
});
test('템플릿 JSON: 형식·상한 위반을 전부 거부한다', () => {
  const good = parseTemplateFile(sample('valid-templates.json')).templates[0];
  const file = t => JSON.stringify({ schema: 'ss-studio/templates@1', templates: t });
  const bad = [
    { ...good, extra: 1 }, { ...good, ratio: '16:9' }, { ...good, x: 1.5 }, { ...good, x: '0.5' }, { ...good, size: NaN },
    { ...good, color: 'red' }, { ...good, color: 'url(javascript:1)' }, { ...good, name: '' }, { ...good, name: '   ' },
    { ...good, text: 'a'.repeat(601) }, { ...good, id: '1' }, { ...good, name: 'a‮b' }, { ...good, text: 'a\u0000b' }, { ...good, verdict: 'PWNED' }
  ];
  for (const t of bad) assert.equal(parseTemplateFile(file([t])).rule, 'R-06', JSON.stringify(t).slice(0, 80));
  assert.equal(parseTemplateFile(file([good, good])).rule, 'R-06');                       // 같은 ID 중복
  assert.equal(parseTemplateFile(file([])).rule, 'R-06');
  assert.equal(parseTemplateFile('[]').rule, 'R-06');
  assert.equal(parseTemplateFile('null').rule, 'R-06');
  assert.equal(parseTemplateFile(JSON.stringify({ schema: 'other', templates: [good] })).rule, 'R-06');
  assert.equal(parseTemplateFile(file(Array.from({ length: 51 }, (_, i) => ({ ...good, id: good.id.slice(0, -2) + String(i).padStart(2, '0') })))).rule, 'R-08');
  assert.equal(parseTemplateFile(' '.repeat(LIMITS.JSON_BYTES + 1)).rule, 'R-08');
  assert.equal(parseTemplateFile(JSON.stringify({ schema: 'ss-studio/templates@1', templates: [good], constructor: {} })).rule, 'R-07');
});
test('템플릿: 예전 판의 카드 스타일(frame) 항목은 받아 주되 결과에 넣지 않고, 잘못된 값은 거부', () => {
  const good = parseTemplateFile(sample('valid-templates.json')).templates[0];
  assert.equal(Object.hasOwn(good, 'frame'), false);
  const file = t => JSON.stringify({ schema: 'ss-studio/templates@1', templates: [t] });
  const old = parseTemplateFile(file({ ...good, frame: 'athena' }));
  assert.equal(old.ok, true); assert.equal(Object.hasOwn(old.templates[0], 'frame'), false);
  for (const bad of ['gold', '', 1, null]) assert.equal(parseTemplateFile(file({ ...good, frame: bad })).rule, 'R-06');
});
test('템플릿: 검증 결과는 허용 필드만 담은 새 객체다', () => {
  const good = parseTemplateFile(sample('valid-templates.json')).templates[0];
  const r = validateTemplate(good);
  assert.notEqual(r.template, good); assert.deepEqual(r.template, good);
});
test('게임 기록 링크: 왕복·판정 변환', () => {
  const rec = { v: 1, at: 1796169600000, dur: 192, side: 'red', result: 'win', game: 'incident', label: '🗡️ 첫 모의 침투', diff: '쉬움', mode: '단계 작전', note: '' };
  const r = decodeRecord(encodeRecord(rec));
  assert.deepEqual(r.record, rec);
  assert.equal(recordToDraft(rec).verdict, 'BREACH');
  assert.equal(recordToDraft({ ...rec, result: 'lose' }).verdict, 'BLOCKED');
  assert.equal(recordToDraft({ ...rec, side: 'blue' }).verdict, 'BLOCKED');
  assert.equal(recordToDraft({ ...rec, side: 'blue', result: 'lose' }).verdict, 'BREACH');
  assert.equal(recordToDraft({ ...rec, result: 'quit' }).verdict, 'NONE');
  assert.match(recordToDraft(rec).text, /첫 모의 침투\n침투 성공/);
});
test('게임 기록 링크: 조작된 값은 R-09/R-07', () => {
  const rec = { v: 1, at: 1, dur: 1, side: 'red', result: 'win', game: 'arena', label: '', diff: '', mode: '', note: '' };
  const enc = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  assert.equal(decodeRecord(enc(rec)).ok, true);
  for (const bad of [{ ...rec, admin: 1 }, { ...rec, side: 'green' }, { ...rec, dur: -1 }, { ...rec, v: 2 }, { ...rec, label: 'x'.repeat(61) }, { ...rec, label: '<b>‮' }, [rec], 'str'])
    assert.equal(decodeRecord(enc(bad)).rule, 'R-09');
  const { note, ...missing } = rec; assert.equal(decodeRecord(enc(missing)).rule, 'R-09');
  assert.equal(decodeRecord('%%%').rule, 'R-09'); assert.equal(decodeRecord('').rule, 'R-09');
  assert.equal(decodeRecord('A'.repeat(LIMITS.RECORD_CHARS + 1)).rule, 'R-09');
  assert.equal(decodeRecord(Buffer.from('{"__proto__":{"x":1}}').toString('base64url')).rule, 'R-07');
});
test('가림 사각형: 범위 검사', () => {
  assert.equal(validateRedaction({ x: .1, y: .1, w: .2, h: .2 }), true);
  for (const r of [{ x: -1, y: 0, w: .1, h: .1 }, { x: .9, y: 0, w: .2, h: .1 }, { x: 0, y: 0, w: 0, h: .1 }, null, { x: '0', y: 0, w: .1, h: .1 }]) assert.equal(validateRedaction(r), false);
});
