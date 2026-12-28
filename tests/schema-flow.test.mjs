import test from 'node:test';
import assert from 'node:assert/strict';
import { downstream, flowGraph, flowSteps, readFlow, upstream } from '../admin/features/schema/flow-logic.js';
import { layoutFlow, rowOrder } from '../admin/features/schema/flow-layout.js';

// 지어낸 구조. 이름은 아무 뜻이 없다.
const table = (id, view = false) => ({id, schema:id.split('.')[0], name:id.split('.')[1], view});
const tables = [table('raw.milk'), table('raw.egg'), table('raw.bell'), table('mid.batter'), table('mid.oven'), table('mid.mixed', true), table('mid.sour', true), table('top.cake'), table('top.slice'), table('top.left', true), table('top.lonely')];
const flows = [
  ['농장', 'store.box/milk'], ['store.box/milk', 'raw.milk'], ['농장', 'raw.egg'], ['초인종', 'raw.bell'], ['raw.bell', '화면'],
  ['raw.milk', 'mid.mixed'], ['raw.egg', 'mid.mixed'], ['mid.mixed', 'mid.batter'],
  ['mid.batter', 'mid.oven'], ['mid.oven', 'mid.batter'], // 서로가 서로의 재료
  ['mid.oven', 'top.bake()'], ['mid.batter', 'top.bake()'], ['top.bake()', 'top.cake'], ['raw.milk', 'top.cake'],
  ['top.cake', 'top.slice'], ['top.cake', 'top.left'], ['raw.egg', 'mid.sour'],
  ['먼 곳', 'old.thing'], ['old.thing', '옛 화면'],
];
const flow = readFlow(tables, flows);

test('함수·저장소·다른 스키마는 건너뛰고 앞뒤를 바로 잇는다', () => {
  assert.deepEqual([...flow.back.get('raw.milk')], ['농장']);
  assert.deepEqual([...flow.back.get('top.cake')].sort(), ['mid.batter', 'mid.oven', 'raw.milk']);
  assert.ok(!flow.next.has('먼 곳') && !flow.back.has('옛 화면'), '이 화면의 표와 상관없는 바깥은 뺀다');
});

test('순환이 있어도 원천과 끝까지 따라간다', () => {
  assert.deepEqual([...upstream(flow, 'top.cake')].sort(), ['mid.batter', 'mid.mixed', 'mid.oven', 'raw.egg', 'raw.milk', '농장']);
  assert.ok(downstream(flow, 'mid.oven').has('mid.batter') && !downstream(flow, 'mid.oven').has('mid.oven'));
});

test('표 하나의 흐름은 원천부터 쓰는 곳까지, 먼 곳의 중간 뷰는 뺀다', () => {
  assert.deepEqual(flowSteps(flow, 'top.cake').map(step => [step.label, [...step.names].sort()]), [
    ['원천', ['농장']], ['거치는 테이블', ['raw.egg']], ['재료', ['mid.batter', 'mid.oven', 'raw.milk']], ['', ['top.cake']], ['쓰는 곳', ['top.left', 'top.slice']]]);
  assert.ok(flowSteps(flow, 'mid.batter').find(step => step.label === '재료').names.includes('mid.mixed'), '바로 앞은 뷰도 보인다');
  assert.deepEqual(flowSteps(flow, 'top.lonely'), []);
});

test('그림은 서로의 재료를 한 상자에 묶고, 길로 보이는 선은 빼고, 돌지 않는다', () => {
  const {boxes, arrows} = flowGraph(flow);
  const names = new Map(boxes.map(box => [box.id, [...box.names].sort().join()]));
  const lines = arrows.map(({from, to}) => names.get(from) + ' > ' + names.get(to));
  assert.ok(lines.includes('mid.batter,mid.oven > top.cake'));
  assert.ok(!lines.some(line => line.includes('raw.milk') && line.endsWith('> top.cake')));
  assert.ok(!boxes.some(box => box.names.includes('mid.mixed')), '중간 뷰는 그림에 없다');
  assert.ok(boxes.some(box => box.names.includes('mid.sour')), '아무 데도 안 넘기는 뷰는 있다');
  assert.ok(boxes.some(box => box.names.join() === 'raw.egg,raw.milk') === false, '앞뒤가 다르면 묶지 않는다');
  const place = new Map(rowOrder(boxes, arrows).map((box, i) => [box.id, i]));
  for (const {from, to} of arrows) assert.ok(place.get(from) < place.get(to));
});

for (const width of [886, 600, 333]) {
  test(`폭 ${width}: 재료가 위, 칸은 겹치지 않고 화살표는 남의 상자를 지나지 않는다`, () => {
    const plan = layoutFlow(flowGraph(flow), tables, width);
    const at = new Map(plan.boxes.map(box => [box.id, box]));
    assert.ok(plan.width <= width);
    for (const [i, a] of plan.boxes.entries()) {
      for (const cell of a.cells) assert.ok(cell.y + cell.h <= a.h + .1 && cell.x + cell.w <= a.w);
      for (const b of plan.boxes.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
    }
    for (const {from, to, points} of plan.edges) {
      assert.ok(at.get(from).y < at.get(to).y);
      for (let i = 1; i < points.length; i++) for (const box of plan.boxes) {
        const [x1, x2] = [points[i - 1][0], points[i][0]].sort((a, b) => a - b), [y1, y2] = [points[i - 1][1], points[i][1]].sort((a, b) => a - b);
        assert.ok(x2 <= box.x + .6 || x1 >= box.x + box.w - .6 || y2 <= box.y + .6 || y1 >= box.y + box.h - .6, `${from}→${to} × ${box.names}`);
      }
    }
  });
}
