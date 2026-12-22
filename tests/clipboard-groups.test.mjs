import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryOf, groupByCategory, uncategorized } from '../admin/features/clipboard/clipboard-data.js';

const categories = [{key:'note', name:'메모'}, {key:'c_1', name:'업무'}, {key:'link', name:'링크'}];
const row = (id, category) => ({id, insight: category === undefined ? null : {category}});

test('분류 전이 맨 위, 그다음 만든 순서, 빈 묶음은 없다', () => {
  const groups = groupByCategory([row(1, 'link'), row(2), row(3, 'note'), row(4, 'link')], categories);
  assert.deepEqual(groups.map(g => [g.name, g.rows.map(r => r.id)]),
    [[uncategorized, [2]], ['메모', [3]], ['링크', [1, 4]]]);
});

test('지운 분류의 항목은 분류 전으로 모인다', () => {
  const groups = groupByCategory([row(1, 'personal_value'), row(2, null), row(3, 'c_1')], categories);
  assert.deepEqual(groups.map(g => [g.name, g.rows.map(r => r.id)]), [[uncategorized, [1, 2]], ['업무', [3]]]);
  assert.equal(categoryOf(row(1, 'personal_value'), categories), null);
  assert.equal(categoryOf(row(3, 'c_1'), categories).name, '업무');
});
