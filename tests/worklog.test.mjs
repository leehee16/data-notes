import assert from 'node:assert/strict';
import test from 'node:test';
import { byDay, dayName, factRows, hasStory, isFutureDay, kindName, taskDays } from '../admin/features/worklog/worklog-logic.js';

test('날짜별 줄은 날마다 묶고, 같은 날은 늦게 적은 일이 먼저', () => {
  const line = (id, log_date, recorded_at) => ({log_date, task:{id, recorded_at}});
  const entries = [line(1, '2026-12-29', '2026-12-29T01:00:00+00:00'), line(2, '2026-12-29', '2026-12-29T02:00:00+00:00'), line(1, '2026-12-28', '2026-12-29T01:00:00+00:00')];
  assert.deepEqual(byDay(entries).map(([day, lines]) => [day, lines.map(entry => entry.task.id)]), [['2026-12-29', [2, 1]], ['2026-12-28', [1]]]);
  assert.deepEqual(taskDays({log_entry:[{log_date:'2026-12-29'}, {log_date:'2026-12-28'}]}).map(day => day.log_date), ['2026-12-28', '2026-12-29']);
  assert.equal(dayName('2026-12-09', new Date('2026-12-29T00:00:00')), '12월 9일');
  assert.equal(dayName('2025-12-31', new Date('2026-12-29T00:00:00')), '2025년 12월 31일');
});
test('바로잡힌 팩트는 남겨 두고 표시만 한다', () => {
  const rows = factRows([{id:2, kind:'corrected', corrects_id:1}, {id:1, kind:'answered', corrects_id:null}]);
  assert.deepEqual(rows.map(row => [row.id, row.replaced, kindName(row.kind)]), [[1, true, '답변'], [2, false, '정정']]);
});
test('요구사항, 팩트, 배울 것이 있는 일만 글 표시', () => {
  assert.equal(hasStory({request:[], fact:[], log_entry:[{lesson:null, better_ask:null}]}), false);
  assert.equal(hasStory({request:[], fact:[{id:1}]}), true);
  assert.equal(hasStory({request:[], fact:[], log_entry:[{lesson:null}, {lesson:'확인한다'}]}), true);
});
test('미래 날짜 기록만 예약으로 본다 (한국 날짜 기준)', () => {
  const now = new Date('2026-12-29T15:30:00Z'); // 한국 12월 30일 00:30
  assert.equal(isFutureDay('2026-12-30', now), false);
  assert.equal(isFutureDay('2026-12-31', now), true);
  assert.equal(isFutureDay('2026-12-29', now), false);
});
