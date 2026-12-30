import test from 'node:test';
import assert from 'node:assert/strict';
import {unpressed} from '../admin/features/dashboard/phone-logic.js';

test('아이폰 알림은 누른 것을 빼고 새로 온 것부터 늘어놓는다', () => {
  const one = (id, at) => ({id, at, app:'앱', title:'제목', body:'내용'});
  const list = [one('a', '2026-12-30T00:00:00Z'), one('b', '2026-12-30T02:00:00+00:00'), one('c', '2026-12-30T01:00:00Z'), one('d', '2026-12-30T03:00:00Z')];
  assert.deepEqual(unpressed(list, [{item_id:'c'}], new Set(['d'])).map(({id}) => id), ['b', 'a']);
  assert.deepEqual(unpressed([], [], new Set()), []);
});
