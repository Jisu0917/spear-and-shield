#!/usr/bin/env node
// 배포 폴더 조립: 스튜디오(과제 3)는 지금처럼 맨 위에, 방패 상황판(과제 4)은 /board/ 아래에 둔다.
//   node board/tools/build-site.mjs <출력 폴더> [데이터 폴더]
// 데이터 폴더(원장)는 board-data 브랜치를 내려받은 곳. 없으면 빈 원장으로 조립한다.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resetState } from '../js/core.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const [out, dataDir] = process.argv.slice(2);
if (!out) { console.error('사용법: node board/tools/build-site.mjs <출력 폴더> [데이터 폴더]'); process.exit(2); }

await rm(out, { recursive: true, force: true });
await cp(join(root, 'studio'), out, { recursive: true });
const board = join(out, 'board');
await mkdir(join(board, 'data'), { recursive: true });
for (const item of ['index.html', 'board.css', 'favicon.svg', 'js', 'fixtures', 'img']) await cp(join(root, 'board', item), join(board, item), { recursive: true });
await cp(join(root, 'studio', 'fonts'), join(board, 'fonts'), { recursive: true });

let ledger = resetState();
if (dataDir) { try { ledger = JSON.parse(await readFile(join(dataDir, 'ledger.json'), 'utf8')); } catch (err) { if (err.code !== 'ENOENT') throw err; } }
await writeFile(join(board, 'data', 'ledger.json'), JSON.stringify(ledger));
await writeFile(join(board, 'data', 'build.json'), JSON.stringify({
  commit: process.env.GITHUB_SHA || null, data_commit: process.env.BOARD_DATA_SHA || null,
  repository: process.env.GITHUB_REPOSITORY || 'Jisu0917/spear-and-shield', built_at: new Date().toISOString()
}));
console.log(`조립 완료: ${out} (일별 기록 ${ledger.daily_readings.length}건)`);
