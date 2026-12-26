import test from 'node:test';
import assert from 'node:assert/strict';
import { keyColumns, layoutErd, linkedTables, nameLines } from '../admin/features/schema/erd-layout.js';

// 지어낸 구조. 이름은 아무 뜻이 없다.
const table = (name, key, ...others) => ({id:'zoo.' + name, schema:'zoo', name, key, columns:[...key, ...others].map(name => ({name}))});
const link = (from, to, columns, more) => ({from:'zoo.' + from, to:'zoo.' + to, fromColumns:columns, toColumns:columns, rule:false, one:false, ...more});
const tables = [
  table('cage', ['cage_id']), table('animal', ['animal_id'], 'cage_id', 'food_id', 'name'), table('food', ['food_id']),
  table('meal', ['animal_id', 'meal_no'], 'cage_id'), table('meal_photo_of_the_day', ['animal_id', 'meal_no']),
  table('keeper', ['keeper_id'], 'boss_id'), table('night', ['night_id'], 'day_id'), table('day', ['day_id'], 'night_id'), table('alone', ['x_id']),
];
const links = [
  link('animal', 'cage', ['cage_id']), link('animal', 'food', ['food_id']), link('meal', 'animal', ['animal_id']), link('meal', 'cage', ['cage_id']),
  link('meal_photo_of_the_day', 'meal', ['animal_id', 'meal_no'], {rule:true, one:true}),
  {...link('keeper', 'keeper', ['boss_id']), toColumns:['keeper_id']},
  link('night', 'day', ['day_id']), link('day', 'night', ['night_id']),
];
const numbers = d => [...d.matchAll(/-?[\d.]+,-?[\d.]+/g)].map(m => m[0].split(',').map(Number));

for (const width of [900, 337]) {
  test(`폭 ${width}: 칸은 겹치지 않고, 선은 남의 칸을 지나지 않는다`, () => {
    const plan = layoutErd(tables, links, width);
    assert.equal(plan.compact, width < 560);
    assert.equal(plan.nodes.length, 8);
    assert.equal(plan.edges.length, links.length);
    for (const [i, a] of plan.nodes.entries()) for (const b of plan.nodes.slice(i + 1)) {
      assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} ${b.id}`);
    }
    for (const {link, d} of plan.edges) {
      const points = numbers(d);
      for (let i = 1; i < points.length; i++) for (const box of plan.nodes) {
        const [x1, x2] = [points[i - 1][0], points[i][0]].sort((a, b) => a - b), [y1, y2] = [points[i - 1][1], points[i][1]].sort((a, b) => a - b);
        assert.ok(x2 <= box.x + .6 || x1 >= box.x + box.w - .6 || y2 <= box.y || y1 >= box.y + box.h, `${link.from}→${link.to} × ${box.id}`);
      }
    }
    for (const box of plan.nodes) assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.w <= plan.width && box.y + box.h <= plan.height + 1, box.id);
  });
}

test('가리켜지는 표가 가리키는 표보다 왼쪽에 온다', () => {
  const at = new Map(layoutErd(tables, links, 900).nodes.map(node => [node.id, node.x]));
  for (const name of ['animal', 'meal', 'meal_photo_of_the_day']) for (const one of links.filter(link => link.from === 'zoo.' + name)) assert.ok(at.get(one.to) < at.get(one.from));
});

test('같은 구조는 늘 같은 그림이 된다', () => {
  assert.deepEqual(layoutErd(tables, links, 900).edges.map(edge => edge.d), layoutErd(tables, links, 900).edges.map(edge => edge.d));
});

test('이어진 표만 놓고, 칸에는 키와 이어짐에 쓰인 칼럼만 적는다', () => {
  assert.ok(!linkedTables(tables, links).some(table => table.name === 'alone'));
  assert.deepEqual(keyColumns(tables[1], links), [{name:'animal_id', pk:true, fk:false}, {name:'cage_id', pk:false, fk:true}, {name:'food_id', pk:false, fk:true}]);
  assert.deepEqual(keyColumns(tables[4], links).map(column => column.fk), [false, false], '칼럼 이름으로 이은 것은 외래 키가 아니다');
  assert.deepEqual(layoutErd(tables, [], 900).nodes, []);
});

test('이름은 밑줄 뒤에서 나눈다', () => {
  assert.deepEqual(nameLines('meal_photo_of_day', 11), ['meal_photo_', 'of_day']);
  assert.deepEqual(nameLines('abcdefghijklm', 5), ['abcde', 'fghij', 'klm']);
});
