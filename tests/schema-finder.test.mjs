import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, columnOf, everything, find, joinPath, meanings, neighbors, tableOf } from '../admin/features/schema/column-index.js';
import { readRange, readTop, valuesQuery } from '../admin/features/schema/column-values.js';
import { readFlow } from '../admin/features/schema/flow-logic.js';
import { insertInto, tablesIn, usesColumn } from '../admin/features/schema/query-insert.js';

// 지어낸 빵집. 이름은 아무 뜻이 없다.
const table = (id, key, columns, more = {}) => ({id, schema:id.split('.')[0], name:id.split('.')[1], view:false, note:'', key, ...more,
  columns:columns.map(([name, type = 'text', note = '']) => ({name, type, note}))});
const link = (from, to, columns, one = false, theirs = columns) => ({from, to, fromColumns:columns, toColumns:theirs, rule:false, one});
const shop = [
  table('raw.receipt', ['receipt_no'], [['receipt_no'], ['body', 'text', '영수증 글']]),
  table('mid.sale', ['sale_id'], [['sale_id'], ['sold_at', 'timestamp with time zone', '판매한 시각'], ['state', 'text', 'done = 끝남, open = 아직']]),
  table('mid.sale_line', ['sale_id', 'line_no'], [['sale_id'], ['line_no', 'integer'], ['price', 'numeric', '판매한 값'], ['bread_id']]),
  table('top.bread', ['bread_id'], [['bread_id'], ['bread_name', 'text', '빵 이름'], ['kind', 'text', 'sweet = 단 빵, salty = 짠 빵(식사용)'], ['fresh', 'boolean']]),
  table('top.piece', ['piece_id'], [['piece_id'], ['sale_id'], ['line_no', 'integer']]), // 두 개를 사면 두 줄
  table('top.sale_state', [], [['sale_id'], ['sold_at', 'timestamp with time zone']], {view:true}),
  table('alone.memo', ['memo_id'], [['memo_id'], ['words', 'text', '적은 말']]),
];
const links = [link('mid.sale_line', 'mid.sale', ['sale_id']), link('mid.sale_line', 'top.bread', ['bread_id']), link('top.piece', 'mid.sale_line', ['sale_id', 'line_no'])];
const flow = readFlow(shop, [['raw.receipt', 'mid.sale'], ['raw.receipt', 'mid.sale_line'], ['mid.sale_line', 'top.bread'], ['mid.sale_line', 'top.piece'], ['mid.sale', 'top.sale_state']]);
const notes = [
  table('blog.posts', ['id'], [['id', 'uuid'], ['title', 'text', '글 제목']]),
  table('public.blog_posts', [], [['id', 'uuid'], ['title', 'text', '글 제목']], {view:true}),
];
const index = buildIndex([{key:'shop', tables:shop, links, flow}, {key:'notes', tables:notes, links:[], flow:readFlow(notes, [])}]);
const ids = list => list.map(column => (column.table ? column.table.id + '.' : '') + (column.name && column.table ? column.name : column.id));

test('이름과 설명으로 찾고, 옛 이름으로 다시 보여 주는 뷰는 한 번만 나온다', () => {
  assert.equal(ids(find(index, '빵 이름').columns)[0], 'top.bread.bread_name');
  assert.deepEqual(ids(find(index, '제목').columns), ['blog.posts.title']);
  assert.deepEqual(ids(find(index, 'bread').tables), ['top.bread']);
  assert.deepEqual(find(index, '없는 말'), {columns:[], tables:[]});
  assert.equal(everything(index).tables[0].schema, 'top', '결과 스키마가 앞에 온다');
});

test('설명이 없는 뷰의 칼럼은 재료 테이블의 설명을 보인다', () => {
  const column = columnOf(index, 'shop', 'top.sale_state', 'sold_at');
  assert.deepEqual([column.note, column.from], ['판매한 시각', 'mid.sale']);
});

test('쿼리에 든 테이블과 가까운 칼럼이 앞에 온다', () => {
  assert.equal(ids(find(index, '판매한', {project:'shop', ids:['mid.sale_line']}).columns)[0], 'mid.sale_line.price');
  assert.equal(ids(find(index, '판매한', {project:'shop', ids:['mid.sale']}).columns)[0], 'mid.sale.sold_at');
  assert.deepEqual(neighbors(index, 'shop', ['mid.sale']).map(({table, many}) => [table.id, many]), [['mid.sale_line', true], ['top.sale_state', false]]);
});

test('잇는 길: 기본 키를 그대로 가진 뷰도 잇고, 길이 없으면 알린다', () => {
  assert.deepEqual(joinPath(index, 'shop', ['top.bread', 'mid.sale']).steps.map(step => step.to), ['mid.sale_line', 'mid.sale']);
  assert.deepEqual(joinPath(index, 'shop', ['mid.sale', 'top.sale_state']).steps.map(step => step.to), ['top.sale_state']);
  assert.deepEqual(joinPath(index, 'shop', ['mid.sale', 'alone.memo']).apart, ['alone.memo']);
});

test('설명에 적힌 값의 뜻', () => {
  assert.deepEqual(meanings('sweet = 단 빵, salty = 짠 빵(식사용)'), [['sweet', '단 빵'], ['salty', '짠 빵(식사용)']]);
  assert.deepEqual(meanings('sale_id = shop-no'), []);
});

// |는 커서 자리, 둘이면 고른 곳
function put(query, name, value, project = 'shop') {
  const from = query.indexOf('|') < 0 ? query.length : query.indexOf('|'), last = query.lastIndexOf('|'), to = last > from ? last - 1 : from;
  const [schema, base, column] = name.split('.'), found = tableOf(index, project, schema + '.' + base);
  const made = insertInto(index, query.replaceAll('|', ''), [from, to], {table:found, ...(column && {column:columnOf(index, project, found.id, column)}), ...(value !== undefined && {value})});
  return made.stop ? 'stop ' + made.stop : made.sql.slice(0, made.at) + '|' + made.sql.slice(made.at);
}
const JOIN = 'join mid.sale_line sl on sl.bread_id = b.bread_id';

test('빈 쿼리에 넣으면 쿼리 하나가 써진다', () => {
  assert.equal(put('', 'top.bread.kind'), 'select b.kind|\nfrom top.bread b\nlimit 100');
  assert.equal(put('', 'top.bread.kind', 'sweet'), "select *|\nfrom top.bread b\nwhere b.kind = 'sweet'\nlimit 100");
  assert.equal(put('', 'top.bread'), 'select *|\nfrom top.bread b\nlimit 100');
  assert.equal(put('', 'blog.posts.title', undefined, 'notes'), 'select p.title|\nfrom blog.posts p\nlimit 100');
});

test('칼럼은 커서 자리에 들어가고, 없는 테이블은 join으로 이어진다', () => {
  assert.equal(put('select *|\nfrom top.bread b\nlimit 100', 'mid.sale_line.price'), `select sl.price|\nfrom top.bread b\n${JOIN}\nlimit 100`);
  assert.equal(put("select sum(|) as 값\nfrom top.bread b\nwhere b.kind = 'sweet'", 'mid.sale_line.price'), `select sum(sl.price|) as 값\nfrom top.bread b\n${JOIN}\nwhere b.kind = 'sweet'`);
  assert.equal(put('select b.bread|_name, b.fresh from top.bread b', 'top.bread.kind'), 'select b.bread_name, b.kind|, b.fresh from top.bread b', '낱말 가운데면 그 칸 뒤로');
  assert.equal(put('select b.fresh,| b.kind from top.bread b', 'top.bread.bread_name'), 'select b.fresh, b.bread_name|, b.kind from top.bread b');
  assert.equal(put('select |b.fresh| from top.bread b', 'top.bread.kind'), 'select b.kind| from top.bread b', '고른 글자는 바뀐다');
  assert.equal(put('select b.kind, count(*) from top.bread b group by b.kind|', 'top.bread.fresh'), 'select b.kind, count(*) from top.bread b group by b.kind, b.fresh|');
  assert.equal(put("select * from top.bread b where b.kind = 'sweet'|", 'top.bread.fresh'), "select * from top.bread b where b.kind = 'sweet' and b.fresh|");
  assert.equal(put('select b.kind from top.bread b limit 100|', 'top.bread.fresh'), 'select b.kind, b.fresh| from top.bread b limit 100', 'limit 뒤면 select 끝으로');
  assert.equal(put('select |', 'top.bread.kind'), 'select b.kind|\nfrom top.bread b ');
});

test('하위 쿼리 안이면 그 안만 고친다', () => {
  assert.equal(put('select * from top.bread b where b.bread_id in (select | from mid.sale_line x)', 'mid.sale.sold_at'),
    'select * from top.bread b where b.bread_id in (select s.sold_at| from mid.sale_line x\njoin mid.sale s on s.sale_id = x.sale_id)');
});

test('값은 where로 가고, 같은 칼럼의 값을 또 넣으면 in이 된다', () => {
  assert.equal(put('select b.kind| from top.bread b order by 1', 'top.bread.kind', 'sweet'), "select b.kind| from top.bread b\nwhere b.kind = 'sweet' order by 1");
  assert.equal(put("select b.kind| from top.bread b where b.kind = 'sweet'", 'top.bread.kind', 'salty'), "select b.kind| from top.bread b where b.kind in ('sweet', 'salty')");
  assert.equal(put("select b.kind| from top.bread b where b.kind in ('sweet', 'salty')", 'top.bread.kind', "'빵"), "select b.kind| from top.bread b where b.kind in ('sweet', 'salty', '''빵')");
  assert.equal(put("select b.kind| from top.bread b where b.kind = 'a' or b.kind = 'b'", 'top.bread.fresh', 'true'), "select b.kind| from top.bread b where (b.kind = 'a' or b.kind = 'b') and b.fresh = true");
  assert.equal(put('select b.kind| from top.bread b', 'top.bread.kind', null), 'select b.kind| from top.bread b\nwhere b.kind is null');
  assert.equal(put('select * from top.bread b where b.kind = |', 'top.bread.kind', 'sweet'), "select * from top.bread b where b.kind = 'sweet'|");
  assert.equal(put("select b.kind| from top.bread b where b.kind = 'sweet'", 'top.bread.kind', 'sweet'), 'stop has');
});

test('넣을 수 없으면 쿼리를 그대로 둔다', () => {
  assert.equal(put('select b.kind| from top.bread b', 'blog.posts.title', undefined, 'notes'), 'stop project');
  assert.equal(put('select b.kind| from top.bread b', 'alone.memo.words'), 'stop apart');
  assert.equal(put('select b.kind| from top.bread b', 'top.bread'), 'stop has');
});

test('쿼리에 든 테이블과 칼럼을 읽는다', () => {
  assert.deepEqual(tablesIn('select 1 from a.one\nwhere x join b.two as t on true left join c.three using (id)'), [{id:'a.one', alias:'a.one'}, {id:'b.two', alias:'t'}, {id:'c.three', alias:'c.three'}]);
  assert.equal(usesColumn('select sum(sl.price) from mid.sale_line sl', 'mid.sale_line', 'price'), true);
  assert.equal(usesColumn('select sl.price_sum from mid.sale_line sl', 'mid.sale_line', 'price'), false);
});

test('들어 있는 값: 날짜와 소수는 처음과 끝, 나머지는 많은 순서', () => {
  const sale = tableOf(index, 'shop', 'mid.sale'), column = name => sale.columns.find(one => one.name === name);
  assert.deepEqual(valuesQuery(sale, column('sold_at')), {kind:'range', sql:'select min(sold_at), max(sold_at), count(*) from mid.sale'});
  assert.match(valuesQuery(sale, column('state')).sql, /^select left\(state::text, 201\), count\(\*\).* from mid\.sale group by 1 order by 2 desc, 1 limit 20$/);
  assert.deepEqual(readRange({rows:[['2026-01-01 09:00', '2026-02-01 09:00', '12']]}), {from:'2026-01-01 09:00', to:'2026-02-01 09:00', total:12});
  assert.deepEqual(readTop({rows:[['done', '7', '9', '2'], [null, '2', '9', '2']]}), {total:9, different:2, top:[{value:'done', count:7, cut:false}, {value:null, count:2, cut:false}]});
  assert.equal(readTop({rows:[['가'.repeat(201), '1', '1', '1']]}).top[0].cut, true);
  assert.deepEqual(readTop({rows:[]}), {total:0, different:0, top:[]});
});
