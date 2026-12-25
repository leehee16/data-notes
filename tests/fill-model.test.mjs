import assert from 'node:assert/strict';
import {test} from 'node:test';
import {applyChange, askWith, connect, decided, freeThing, isOpen, isUnder, queue} from '../admin/features/fill/fill-model.js';

// 모두 지어낸 자료.
const thing = (id, product, line, more = {}) => ({id, product, line, unit:line ? Number(id.split('#')[1]) : null, ownership:null, by:null, bought:null, left:null, ...more});
const data = () => connect({
  products:[{id:'1-1', name:'컵', kind:'남는 물건', kind_by:'규칙', parent:null}, {id:'2-1', name:'건전지', kind:'소모품', kind_by:'직접', parent:'1-1'}, {id:'3-1', name:'머그', kind:null, kind_by:null, parent:'2-1'},
    {id:'input-1', name:'받은 것', kind:null, kind_by:null, parent:null}, {id:'5-1', name:'예약', kind:'물건 아님', kind_by:'규칙', parent:null}],
  lines:[{id:'1-1', product:'1-1', at:'2026-01-01T00:00:00Z'}, {id:'4-1', product:'1-1', at:'2026-03-01T00:00:00Z'}, {id:'2-1', product:'2-1', at:'2026-02-01T00:00:00Z'}, {id:'3-1', product:'3-1', at:'2026-02-02T00:00:00Z'}],
  things:[thing('1-1#10', '1-1', '1-1'), thing('1-1#2', '1-1', '1-1'), thing('4-1#1', '1-1', '4-1'), thing('2-1#1', '2-1', '2-1', {ownership:'없음', by:'규칙'}), thing('3-1#1', '3-1', '3-1'), thing('input-2', 'input-1', null)],
  answers:[{a:'1-1', b:'2-1', answer:'다름', product_a:'1-1', product_b:'2-1', name_a:'컵', name_b:'건전지'}], asks:[['1-1', '3-1'], ['1-1', '5-1']],
});
const names = list => list.map(p => p.name);

test('프로덕트마다 산 기록은 최근 것부터, 물건은 첫째부터 붙는다', () => {
  const {productById} = data(), cup = productById.get('1-1');
  assert.deepEqual(cup.lines.map(l => l.id), ['4-1', '1-1']);
  assert.deepEqual(cup.lines[1].things.map(t => t.id), ['1-1#2', '1-1#10']);
  assert.equal(productById.get('2-1').parent, cup);
  assert.equal(cup.answers.length, 1);
});

test('정할 것은 등록한 것, 최근에 산 것부터이고 나중에를 누른 것은 누른 차례로 맨 뒤', () => {
  const d = data();
  assert.deepEqual(names(queue(d)), ['받은 것', '컵', '머그']);
  assert.deepEqual(names(queue(d, ['1-1', 'input-1'])), ['머그', '컵', '받은 것']);
  assert.deepEqual(names(decided(d, '없음')), ['건전지'], '소모품은 안 적어도 없음');
  assert.deepEqual(names(decided(d, '있음')), []);
  assert.deepEqual(names(queue(connect({products:[], lines:[], things:[], answers:[], asks:[]}))), []);
});

test('물건이 없는 상대와는 같은 상품인지 묻지 않는다', () => {
  const d = data();
  assert.equal(d.asks.length, 1);
  assert.equal(askWith(d, d.productById.get('3-1')).name, '컵');
  assert.equal(askWith(d, d.productById.get('2-1')), null);
});

test('바뀐 줄을 화면의 물건에 옮기면 적은 값이 먼저고, 지운 줄은 규칙으로 돌아간다', () => {
  const d = data(), [battery] = d.productById.get('2-1').things, [cup] = d.productById.get('1-1').lines[1].things;
  applyChange(d, {before:{}, after:{thing:[{thing_id:'2-1#1', ownership:'있음', remaining_count:3}, {thing_id:'1-1#2', ownership:'없음', remaining_count:null}]}});
  assert.deepEqual([battery.ownership, battery.by, battery.left, cup.ownership, cup.by], ['있음', '직접', 3, '없음', '직접']);
  assert.ok(isOpen(cup.product), '나머지가 비어 있으면 아직 정할 것');
  assert.equal(freeThing(cup.line).id, '1-1#10', '아직 직접 안 적은 것부터');
  applyChange(d, {before:{thing:[{thing_id:'2-1#1'}, {thing_id:'1-1#2'}]}, after:{}});
  assert.deepEqual([battery.ownership, battery.by, battery.left, cup.ownership, cup.by], ['없음', '규칙', null, null, null]);
});

test('자기를 거쳐 올라가는 것은 상위로 고를 수 없다', () => {
  const {productById} = data(), cup = productById.get('1-1');
  assert.ok(isUnder(cup, cup)); assert.ok(isUnder(productById.get('3-1'), cup)); assert.ok(!isUnder(productById.get('input-1'), cup));
});
