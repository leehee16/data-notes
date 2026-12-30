import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesWords, searchWords } from '../admin/search.js';
import { categoryKeys, rowsInAll } from '../admin/features/clipboard/clipboard-data.js';

test('띄어 쓴 단어가 모두 있으면 찾는다(값이 달라도 된다)', () => {
  const texts = ['원두 그라인더', null, '주방'];
  assert.ok(matchesWords(texts, searchWords('  주방 원두 ')));
  assert.ok(!matchesWords(texts, searchWords('원두 거실')));
  assert.ok(matchesWords(texts, searchWords('')));
  assert.ok(matchesWords(['ＡＢＣ'], searchWords('abc')));
  // 띄어쓰기가 달라도 찾는다. 서로 다른 값에 걸친 낱말은 찾지 않는다.
  assert.ok(matchesWords(['아이패드 프로'], searchWords('아이패드프로')));
  assert.ok(matchesWords(['커피필터'], searchWords('커피 필터')));
  assert.ok(!matchesWords(['아이패드', '프로'], searchWords('아이패드프로')));
});

test('클립보드 검색: 분류 이름으로도 찾고, 모든 단어에 걸린 줄만 최신순으로', () => {
  const categories = [{key:'c_1', name:'계정 정보'}, {key:'c_2', name:'링크'}];
  assert.deepEqual(categoryKeys('계정', categories), ['c_1']);
  assert.deepEqual(categoryKeys('없음', categories), []);
  const row = (id, created_at) => ({id, created_at});
  const rows = rowsInAll([[row('a', '1'), row('b', '3'), row('a', '1'), row('c', '2')], [row('c', '2'), row('a', '1')]], 'created_at');
  assert.deepEqual(rows.map(r => r.id), ['c', 'a']);
  assert.deepEqual(rowsInAll([], 'created_at'), []);
});
