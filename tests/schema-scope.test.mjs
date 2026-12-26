import test from 'node:test';
import assert from 'node:assert/strict';
import { flowGraph, readFlow, scopeFlow } from '../admin/features/schema/flow-logic.js';
import { layoutFlow } from '../admin/features/schema/flow-layout.js';
import { planErd, schemaOrder, scopeLinks } from '../admin/features/schema/scope.js';

// 지어낸 구조. 이름은 아무 뜻이 없다.
const table = (id, view = false) => ({id, schema:id.split('.')[0], name:id.split('.')[1], view, key:['id'], columns:['id', 'other_id', 'more_id'].map(name => ({name}))});
const tables = ['a_top.cake', 'z_raw.milk', 'z_raw.egg', 'z_raw.salt', 'm_mid.batter', 'm_mid.oven', 'n_alone.log', 'n_alone.day'].map(id => table(id)).concat(table('v_show.left', true), table('v_show.right', true));
const link = (from, to, rule = false) => ({from, to, fromColumns:['other_id'], toColumns:['id'], rule, one:false});
const data = {tables, links:[link('m_mid.oven', 'm_mid.batter'), link('a_top.cake', 'm_mid.batter', true), link('a_top.cake', 'z_raw.egg'), link('n_alone.log', 'n_alone.log')]};
const flow = readFlow(tables, [['농장', 'z_raw.milk'], ['z_raw.milk', 'm_mid.batter'], ['z_raw.egg', 'm_mid.batter'], ['m_mid.batter', 'z_raw.egg'], ['m_mid.batter', 'a_top.cake'], ['a_top.cake', 'v_show.left'], ['v_show.left', 'v_show.right'], ['v_show.right', '화면']]);

test('스키마는 재료가 앞에 오고, 상관없는 무리는 뒤에 온다', () => {
  assert.deepEqual(schemaOrder(tables, flow), ['z_raw', 'm_mid', 'a_top', 'v_show', 'n_alone']);
  assert.deepEqual(schemaOrder(tables.filter(table => /^[az]/.test(table.schema)), readFlow([], [])), ['z_raw', 'a_top'], '흐름이 없으면 표가 많은 차례');
});

test('스키마 하나의 이어짐에는 다른 스키마의 표가 이름만 남는다', () => {
  const near = scopeLinks(data, 'm_mid');
  assert.deepEqual(near.links.map(link => link.from), ['m_mid.oven', 'a_top.cake']);
  assert.deepEqual(near.tables.map(table => [table.id, Boolean(table.other), table.columns.length]), [['a_top.cake', true, 0], ['m_mid.batter', false, 3], ['m_mid.oven', false, 3]]);
  assert.deepEqual(scopeLinks(data, 'v_show'), {links:[], tables:[]});
});

test('스키마 하나의 흐름은 바로 앞뒤까지만, 뷰뿐인 스키마는 뷰도 그린다', () => {
  assert.deepEqual(new Set(scopeFlow(flow, tables, 'a_top').drawn.flat()), new Set(['m_mid.batter', 'a_top.cake', '화면']));
  const show = scopeFlow(flow, tables, 'v_show');
  assert.deepEqual(new Set(show.drawn.flat()), new Set(['a_top.cake', 'v_show.left', 'v_show.right', '화면']));
  assert.deepEqual(['v_show.left', 'a_top.cake', '화면'].map(show.kind), ['own', 'other', 'outside']);
  for (const box of flowGraph(scopeFlow(flow, tables, 'm_mid')).boxes) assert.ok(box.names.length === 1 || new Set(box.names.map(name => name.split('.')[0])).size > 1, '서로의 재료가 아니면 다른 스키마와 묶지 않는다');
});

// 표가 많고 여러 단계로 이어진 스키마
const many = Array.from({length:30}, (_, i) => table('big.some_long_table_' + i));
const chain = many.slice(1).map((one, i) => link(one.id, many[Math.floor(i / 2.2)].id));
for (const width of [1100, 886, 640, 333]) {
  test(`폭 ${width}: 표가 많아도 옆으로 넘치지 않고 칸이 겹치지 않는다`, () => {
    const erd = planErd(scopeLinks({tables:many, links:[...chain, link(many[3].id, many[3].id)]}, 'big'), width);
    const drawn = layoutFlow(flowGraph(scopeFlow(readFlow(many, chain.map(({from, to}) => [to, from])), many, 'big')), many, width);
    assert.equal(erd.nodes.length, 30);
    for (const [plan, boxes] of [[erd, erd.nodes], [drawn, drawn.boxes]]) {
      assert.ok(plan.width <= width, plan.width + '');
      for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
    }
    assert.ok(erd.edges.every(edge => edge.link.from && edge.link.to));
  });
}
