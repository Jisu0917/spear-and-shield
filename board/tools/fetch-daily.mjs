#!/usr/bin/env node
// 일별 실제 조회: CISA KEV 원본을 받아 정규화하고 원장(ledger.json)에 반영한다.
// GitHub Actions가 하루 한 번(+수동 실행) 돌린다. 비밀키를 쓰지 않는다.
//   node board/tools/fetch-daily.mjs <데이터 폴더>
// 실패해도 종료 코드는 0이다 — 실패는 "stale + 오류 코드"라는 기록으로 남기는 것이 이 도구의 일이다.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyTransportResult, kstDate, resetState, summarize } from '../js/core.mjs';
import { normalizeKev, SIGNAL_ID, SOURCES } from '../js/kev.mjs';
import { httpGetText, requestWithDeadline } from '../js/transport.mjs';

export const DEADLINE_MS = 25000;

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch (err) { if (err.code === 'ENOENT') return fallback; throw err; }
}
/** 임시 파일에 다 쓴 뒤 이름을 바꿔 끼운다 — 쓰다 멈춰도 반쯤 쓰인 원장이 남지 않는다. */
async function writeJsonAtomic(path, value) {
  const tmp = `${path}.tmp-${process.pid}`;
  await writeFile(tmp, JSON.stringify(value, null, 1) + '\n');
  await rename(tmp, path);
}

export async function runDaily({ dataDir, fetchImpl = fetch, now = () => new Date().toISOString(), sources = SOURCES, deadlineMs = DEADLINE_MS }) {
  await mkdir(join(dataDir, 'ids'), { recursive: true });
  const ledgerPath = join(dataDir, 'ledger.json');
  let state = await readJson(ledgerPath, null) || resetState();
  state.signal_id = SIGNAL_ID;

  for (const source of sources) {
    const transport = await requestWithDeadline(httpGetText(source.url, fetchImpl), deadlineMs);
    const fetchedAt = now();
    const today = kstDate(fetchedAt);
    const prevRow = state.daily_readings.filter((r) => r.signal_id === SIGNAL_ID && r.record_date < today).pop() || null;
    const previousIds = prevRow ? await readJson(join(dataDir, 'ids', `${prevRow.record_date}.json`), null) : null;
    let ids = null;
    const normalize = (text) => {
      const rawSha256 = createHash('sha256').update(text).digest('hex');
      const out = normalizeKev(JSON.parse(text), { source, fetchedAt, previousIds, rawSha256, rawBytes: Buffer.byteLength(text) });
      ids = out.ids;
      return out;
    };
    state = applyTransportResult(state, transport, normalize, { at: fetchedAt, source_url: source.url });
    if (state.status.freshness === 'fresh') {
      await writeJsonAtomic(join(dataDir, 'ids', `${today}.json`), ids);
      break;
    }
  }
  await writeJsonAtomic(ledgerPath, state);
  return state;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const dataDir = process.argv[2];
  if (!dataDir) { console.error('사용법: node board/tools/fetch-daily.mjs <데이터 폴더>'); process.exit(2); }
  const state = await runDaily({ dataDir });
  console.log(JSON.stringify({ ...summarize(state), last_run: state.last_run }, null, 1));
}
