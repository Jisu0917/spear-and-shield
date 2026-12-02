// 판정 배지 단위 검사 — 색은 사건, 말은 진영 입장
import test from 'node:test';
import assert from 'node:assert/strict';
import { badgeStyle, verdictWord } from '../js/render.js';
import { recordToDraft, validateTemplate, VERDICTS } from '../js/validate.js';

test('진영 입장의 말: 진 쪽도 자기 입장의 배지를 쓴다', () => {
  assert.equal(badgeStyle('BREACH', 'red').label, 'BREACH · 침투 성공');
  assert.equal(badgeStyle('BREACH', 'blue').label, 'BREACH · 방어 실패');
  assert.equal(badgeStyle('BLOCKED', 'red').label, 'BLOCKED · 침투 실패');
  assert.equal(badgeStyle('BLOCKED', 'blue').label, 'BLOCKED · 방어 성공');
  assert.equal(badgeStyle('TRAPPED', 'red').label, 'TRAPPED · 미끼에 걸림');
  assert.equal(badgeStyle('TRAPPED', 'honey').label, 'TRAPPED · 미끼 탐지');
  assert.equal(badgeStyle('EVADED', 'honey').label, 'EVADED · 미끼 회피');
  assert.equal(badgeStyle('NONE', 'red'), null);
  assert.equal(verdictWord('NONE', 'red'), '');
});

test('같은 사건이면 어느 진영 카드든 같은 색', () => {
  for (const v of ['BREACH', 'BLOCKED', 'TRAPPED', 'EVADED']) {
    const colors = ['red', 'blue', 'honey'].map(s => badgeStyle(v, s).bg);
    assert.equal(new Set(colors).size, 1, v);
  }
  assert.notEqual(badgeStyle('BREACH', 'red').bg, badgeStyle('BLOCKED', 'red').bg);
});

test('게임 기록: 창으로 지면 「BLOCKED · 침투 실패」, 방패로 지면 「BREACH · 방어 실패」', () => {
  const rec = { v: 1, at: 1, dur: 60, side: 'red', result: 'lose', game: 'arena', label: '자유 대전', diff: '', mode: '', note: '' };
  const a = recordToDraft(rec), b = recordToDraft({ ...rec, side: 'blue' });
  assert.equal(badgeStyle(a.verdict, a.side).label, 'BLOCKED · 침투 실패');
  assert.equal(badgeStyle(b.verdict, b.side).label, 'BREACH · 방어 실패');
});

test('템플릿에 EVADED 판정을 저장할 수 있다', () => {
  assert.ok(VERDICTS.includes('EVADED'));
  const t = { id: '5a1e0b7c-1d2f-4a3b-8c4d-000000000009', name: '미끼 회피', ratio: '1:1', side: 'honey', verdict: 'EVADED', tag: '', text: 'x', note: '', x: 0.1, y: 0.4, size: 90, color: '#ffffff', align: 'left', dim: 0.3, updatedAt: 1 };
  assert.equal(validateTemplate(t).ok, true);
});
