import test from 'node:test';
import assert from 'node:assert/strict';
import { arrivedText } from '../admin/features/dashboard/new-logic.js';

test('새로 온 글의 때는 한국 날짜로 오늘·어제·그 전을 나눈다', () => {
  const now = Date.parse('2026-12-28T00:10+09:00');
  assert.equal(arrivedText('2026-12-27T15:05:00Z', now), '오늘 00:05');
  assert.equal(arrivedText('2026-12-27T14:59:00Z', now), '어제 23:59');
  assert.equal(arrivedText('2026-12-25T06:24:34Z', now), '12월 25일 15:24');
});
