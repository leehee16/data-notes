import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {categoryIndex, categoryRows, jamo, searchCategories} from '../admin/features/purchases/category-search.js';

const rows = [['fb', '식품/음료/담배', 'Food'], ['fb-1', '음료', 'Beverages'], ['fb-1-3', '커피', 'Coffee'], ['fb-1-3-1', '커피 원두/분쇄 커피', 'Coffee Beans'], ['hg', '가정/원예 용품', 'Home'], ['hg-1', '컵/잔', 'Cups'], ['hg-2', '커버', 'Covers']];
const index = categoryIndex(rows, [{category:'my-2', name:'핸드 드립', parent:'fb-1-3'}]);

test('치는 중의 한글도 맞는다', () => {
  assert.equal(jamo('컾'), 'ㅋㅓㅍ');
  for (const typed of ['ㅋ', '커', '컾', '커피', '커 피']) assert.ok(searchCategories(index, typed).includes('fb-1-3'), typed);
  assert.ok(searchCategories(index, '커ㅍ').includes('fb-1-3'));
  assert.ok(!searchCategories(index, '커ㅍ').includes('hg-2'));
  const k = searchCategories(categoryIndex([...rows, ['gc', '기프트 카드', 'Gift Cards']]), 'ㅋ');
  assert.ok(k.indexOf('fb-1-3') < k.indexOf('gc')); // 맨 위층이라도 가운데에 ㅋ이 있으면 ㅋ으로 시작하는 이름 뒤다
  assert.deepEqual(searchCategories(index, '피커'), []);
});

test('똑같이 들어 있는 것이 치는 중으로만 맞는 것보다 먼저다', () => {
  assert.deepEqual(searchCategories(index, '컵'), ['hg-1', 'hg-2']);
  assert.equal(searchCategories(index, '커피')[0], 'fb-1-3');
  assert.equal(searchCategories(index, 'coffee')[0], 'fb-1-3');
});

test('마지막 층만 찾으면 위 갈래의 이름이 맞는 것도 나온다', () => {
  assert.deepEqual(searchCategories(index, '커피', {leaf:true}), ['fb-1-3-1', 'my-2']);
  assert.deepEqual(categoryRows(index, ['my-2']).map(row => [row.category, row.parent, row.leaf]), [['my-2', 'fb-1-3', true], ['fb-1-3', 'fb-1', false], ['fb-1', 'fb', false], ['fb', null, false]]);
});

test('같이 배포하는 표준 분류 파일은 위 갈래가 모두 있다', async () => {
  const all = JSON.parse(await readFile(new URL('../admin/features/purchases/category-index.json', import.meta.url), 'utf8'));
  const keys = new Set(all.map(([key]) => key));
  assert.equal(keys.size, all.length);
  assert.ok(all.length > 14000);
  assert.deepEqual(all.filter(([key, name]) => !name || key.startsWith('my-') || key.includes('-') && !keys.has(key.slice(0, key.lastIndexOf('-')))), []);
});

test('직접 만든 것의 층은 parent를 따라 센다. 얕은 층이 먼저 온다', () => {
  const index = categoryIndex([['se', '서비스', 'Services'], ['se-1', '여가', ''], ['se-1-1', '상영 공간', '']], [{category:'my-1', name:'상영관', parent:'se-1'}, {category:'my-2', name:'상영실', parent:'my-1'}]);
  assert.deepEqual(['my-1', 'my-2'].map(key => index.nodes.get(key).depth), [3, 4]);
  assert.deepEqual(searchCategories(index, '상영'), ['my-1', 'se-1-1', 'my-2']);
});
