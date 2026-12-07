// 방패 상황판 · 핵심 상태 전이.
// 실제 조회(live)와 합성 재생(replay)이 이 파일의 같은 함수로 정규화 검사·저장·실패 처리를 한다.
// 브라우저와 Node(GitHub Actions의 일별 조회 스크립트)가 그대로 함께 쓴다. 외부 의존성 없음.
// 상태 전이는 ALEPH T04 공개 계약(fixture contract 1.1.0)의 참조 adapter와 같은 결과를 내도록 맞췄다.

export const NORMALIZED_KEYS = Object.freeze([
  'signal_id', 'normalized_value', 'unit', 'source_name', 'source_url',
  'source_time', 'fetched_at', 'record_timezone', 'record_date'
]);
export const ERROR_CODES = Object.freeze(['timeout', 'auth', 'rate_limit', 'offline', 'schema_error']);
export const RECORD_TIMEZONE = 'Asia/Seoul';
export const STATE_SCHEMA = 'spear-shield-board-state-v1';
const MAX_ATTEMPTS = 40;

const clone = (v) => JSON.parse(JSON.stringify(v));

/** ISO 시각 → Asia/Seoul 날짜(YYYY-MM-DD). 일별 고유키는 항상 이 함수로만 만든다. */
export function kstDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new TypeError('fetched_at must be a valid ISO-8601 date-time');
  const parts = new Intl.DateTimeFormat('en', { timeZone: RECORD_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const t = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${t.year}-${t.month}-${t.day}`;
}

const isDateTime = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(s) && !Number.isNaN(new Date(s).getTime());

/** 정규화된 조회 한 건의 형식 검사. 통과하지 못하면 TypeError — 호출한 쪽에서 schema_error로 기록한다. */
export function validateNormalizedReading(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) throw new TypeError('normalized reading must be an object');
  const actual = Object.keys(r).sort();
  const expected = [...NORMALIZED_KEYS].sort();
  if (actual.length !== expected.length || actual.some((k, i) => k !== expected[i])) {
    throw new TypeError(`normalized reading keys must be exactly: ${NORMALIZED_KEYS.join(', ')}`);
  }
  if (typeof r.signal_id !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/.test(r.signal_id) || r.signal_id.length > 100) throw new TypeError('signal_id is invalid');
  if (typeof r.normalized_value !== 'number' || !Number.isFinite(r.normalized_value)) throw new TypeError('normalized_value must be a finite number');
  if (typeof r.unit !== 'string' || r.unit.trim() === '' || r.unit.length > 24) throw new TypeError('unit must be a non-empty string (max 24)');
  if (typeof r.source_name !== 'string' || r.source_name.trim() === '' || r.source_name.length > 120) throw new TypeError('source_name must be a non-empty string (max 120)');
  let u;
  try { u = new URL(r.source_url); } catch { throw new TypeError('source_url must be an absolute URL'); }
  if (u.protocol !== 'https:') throw new TypeError('source_url must use HTTPS');
  if (r.source_time !== null && !isDateTime(r.source_time)) throw new TypeError('source_time must be a valid date-time or null');
  if (!isDateTime(r.fetched_at)) throw new TypeError('fetched_at must be a valid date-time');
  if (r.record_timezone !== RECORD_TIMEZONE) throw new TypeError('record_timezone must be Asia/Seoul');
  if (typeof r.record_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.record_date) || r.record_date !== kstDate(r.fetched_at)) {
    throw new TypeError('record_date must be the Asia/Seoul date derived from fetched_at');
  }
  return true;
}

export function validateStatus(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return false;
  if (s.freshness === 'fresh') return s.error_code === 'none';
  if (s.freshness === 'stale') return ERROR_CODES.includes(s.error_code);
  return false;
}

/** 빈 상태. 합성 평가 상태 초기화(reset)와 실제 원장의 첫 상태가 같은 모양이다. */
export function resetState() {
  return {
    schema_version: STATE_SCHEMA,
    daily_readings: [],
    current_reading: null,
    status: null,
    last_delta: null,
    last_comparison: { state: 'insufficient', direction: null, magnitude: null, signed: null, unit: null, previous_record_date: null },
    last_run: null,
    sequence: 0,
    attempts: []
  };
}

export const recordIdFor = (reading) => `${reading.signal_id}:${reading.record_date}`;

/** 전일 대비: 저장된 일별 행 가운데 바로 앞 날짜 행과 비교한다. 화면은 이 결과만 보여 준다. */
export function comparisonFor(rows, current) {
  const previous = rows
    .filter((row) => row.signal_id === current.signal_id && row.record_date < current.record_date)
    .sort((a, b) => b.record_date.localeCompare(a.record_date))[0];
  if (!previous) return { state: 'insufficient', direction: null, magnitude: null, signed: null, unit: null, previous_record_date: null };
  if (previous.unit !== current.unit) return { state: 'unit_mismatch', direction: null, magnitude: null, signed: null, unit: null, previous_record_date: previous.record_date };
  const signed = current.normalized_value - previous.normalized_value;
  return {
    state: 'comparable',
    direction: signed > 0 ? 'increase' : signed < 0 ? 'decrease' : 'unchanged',
    magnitude: Math.abs(signed),
    signed,
    unit: current.unit,
    previous_record_date: previous.record_date
  };
}

function pushAttempt(state, attempt) {
  state.attempts = [...(state.attempts || []), attempt].slice(-MAX_ATTEMPTS);
}

/**
 * 정상 조회 한 건을 저장한다.
 * 같은 signal_id + record_date 행이 있으면 그 행을 갱신(record_id·first_fetched_at 유지), 없으면 새 행 한 건.
 * 입력 상태를 바꾸지 않고 새 상태를 돌려준다 — 저장하는 쪽은 이 결과를 한 번에 통째로 써서 원자성을 지킨다.
 */
export function applySuccessfulReading(inputState, reading, runMeta = {}) {
  validateNormalizedReading(reading);
  const state = clone(inputState);
  const idx = state.daily_readings.findIndex((row) => row.signal_id === reading.signal_id && row.record_date === reading.record_date);
  const existing = idx >= 0 ? state.daily_readings[idx] : null;
  const row = {
    record_id: existing ? existing.record_id : recordIdFor(reading),
    signal_id: reading.signal_id,
    record_date: reading.record_date,
    normalized_value: reading.normalized_value,
    unit: reading.unit,
    first_fetched_at: existing ? existing.first_fetched_at : reading.fetched_at,
    last_fetched_at: reading.fetched_at,
    update_count: existing ? (existing.update_count || 1) + 1 : 1,
    reading: clone(reading),
    evidence: runMeta.evidence ? clone(runMeta.evidence) : (existing ? existing.evidence ?? null : null)
  };
  if (idx >= 0) state.daily_readings[idx] = row; else state.daily_readings.push(row);
  state.daily_readings.sort((a, b) => a.record_date.localeCompare(b.record_date) || a.signal_id.localeCompare(b.signal_id));

  state.current_reading = clone(reading);
  state.status = { freshness: 'fresh', error_code: 'none' };
  state.last_comparison = comparisonFor(state.daily_readings, row);
  state.last_delta = state.last_comparison.magnitude;
  state.sequence += 1;
  state.last_run = {
    fixture_id: runMeta.fixture_id || null,
    at: runMeta.at || reading.fetched_at,
    outcome: 'success',
    error_code: 'none',
    retry_after_seconds: null,
    detail: runMeta.detail || null
  };
  pushAttempt(state, { at: state.last_run.at, outcome: 'success', error_code: 'none', source_url: reading.source_url, record_date: reading.record_date, value: reading.normalized_value });
  return state;
}

/** 실패 한 건을 기록한다. 일별 행·마지막 정상값·전일 대비는 건드리지 않고 상태만 stale로 바꾼다. */
export function applyError(inputState, errorCode, runMeta = {}) {
  if (!ERROR_CODES.includes(errorCode)) throw new TypeError(`unsupported error code: ${errorCode}`);
  const state = clone(inputState);
  state.status = { freshness: 'stale', error_code: errorCode };
  state.sequence += 1;
  state.last_run = {
    fixture_id: runMeta.fixture_id || null,
    at: runMeta.at || null,
    outcome: 'error',
    error_code: errorCode,
    retry_after_seconds: runMeta.retry_after_seconds ?? null,
    detail: runMeta.detail || null
  };
  pushAttempt(state, { at: state.last_run.at, outcome: 'error', error_code: errorCode, source_url: runMeta.source_url || null, record_date: null, value: null });
  return state;
}

/**
 * 전송 결과(transport) → 오류 코드. 정상(2xx)이면 null.
 * transport: { mode: 'http' | 'timeout' | 'offline', status: number | null, headers: object }
 */
export function classifyTransport(transport) {
  if (transport.mode === 'timeout') return 'timeout';
  if (transport.mode === 'offline') return 'offline';
  if (transport.status === 401 || transport.status === 403) return 'auth';
  if (transport.status === 429) return 'rate_limit';
  if (transport.status >= 200 && transport.status < 300) return null;
  return 'schema_error'; // 약속한 형식(2xx + 본문)이 아닌 그 밖의 응답
}

export function retryAfterSeconds(headers) {
  const raw = headers && (headers['retry-after'] ?? headers['Retry-After']);
  if (raw == null) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * 전송 결과 한 건을 상태에 반영하는 단일 진입점.
 * normalize(body)는 원천별 정규화 함수 — { reading, evidence? }를 돌려주거나, 형식이 다르면 던진다.
 * live: normalize = KEV 원본 → 정규화.  replay: normalize = fixture payload 그대로.
 */
export function applyTransportResult(inputState, transport, normalize, runMeta = {}) {
  const meta = { ...runMeta, retry_after_seconds: retryAfterSeconds(transport.headers) };
  const code = classifyTransport(transport);
  if (code) return applyError(inputState, code, { ...meta, detail: runMeta.detail || describeTransport(transport) });
  let normalized;
  try {
    normalized = normalize(transport.body);
    validateNormalizedReading(normalized.reading);
  } catch (err) {
    return applyError(inputState, 'schema_error', { ...meta, detail: String(err && err.message || err).slice(0, 200) });
  }
  return applySuccessfulReading(inputState, normalized.reading, { ...meta, evidence: normalized.evidence || null });
}

function describeTransport(t) {
  if (t.mode === 'timeout') return `제한시간 ${t.deadline_ms ?? '?'}ms 안에 응답 없음`;
  if (t.mode === 'offline') return '네트워크 연결 실패';
  return `HTTP ${t.status}`;
}

/** 합성 fixture 한 건 재생(전송 흉내 없이 결과만). 화면의 재생 실험실은 여기에 실제 대기 시간을 더해 쓴다. */
export function runFixture(inputState, fixture) {
  const transport = { mode: fixture.transport.mode, status: fixture.transport.status, headers: fixture.transport.headers || {}, deadline_ms: fixture.transport.deadline_ms, body: fixture.payload };
  return applyTransportResult(inputState, transport, (body) => ({ reading: body }), { fixture_id: fixture.fixture_id, at: fixture.virtual_now });
}

/** 화면·검사용 요약: fixture expected와 같은 항목. stored_value는 마지막 정상값(가장 최근 일별 행). */
export function summarize(state) {
  const rows = state.daily_readings;
  const last = rows.length ? rows[rows.length - 1] : null;
  return {
    freshness: state.status ? state.status.freshness : null,
    error_code: state.status ? state.status.error_code : null,
    row_count: rows.length,
    stored_value: last ? last.normalized_value : null,
    delta: state.last_delta,
    record_date: last ? last.record_date : null,
    record_id: last ? last.record_id : null
  };
}
