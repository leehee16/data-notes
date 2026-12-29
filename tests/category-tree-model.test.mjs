import test from 'node:test';
import assert from 'node:assert/strict';
import {categoryTree} from '../admin/features/purchases/category-tree.js';
import {buildTree, sameName, treeRows} from '../admin/features/purchases/category-tree-model.js';

const categories = categoryTree();
categories.take([['se', null, '서비스', false], ['se-4', 'se', '여가', false], ['se-4-1', 'se-4', '공연', true], ['my-2', 'se-4', '내 것', true]].map(([category, parent, name_ko, leaf]) => ({category, parent, name_ko, leaf})));
const bought = (name, category) => ({name, category, lines:[{recognized:true}]});

test('카테고리 나무: 담긴 프로덕트와 직접 만든 빈 카테고리를 위 갈래와 함께 세운다', () => {
  const built = buildTree({categories, products:[bought('표', 'se-4-1'), bought('또 표', 'se-4-1'), {name:'제외', category:'se-4-1', lines:[{recognized:false}]}], custom:[{category:'my-2', name:'내 것', parent:'se-4'}]});
  assert.deepEqual(built.roots, ['se']);
  assert.equal(built.nodes.get('se').count, 2);
  assert.equal(built.nodes.get('my-2').count, 0);
  assert.deepEqual(treeRows(built, new Set()).map(row => row.node.key), ['se']);
  assert.deepEqual(treeRows(built, new Set(['se', 'se-4'])).map(row => [row.node.key, row.depth]), [['se', 0], ['se-4', 1], ['my-2', 2], ['se-4-1', 2]].sort((a, b) => a[1] - b[1] || categories.order(a[0], b[0])));
});
test('이름은 빈칸과 대소문자를 빼고 견준다', () => {
  assert.ok(sameName('영화 표', '영화표'));
  assert.ok(!sameName('영화', '공연'));
});
