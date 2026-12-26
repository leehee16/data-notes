import test from 'node:test';
import assert from 'node:assert/strict';
import {canSplit, connect, otherProducts, ownedCount, pages, place, sections, setKind} from '../admin/features/purchases/purchases-model.js';

const line = (order_id, line_no, product, at, more) => ({order_id, line_no, product, name:product, option:null, at, platform:'coupang', quantity:1, item_count:1, recognized:true, delivered:true, ...more});
const state = () => ({
  products:[{id:'a', name:'책상', kind:null, kind_by:null}, {id:'b', name:'식빵', kind:'consumable', kind_by:'input'}, {id:'c', name:'컵', kind:'durable', kind_by:'rule'}],
  lines:[line('1', 1, 'b', '2026-12-01'), line('2', 1, 'a', '2026-12-03'), line('2', 2, 'c', '2026-12-03', {quantity:2}), line('3', 1, 'c', '2026-11-01', {recognized:false, name:'컵 300ml'})],
  things:[{id:'2-1#1', order_id:'2', line_no:1, unit:1, owned:null, owned_by:null}, {id:'2-2#2', order_id:'2', line_no:2, unit:2, owned:false, owned_by:'input'}, {id:'2-2#1', order_id:'2', line_no:2, unit:1, owned:true, owned_by:'rule'}],
});
const ids = groups => groups.flat().map(l => l.id);

test('구분을 모르는 것이 있는 주문만 고를 것에 있고, 뺀 것은 목록에 없다', () => {
  const data = connect(state()), shown = sections(data, place(data));
  assert.deepEqual([ids(shown.todo), ids(shown.rest), shown.count, ids([shown.out])], [['2-1', '2-2'], ['1-1'], 1, ['3-1']]);
  assert.deepEqual(data.lineById.get('2-2').things.map(t => t.unit), [1, 2]);
  assert.equal(ownedCount(data.lineById.get('2-2')), 1);
});

test('내구재로 고르면 도착한 것은 소유가 켜지고, 직접 답한 소유는 그대로다', () => {
  const data = connect(state()), kept = place(data), desk = data.lineById.get('2-1');
  setKind(desk.product, 'durable');
  assert.equal(desk.things[0].owned, true);
  setKind(desk.product, 'consumable');
  assert.equal(desk.things[0].owned, null);
  desk.delivered = false;
  setKind(desk.product, 'durable');
  assert.equal(desk.things[0].owned, null);
  setKind(data.productById.get('c'), 'durable');
  assert.deepEqual(data.lineById.get('2-2').things.map(t => t.owned), [true, false]);
  // 답한 줄은 새로 읽을 때까지 제자리에 있다
  const after = sections(data, kept);
  assert.deepEqual([ids(after.todo), after.count], [['2-1', '2-2'], 0]);
});

test('화면에서 뺀 줄은 제자리에 남고, 되돌린 줄은 목록에 돌아온다', () => {
  const data = connect(state()), kept = place(data), next = state();
  next.lines[0].recognized = false; next.lines[3].recognized = true;
  const now = connect(next), shown = sections(now, place(now, kept));
  assert.deepEqual([ids(shown.rest), ids([shown.out])], [['1-1', '3-1'], ['1-1']]);
});

test('인식한 줄에 이름과 옵션이 다른 것이 섞였을 때만 나눌 수 있고, 바꿀 프로덕트는 인식한 것에서 찾는다', () => {
  const data = connect(state());
  assert.equal(canSplit(data.lineById.get('2-2')), false); // 다른 이름은 뺀 줄뿐
  data.lineById.get('3-1').recognized = true;
  assert.equal(canSplit(data.lineById.get('2-2')), true);
  assert.equal(canSplit(data.lineById.get('1-1')), false);
  assert.deepEqual(otherProducts(data, data.productById.get('a'), '컵').map(p => p.id), ['c']);
});

test('쪽은 주문을 가르지 않는다', () => {
  assert.deepEqual(pages([[1, 2], [3], [4, 5, 6], [7]], 3).map(p => p.flat().length), [3, 3, 1]);
  assert.deepEqual(pages([], 3), []);
});
