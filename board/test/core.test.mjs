// 단위 검사: 공개 fixture 9건을 계약의 세 순서대로 재생해 expected와 맞는지, 그리고 일별 조회 도구의 실패·회복 경로.
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyTransportResult, kstDate, resetState, runFixture, summarize, validateStatus } from '../js/core.mjs';
import { normalizeKev, SOURCES } from '../js/kev.mjs';
import { fixtureRequest, requestWithDeadline } from '../js/transport.mjs';
import { runDaily } from '../tools/fetch-daily.mjs';

const dir = fileURLToPath(new URL('../fixtures/', import.meta.url));
const fx = async (name) => JSON.parse(await readFile(join(dir, name), 'utf8'));
const F = Object.fromEntries(await Promise.all(['normal-d1-a', 'normal-d1-b', 'normal-d2', 'timeout', 'auth-401', 'rate-429', 'offline', 'schema-break', 'recover-d2'].map(async (n) => [n, await fx(`${n}.json`)])));

function check(state, fixture) {
  const s = summarize(state);
  const e = fixture.expected;
  assert.ok(validateStatus(state.status));
  assert.equal(s.freshness, e.freshness); assert.equal(s.error_code, e.error_code);
  assert.equal(s.row_count, e.row_count); assert.equal(s.stored_value, e.stored_value); assert.equal(s.delta, e.delta);
  if (e.record_date) assert.equal(s.record_date, e.record_date);
}

test('정상·일별 저장: D1-A → D1-B(같은 행 갱신) → D2(새 행, +15)', () => {
  let s = runFixture(resetState(), F['normal-d1-a']); check(s, F['normal-d1-a']);
  const id = s.daily_readings[0].record_id;
  s = runFixture(s, F['normal-d1-b']); check(s, F['normal-d1-b']);
  assert.equal(s.daily_readings[0].record_id, id);
  assert.equal(s.daily_readings[0].first_fetched_at, '2026-08-24T00:00:00.000Z');
  assert.equal(s.daily_readings[0].update_count, 2);
  s = runFixture(s, F['normal-d2']); check(s, F['normal-d2']);
  assert.equal(s.last_comparison.direction, 'increase'); assert.equal(s.last_comparison.signed, 15);
});

for (const name of ['timeout', 'auth-401', 'rate-429', 'offline', 'schema-break']) {
  test(`실패 ${name}: 마지막 정상값 105·행 1건 유지, stale + 오류 코드`, () => {
    const base = runFixture(runFixture(resetState(), F['normal-d1-a']), F['normal-d1-b']);
    const s = runFixture(base, F[name]); check(s, F[name]);
    assert.deepEqual(s.daily_readings, base.daily_readings);
    assert.deepEqual(s.current_reading, base.current_reading);
  });
}

test('429는 Retry-After 관측값을 남긴다', () => {
  const s = runFixture(runFixture(resetState(), F['normal-d1-a']), F['rate-429']);
  assert.equal(s.last_run.retry_after_seconds, 60);
});

test('오류 뒤 회복: TIMEOUT → RECOVER-D2 = fresh/none, 다음 날짜 행 정확히 1건', () => {
  let s = runFixture(runFixture(resetState(), F['normal-d1-a']), F['normal-d1-b']);
  s = runFixture(s, F.timeout);
  assert.deepEqual(summarize(s), { ...summarize(s), freshness: 'stale', error_code: 'timeout', row_count: 1, stored_value: 105, record_date: '2026-08-24' });
  s = runFixture(s, F['recover-d2']); check(s, F['recover-d2']);
  assert.equal(s.daily_readings.filter((r) => r.record_date === '2026-08-25').length, 1);
});

test('전송 흉내: 느린 응답은 제한시간에서 timeout, 연결 실패는 offline', async () => {
  const fast = { ...F.timeout, transport: { ...F.timeout.transport, delay_ms: 200, deadline_ms: 40 } };
  assert.equal((await requestWithDeadline(fixtureRequest(fast), fast.transport.deadline_ms)).mode, 'timeout');
  assert.equal((await requestWithDeadline(fixtureRequest(F.offline), 50)).mode, 'offline');
  assert.equal((await requestWithDeadline(fixtureRequest(F['normal-d1-a']), 500)).status, 200);
});

test('자정 경계: record_date는 UTC가 아니라 Asia/Seoul 날짜', () => {
  assert.equal(kstDate('2026-12-07T14:59:59Z'), '2026-12-07');
  assert.equal(kstDate('2026-12-07T15:00:00Z'), '2026-12-08');
});

const kev = (n, released = '2026-12-04T18:49:17.5459Z') => ({ title: 'CISA Catalog of Known Exploited Vulnerabilities', catalogVersion: '2026.12.04', dateReleased: released, count: n,
  vulnerabilities: Array.from({ length: n }, (_, i) => ({ cveID: `CVE-2026-${1000 + i}`, vendorProject: 'Synthetic', product: 'Test', vulnerabilityName: 'Synthetic test entry', dateAdded: '2026-12-04',
    knownRansomwareCampaignUse: i === 1 ? 'Known' : 'Unknown',
    cwes: i === 1 ? ['CWE-78', 'not-a-cwe', 'CWE-22'] : [],
    dueDate: '2026-12-25', requiredAction: 'Apply mitigations per vendor instructions.', shortDescription: 'Synthetic description for test.',
    notes: i === 1 ? 'https://vendor.example/advisory/abc ; https://vendor.example/kb/2 extra prose here' : '' })) });

test('KEV 정규화: 원본 count = 정규화 값, 형식이 다르면 던진다', () => {
  const out = normalizeKev(kev(3), { source: SOURCES[0], fetchedAt: '2026-12-07T08:00:00.000Z', previousIds: ['CVE-2026-1000'] });
  assert.equal(out.reading.normalized_value, 3); assert.equal(out.reading.unit, '건');
  assert.equal(out.reading.source_time, '2026-12-04T18:49:17.545Z'); assert.equal(out.reading.record_date, '2026-12-07');
  assert.deepEqual(out.evidence.added.map((a) => a.cveID), ['CVE-2026-1001', 'CVE-2026-1002']);
  // 실무자용 맥락 필드: KEV 응답 안의 값만, 형식에 맞는 것만 통과
  const hot = out.evidence.added.find((a) => a.cveID === 'CVE-2026-1001');
  assert.equal(hot.ransomware, 'Known');
  assert.deepEqual(hot.cwes, ['CWE-78', 'CWE-22']);           // CWE-숫자 형식만, 최대 3개
  assert.equal(hot.dueDate, '2026-12-25');
  assert.equal(hot.requiredAction, 'Apply mitigations per vendor instructions.');
  assert.equal(hot.shortDescription, 'Synthetic description for test.');
  assert.deepEqual(hot.advisories, ['https://vendor.example/advisory/abc', 'https://vendor.example/kb/2']); // https URL만, 최대 2개
  const cold = out.evidence.added.find((a) => a.cveID === 'CVE-2026-1002');
  assert.deepEqual([cold.cwes, cold.advisories, cold.ransomware], [[], [], 'Unknown']); // 비해당 항목은 빈 배열
  const src = { source: SOURCES[0], fetchedAt: '2026-12-07T08:00:00.000Z' };
  assert.throws(() => normalizeKev({ ...kev(3), count: 4 }, src), /다름/);
  assert.throws(() => normalizeKev({ ...kev(3), count: '3' }, src), /정수/);
  assert.throws(() => normalizeKev({ ...kev(2), vulnerabilities: [{ cveID: 'CVE-2026-1000' }, { cveID: 'CVE-2026-1000' }] }, src), /중복/);
  const s = applyTransportResult(resetState(), { mode: 'http', status: 200, headers: {}, body: { nope: true } }, (b) => normalizeKev(b, src), {});
  assert.equal(s.status.error_code, 'schema_error');
});

test('일별 조회 도구: 같은 날 두 번=1행, 다음 날=2행, 실패는 값을 지우지 않고, 첫 원천 거절 시 미러로 회복', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'board-'));
  let clock = '2026-12-07T08:00:00.000Z';
  const now = () => clock;
  const respond = (body, status = 200, headers = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
  let s = await runDaily({ dataDir, now, fetchImpl: async () => respond(kev(3)) });
  assert.deepEqual([s.daily_readings.length, s.status.freshness, s.last_delta], [1, 'fresh', null]);
  clock = '2026-12-07T13:00:00.000Z';
  s = await runDaily({ dataDir, now, fetchImpl: async () => respond(kev(3)) });
  assert.equal(s.daily_readings.length, 1); assert.equal(s.daily_readings[0].update_count, 2);
  clock = '2026-12-08T01:00:00.000Z';
  s = await runDaily({ dataDir, now, fetchImpl: async () => respond('rate limited', 429, { 'retry-after': '30' }) });
  assert.deepEqual([s.daily_readings.length, s.status.freshness, s.status.error_code, s.current_reading.normalized_value], [1, 'stale', 'rate_limit', 3]);
  assert.equal(s.last_run.retry_after_seconds, 30);
  s = await runDaily({ dataDir, now, fetchImpl: async () => respond('<html>', 200) });
  assert.equal(s.status.error_code, 'schema_error'); assert.equal(s.daily_readings.length, 1);
  s = await runDaily({ dataDir, now, deadlineMs: 30, fetchImpl: (u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new Error('aborted')))) });
  assert.equal(s.status.error_code, 'timeout');
  s = await runDaily({ dataDir, now, fetchImpl: async () => { throw new TypeError('fetch failed'); } });
  assert.equal(s.status.error_code, 'offline');
  s = await runDaily({ dataDir, now, fetchImpl: async (url) => (url.includes('cisa.gov') ? respond('denied', 403) : respond(kev(5, '2026-12-07T19:00:00Z'))) });
  assert.deepEqual([s.daily_readings.length, s.status.freshness, s.last_delta, s.last_comparison.direction], [2, 'fresh', 2, 'increase']);
  assert.equal(s.daily_readings[1].reading.source_url, SOURCES[1].url);
  assert.deepEqual(s.daily_readings[1].evidence.added.map((a) => a.cveID), ['CVE-2026-1003', 'CVE-2026-1004']);
  assert.equal(s.daily_readings[1].evidence.raw_excerpt.count, 5);
  assert.match(s.daily_readings[1].evidence.raw_sha256, /^[0-9a-f]{64}$/);
  const disk = JSON.parse(await readFile(join(dataDir, 'ledger.json'), 'utf8'));
  assert.deepEqual(disk, s);
});
