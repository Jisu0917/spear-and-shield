// T05 고정 검사 10개 — 보안 로그를 관제 도구가 읽는 NDJSON(한 줄에 사건 하나)으로 내보내기
//
// 실행:  node studio/tools/t05-run.mjs      (Node 20 이상, 설치·브라우저 필요 없음. 이 10개를 돌리고 실행 회차를 docs/t05/runs.ndjson 에 남긴다)
// 파일 이름이 *.test.mjs가 아닌 것은 일부러다 — 기능이 완성되기 전까지 배포 워크플로의 검사(studio/test/*.test.mjs)에 섞이지 않게.
//
// 이 파일은 작업 시작 전에 고정했다. 검사의 삭제 · 조건 완화 · 기대값 변경은 하지 않는다.
// 구현은 studio/js/logfmt.js 에서 아래 두 함수를 내보내야 한다.
//   toNdjson(events)          → 문자열. 사건 하나가 JSON 한 줄, 줄은 "\n"으로 구분
//   ndjsonFile(events, date)  → { name, type, text }  내려받을 파일
// events 는 스튜디오 보안 로그(localStorage)에서 읽은 배열이다. 사건 하나의 모양:
//   { id, ts(밀리초), rule, verdict('BLOCKED'|'PASS'|'INFO'), sev('high'|'med'|'low'|'info'), title, detail, action }
// 저장소는 사용자가 개발자 도구로 고칠 수 있으므로, 모양이 틀린 항목은 내보내지 않는다.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const load = () => import('../js/logfmt.js');                  // 모듈이 없어도 검사마다 따로 실패하도록 검사 안에서 불러온다
const ev = (o = {}) => ({ id: 'e1', ts: 1765000000000, rule: 'R-01', verdict: 'BLOCKED', sev: 'high', title: '형식 불일치', detail: '상세', action: '무시', ...o });
const lines = text => text.split('\n').filter(l => l !== '');

test('T05-01 정상 사건 3건 → 3줄, 줄마다 JSON으로 다시 읽힌다', async () => {
  const { toNdjson } = await load();
  const out = toNdjson([ev({ id: 'a' }), ev({ id: 'b', verdict: 'PASS', sev: 'info' }), ev({ id: 'c', verdict: 'INFO', sev: 'info' })]);
  const ls = lines(out);
  assert.equal(ls.length, 3);
  for (const l of ls) assert.equal(typeof JSON.parse(l), 'object');
});

test('T05-02 빈 로그 → 빈 출력(0줄)', async () => {
  const { toNdjson } = await load();
  assert.equal(toNdjson([]), '');
});

test('T05-03 BLOCKED는 event.kind "alert", PASS·INFO는 "event"', async () => {
  const { toNdjson } = await load();
  const ls = lines(toNdjson([ev({ verdict: 'BLOCKED' }), ev({ verdict: 'PASS', sev: 'info' }), ev({ verdict: 'INFO', sev: 'info' })])).map(l => JSON.parse(l));
  assert.deepEqual(ls.map(o => o['event.kind']), ['alert', 'event', 'event']);
});

test('T05-04 시각 0 · 규칙 R-01 → @timestamp · rule.id · event.code · rule.name', async () => {
  const { toNdjson } = await load();
  const [o] = lines(toNdjson([ev({ ts: 0, rule: 'R-01', title: '형식 불일치' })])).map(l => JSON.parse(l));
  assert.equal(o['@timestamp'], '1970-01-01T00:00:00.000Z');
  assert.equal(o['rule.id'], 'R-01');
  assert.equal(o['event.code'], 'R-01');
  assert.equal(o['rule.name'], '형식 불일치');
});

test('T05-05 심각도 high · med · low · info → event.severity 73 · 47 · 21 · 0', async () => {
  const { toNdjson } = await load();
  const ls = lines(toNdjson(['high', 'med', 'low', 'info'].map(sev => ev({ sev })))).map(l => JSON.parse(l));
  assert.deepEqual(ls.map(o => o['event.severity']), [73, 47, 21, 0]);
});

test('T05-06 이미 가려진 상세는 message에 글자 하나까지 그대로 — 가리기 전 값이 되살아나지 않는다', async () => {
  const { toNdjson } = await load();
  const detail = '공인 IP •••.•••.•••.••• · 전화 010-****-****';
  const [o] = lines(toNdjson([ev({ detail })])).map(l => JSON.parse(l));
  assert.equal(o.message, detail);
});

test('T05-07 조작된 항목(판정 HACK · 시각 없음 · __proto__ 키)은 버리고 정상 1건만 내보낸다', async () => {
  const { toNdjson } = await load();
  const tampered = JSON.parse('[{"id":"x1","ts":1,"rule":"R-01","verdict":"HACK","sev":"high","title":"t","detail":"d","action":"a"},'
    + '{"id":"x2","rule":"R-01","verdict":"PASS","sev":"info","title":"t","detail":"d","action":"a"},'
    + '{"__proto__":{"polluted":true},"id":"x3","ts":"x","verdict":"PASS","sev":"info"}]');
  const out = toNdjson([ev({ id: 'ok' }), ...tampered]);
  assert.equal(lines(out).length, 1);
  assert.equal(out.includes('__proto__'), false);
  assert.equal(({}).polluted, undefined);
});

test('T05-08 상세에 줄바꿈 · 따옴표 · U+2028이 있어도 사건 하나 = 한 줄, 다시 읽으면 원래 값', async () => {
  const { toNdjson } = await load();
  const detail = '첫 줄\n둘째 줄 "따옴표" \u2028 끝';
  const ls = lines(toNdjson([ev({ id: 'a', detail }), ev({ id: 'b' })]));
  assert.equal(ls.length, 2);
  assert.equal(JSON.parse(ls[0]).message, detail);
});

test('T05-09 내려받을 파일 — 이름 · 형식 · 마지막 줄바꿈', async () => {
  const { ndjsonFile } = await load();
  const f = ndjsonFile([ev()], new Date(2026, 11, 18, 9, 5, 3));     // 이 컴퓨터 시각 기준 2026-12-18 09:05:03
  assert.equal(f.name, 'ss-studio-events-20261218-090503.ndjson');
  assert.equal(f.type, 'application/x-ndjson');
  assert.equal(f.text.endsWith('\n'), true);
});

test('T05-10 스튜디오 「보안 로그」 탭에 「관제용(NDJSON) 내보내기」 버튼이 있다', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const start = html.indexOf('id="panel-log"');
  assert.ok(start > 0, '「보안 로그」 탭(panel-log)을 찾지 못했습니다');
  const end = html.indexOf('role="tabpanel"', start + 10);
  const panel = html.slice(start, end > 0 ? end : undefined);
  assert.match(panel, /<button\b[^>]*>\s*관제용\(NDJSON\) 내보내기\s*<\/button>/);
});
