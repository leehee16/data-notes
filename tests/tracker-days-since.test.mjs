import test from 'node:test';
import assert from 'node:assert/strict';
import {daysSince} from '../admin/features/tracker/today-checks.js';

test('마지막 기록일에서 며칠 지났는지 센다', () => {
  assert.equal(daysSince('2026-12-23', '2026-12-23'), 0);
  assert.equal(daysSince('2026-12-22', '2026-12-23'), 1);
  assert.equal(daysSince('2026-11-30', '2027-01-01'), 32);
  assert.equal(daysSince(undefined, '2026-12-23'), null);
});
