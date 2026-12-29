import assert from 'node:assert/strict';
import test from 'node:test';
import { byDay, dayName, factRows, hasStory, kindName } from '../admin/features/worklog/worklog-logic.js';

test('일은 끝난 날마다 묶는다', () => {
  const tasks = [{id:1, done_on:'2026-12-29'}, {id:2, done_on:'2026-12-29'}, {id:3, done_on:'2026-12-28'}];
  assert.deepEqual(byDay(tasks).map(([day, items]) => [day, items.map(task => task.id)]), [['2026-12-29', [1, 2]], ['2026-12-28', [3]]]);
  assert.equal(dayName('2026-12-09', new Date('2026-12-29T00:00:00')), '12월 9일');
  assert.equal(dayName('2025-12-31', new Date('2026-12-29T00:00:00')), '2025년 12월 31일');
});
test('바로잡힌 팩트는 남겨 두고 표시만 한다', () => {
  const rows = factRows([{id:2, kind:'corrected', corrects_id:1}, {id:1, kind:'answered', corrects_id:null}]);
  assert.deepEqual(rows.map(row => [row.id, row.replaced, kindName(row.kind)]), [[1, true, '답변'], [2, false, '정정']]);
});
test('요구사항, 팩트, 배울 것이 있는 일만 글 표시', () => {
  assert.equal(hasStory({request:[], fact:[], lesson:null}), false);
  assert.equal(hasStory({request:[], fact:[{id:1}]}), true);
  assert.equal(hasStory({request:[], fact:[], lesson:'확인한다'}), true);
});
