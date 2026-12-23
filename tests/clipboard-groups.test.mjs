import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryOf, categoryTabs, rowsIn, uncategorized } from '../admin/features/clipboard/clipboard-data.js';

const categories = [{key:'note', name:'메모'}, {key:'c_1', name:'업무'}, {key:'link', name:'링크'}];
const row = (id, category) => ({id, insight: category === undefined ? null : {category}});
const rows = [row(1, 'link'), row(2), row(3, 'note'), row(4, 'link')];

test('전체, 분류 전, 만든 순서의 분류와 개수. 빈 분류도 보인다', () => {
  assert.deepEqual(categoryTabs(rows, categories).map(t => [t.name, t.count]),
    [['전체', 4], [uncategorized, 1], ['메모', 1], ['업무', 0], ['링크', 2]]);
});

test('분류 전은 항목이 없으면 빠지고, 고른 상태면 남는다', () => {
  const filed = [row(1, 'link')];
  assert.ok(!categoryTabs(filed, categories).some(t => t.key === ''));
  assert.equal(categoryTabs(filed, categories, '').find(t => t.key === '').count, 0);
});

test('고른 분류의 항목만, 지운 분류는 분류 전', () => {
  const mixed = [row(1, 'personal_value'), row(2, null), row(3, 'c_1')];
  assert.deepEqual(rowsIn(mixed, categories, null).map(r => r.id), [1, 2, 3]);
  assert.deepEqual(rowsIn(mixed, categories, '').map(r => r.id), [1, 2]);
  assert.deepEqual(rowsIn(mixed, categories, 'c_1').map(r => r.id), [3]);
  assert.equal(categoryOf(row(1, 'personal_value'), categories), null);
});
