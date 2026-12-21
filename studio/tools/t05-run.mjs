// T05 고정 검사 실행 기록기 — 고정 검사 10개(studio/test/t05-checks.mjs)를 돌리고,
// 실행 한 번을 docs/t05/runs.ndjson 에 한 줄로 남긴다. 비교표의 「오류 수」(FAIL이 하나라도 나온 실행 회차 수)를 이 기록에서 센다.
//
// 실행:  node studio/tools/t05-run.mjs      (Node 20 이상, 설치·브라우저 필요 없음. 어느 폴더에서 실행해도 된다)
// 끝날 때: 10개 모두 통과면 종료 코드 0, 하나라도 실패면 1.
// 기록 한 줄: { ts(실행 시각), head(그때의 커밋), checks_ok(검사 파일이 고정본 그대로인가), pass, fail, failed(실패한 검사 ID) }

import { run } from 'node:test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const IDS = Array.from({ length: 10 }, (_, i) => `T05-${String(i + 1).padStart(2, '0')}`);
// 작업 전에 고정한 검사 파일의 SHA-256(줄바꿈은 \n 기준). 검사를 지우거나 고치면 checks_ok 가 false 로 남는다.
const CHECKS_SHA256 = '49eb435f34bd141951734d6b8040df0698855026f538de8d73a1ad7cbceb3135';

if (Number(process.versions.node.split('.')[0]) < 20) {
  console.error(`Node 20 이상이 필요합니다 (지금: ${process.versions.node}).`);
  process.exit(2);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const checksPath = resolve(root, 'studio', 'test', 't05-checks.mjs');
const logPath = resolve(root, 'docs', 't05', 'runs.ndjson');

let checksOk = false;
try {
  const text = readFileSync(checksPath, 'utf8').replace(/\r\n/g, '\n');
  checksOk = createHash('sha256').update(text).digest('hex') === CHECKS_SHA256;
} catch { /* 검사 파일이 없으면 고정본이 아니다 */ }

// 검사 이름이 "T05-01 …"처럼 ID로 시작한다. ID마다 마지막 판정 하나만 남긴다(안 돌아간 검사는 실패로 센다).
const seen = new Map();
for await (const { type, data } of run({ files: [checksPath] })) {
  if (type !== 'test:pass' && type !== 'test:fail') continue;
  const id = /^T05-\d\d(?=\s)/.exec(data.name)?.[0];
  if (!id || !IDS.includes(id)) continue;
  const err = data.details?.error;
  seen.set(id, { ok: type === 'test:pass', name: data.name, why: String(err?.cause?.message ?? err?.message ?? '').split('\n')[0] });
}

const failed = [];
for (const id of IDS) {
  const r = seen.get(id);
  if (r?.ok) { console.log(`PASS ${r.name}`); continue; }
  failed.push(id);
  console.log(r ? `FAIL ${r.name}${r.why ? ` — ${r.why}` : ''}` : `FAIL ${id} (실행되지 않음)`);
}

let head = null;
try { head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* git 이 없어도 기록은 남긴다 */ }

mkdirSync(dirname(logPath), { recursive: true });
appendFileSync(logPath, JSON.stringify({ ts: new Date().toISOString(), head, checks_ok: checksOk, pass: IDS.length - failed.length, fail: failed.length, failed }) + '\n');

if (!checksOk) console.log('주의: 검사 파일(studio/test/t05-checks.mjs)이 고정본과 다릅니다. 검사 파일은 고치지 않습니다.');
console.log(`\n통과 ${IDS.length - failed.length} / 실패 ${failed.length} (고정 검사 ${IDS.length}개) · 기록: ${relative(root, logPath).replace(/\\/g, '/')}`);
process.exitCode = failed.length ? 1 : 0;
