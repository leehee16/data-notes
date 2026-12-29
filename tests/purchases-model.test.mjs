import test from 'node:test';
import assert from 'node:assert/strict';
import {byDay, canSplit, changeRows, connect, countByCategory, extraText, hasParcel, ordersOf, originText, otherProducts, ownedCount, pages, paymentText, pickedBy, place, sections, sellerText, setCategory, setItemCount, setKind, setReceived, thingsOf, methodText, moneyText, orderLines, orderMoney, stateText, sameTag, tabOf, tagNumber, tagNumbers, tagOrder, wholeOrders} from '../admin/shared/purchase/purchases-model.js';

const line = (order_id, line_no, product, at, more) => ({order_id, line_no, product, name:product, option:null, at, platform:'coupang', quantity:1, item_count:1, recognized:true, delivered:true, ...more});
const state = () => ({
  products:[{id:'a', name:'책상', kind:null, kind_by:null}, {id:'b', name:'식빵', kind:'consumable', kind_by:'input'}, {id:'c', name:'컵', kind:'durable', kind_by:'rule'}],
  lines:[line('1', 1, 'b', '2026-12-01'), line('2', 1, 'a', '2026-12-03'), line('2', 2, 'c', '2026-12-03', {quantity:2}), line('3', 1, 'c', '2026-11-01', {recognized:false, name:'컵 300ml'})],
  things:[{id:'2-1#1', order_id:'2', line_no:1, unit:1, owned:null, owned_by:null}, {id:'2-2#2', order_id:'2', line_no:2, unit:2, owned:false, owned_by:'input'}, {id:'2-2#1', order_id:'2', line_no:2, unit:1, owned:true, owned_by:'rule'}],
});
const ids = groups => groups.flat().map(l => l.id);

test('목록은 검토 대기, 내 구매(배지), 제외로 나뉜다', () => {
  const now = state();
  now.lines[2].confirmed = true;
  const data = connect(now), kept = place(data), tab = key => ids(sections(data, kept, key).shown);
  assert.deepEqual([tab('waiting'), tab('mine'), tab('out')], [['2-1', '1-1'], ['2-2'], ['3-1']]);
  assert.deepEqual(sections(data, kept, 'waiting').counts, {waiting:2, mine:1, out:1});
  assert.deepEqual(data.lineById.get('2-2').things.map(t => t.unit), [1, 2]);
  assert.equal(ownedCount(data.lineById.get('2-2')), 1);
});

test('검색 중에는 찾은 줄만 보이고 탭의 수도 찾은 수', () => {
  const data = connect(state()), found = sections(data, place(data), 'waiting', line => line.product.id === 'c');
  assert.deepEqual(ids(found.shown), ['2-2']);
  assert.deepEqual(found.counts, {waiting:1, mine:0, out:1});
});

test('내구재로 고르면 도착한 것은 소유가 켜지고, 직접 답한 소유는 그대로다', () => {
  const data = connect(state()), kept = place(data), desk = data.lineById.get('2-1');
  setKind(desk.product, 'durable');
  assert.equal(desk.things[0].owned, true);
  setKind(desk.product, 'consumable');
  assert.deepEqual([desk.things[0].owned, desk.things[0].owned_by], [false, 'rule']); // 소모품은 무소유로 시작한다
  desk.delivered = false;
  setKind(desk.product, 'durable');
  assert.equal(desk.things[0].owned, null);
  setKind(data.productById.get('c'), 'durable');
  assert.deepEqual(data.lineById.get('2-2').things.map(t => t.owned), [true, false]);
  assert.deepEqual([...place(data, kept).asked], ['2-1']); // 답한 뒤에도 고쳐 누를 수 있다
});

test('인식을 누른 줄은 탭을 바꿀 때까지 제자리에 있고, 수는 바로 바뀐다', () => {
  const data = connect(state()), kept = place(data), bread = data.lineById.get('1-1');
  kept.stay.set(bread.id, tabOf(bread));
  bread.recognized = false;
  const shown = sections(data, kept, 'waiting');
  assert.deepEqual([ids(shown.shown), shown.counts.waiting, shown.counts.out], [['2-1', '2-2', '1-1'], 2, 2]);
  assert.deepEqual(ids(sections(data, place(data), 'out').shown), ['1-1', '3-1']);
});

test('인식한 줄에 이름과 옵션이 다른 것이 섞였을 때만 나눌 수 있고, 바꿀 프로덕트는 인식한 것에서 찾는다', () => {
  const data = connect(state());
  assert.equal(canSplit(data.lineById.get('2-2')), false); // 다른 이름은 제외한 줄뿐
  data.lineById.get('3-1').recognized = true;
  assert.equal(canSplit(data.lineById.get('2-2')), true);
  assert.equal(canSplit(data.lineById.get('1-1')), false);
  assert.deepEqual(otherProducts(data, data.productById.get('a'), '컵').map(p => p.id), ['c']);
});

test('쪽은 주문을 가르지 않는다', () => {
  assert.deepEqual(pages([[1, 2], [3], [4, 5, 6], [7]], 3).map(p => p.flat().length), [3, 3, 1]);
  assert.deepEqual(pages([], 3), []);
});

test('직접 고른 카테고리가 먼저이고, 지우면 에이전트의 것이나 임시 값으로 돌아간다', () => {
  const cup = {base_category:'household', base_by:'어떤 에이전트', input_category:null, category:'household'};
  assert.equal(pickedBy(cup), '어떤 에이전트');
  setCategory(cup, 'kitchen');
  assert.deepEqual([cup.category, cup.base_category, pickedBy(cup)], ['kitchen', 'household', null]);
  setCategory(cup, 'household'); // 에이전트와 같은 것도 직접 고른 것이다
  assert.deepEqual([cup.category, pickedBy(cup)], ['household', null]);
  setCategory(cup, null);
  assert.deepEqual([cup.category, pickedBy(cup)], ['household', '어떤 에이전트']);
  assert.equal(pickedBy({category:'household', input_category:null, base_by:null}), null);
});

test('바꾼 기록은 화면의 말로 보이고, 한 번에 끈 주문은 한 줄이다', () => {
  const at = '2026-12-27T01:00:00Z', off = {at, field:'recognized', before:'true', after:'false'};
  const rows = changeRows([{...off, name:'컵'}, {...off, name:'식빵'}, {at, name:'책상', field:'name', before:'원목 책상 1200', after:'책상'},
    {at, name:'책상', field:'category', before:null, after:'furniture'}, {at, name:null, field:'remaining_count', before:null, after:'3'}, {at, name:'컵', field:'kind', before:'consumable', after:null}, {at, name:'컵', field:'answer', before:null, after:'same', compared:'머그컵'}, {at, name:'컵', field:'confirmed', before:'false', after:'true'}, {at, name:'컵', field:'memo', before:'선물', after:null}], key => ({furniture:'가구·인테리어'})[key] ?? '');
  assert.deepEqual(rows.map(r => [r.name, r.count, r.label, r.before, r.after]), [
    ['컵', 2, '인식', '켬', '끔'], ['책상', 1, '이름', '원목 책상 1200', '책상'], ['책상', 1, '카테고리', '', '가구·인테리어'], ['등록했던 물건', 1, '남은 것', '', '3개'],
    ['컵', 1, '구분', '소모품', '처음 값'], ['컵', 1, '묶음', '', '같은 프로덕트 · 머그컵'], ['컵', 1, '배지', '뗌', '붙임'], ['컵', 1, '메모', '선물', '비움'],
  ]);
});

test('받으면 내구재는 소유가 켜지고 소모품은 무소유다. 돌리면 다시 오는 중이다', () => {
  const data = connect(state()), desk = data.lineById.get('2-1'), bread = data.lineById.get('1-1');
  setKind(desk.product, 'durable');
  assert.equal(hasParcel(desk), false); // 가게 기록으로 도착한 것
  setReceived(desk, false);
  assert.deepEqual([hasParcel(desk), desk.received, desk.things[0].owned], [true, null, null]);
  setReceived(desk, true);
  assert.deepEqual([hasParcel(desk), desk.received, desk.things[0].owned], [true, true, true]);
  bread.things = [{id:'1-1#1', owned:null, owned_by:null}];
  setReceived(bread, true);
  assert.equal(bread.things[0].owned, false);
  setKind(desk.product, 'service');
  assert.equal(hasParcel(desk), false);
});

test('프로덕트에 이어진 주문은 인식한 줄이고, 물건은 구분을 정한 뒤에 산 순서대로 모인다', () => {
  const sent = state();
  sent.things.push({id:'input-1', order_id:null, line_no:null, unit:null, product:'c', owned:true, owned_by:'input'});
  const data = connect(sent), cup = data.productById.get('c'), desk = data.productById.get('a');
  assert.deepEqual(ids([ordersOf(cup)]), ['2-2']);
  assert.deepEqual(thingsOf(cup).map(x => [x.thing.id, x.line?.id ?? null, x.number]), [['2-2#1', '2-2', 1], ['2-2#2', '2-2', 2], ['input-1', null, null]]);
  assert.deepEqual(thingsOf(desk), []);
  setKind(desk, 'durable');
  assert.deepEqual(thingsOf(desk).map(x => [x.thing.id, x.number]), [['2-1#1', null]]);
  setKind(desk, 'service');
  assert.deepEqual([ordersOf(desk).length, thingsOf(desk).length], [1, 0]);
});

test('주문마다 결제수단과 기록이 온 곳, 줄마다 판매자를 아는 것만 보인다', () => {
  const pay = (method, status = '승인') => ({method, status});
  assert.equal(paymentText({payments:[pay('삼성카드'), pay('쿠팡캐시'), pay('삼성카드')]}), '삼성카드 + 쿠팡캐시');
  assert.equal(paymentText({payments:[pay('삼성카드', '취소'), pay('토스'), pay(null)]}), '토스');
  assert.equal(paymentText({payments:[pay('삼성카드', '취소')]}), '삼성카드');
  assert.equal(methodText(pay(null)), '결제수단 정보 없음');
  assert.equal(originText({origins:['coupang_export', 'naver_mail']}), '쿠팡 주문내역 파일, 네이버 메일');
  assert.deepEqual([paymentText(null), originText(null)], ['', '']);
  assert.deepEqual([{platform:'cgv', seller:'CGV 천안펜타포트'}, {platform:'coupang', seller:'쿠팡(주)'}, {platform:'aliexpress', seller:null}].map(sellerText), ['CGV 천안펜타포트', '', '']);
  assert.deepEqual(['delivered', 'partially_canceled', null].map(status => stateText({status, recorded:status, received:false})), ['배송완료', '부분취소', '']);
  // 직접 받았다고 누른 것은 기록의 상태와 나란히. 그 뒤에 기록도 도착했으면 기록만
  assert.equal(stateText({status:'delivered', recorded:'shipping', received:true}), '배송중 · 직접 받음');
  assert.equal(stateText({status:'delivered', recorded:'delivered', received:true}), '배송완료');
  assert.equal(stateText({status:'returned', recorded:'delivered', received:true}), '반품');
});

test('산 날이 같은 주문은 한 날짜 아래에 모은다(한국 시간)', () => {
  const at = value => [{at:value}];
  const days = byDay([at('2026-12-06T14:59:00Z'), at('2026-12-05T15:00:00Z'), at('2026-12-05T14:59:00Z')]);
  assert.deepEqual(days.map(({day, orders}) => [day, orders.length]), [['2026-12-06', 2], ['2026-12-05', 1]]);
});

test('프로덕트 이름 아래에는 이름에 없는 것만 보인다', () => {
  const extra = (product, name, option = null) => extraText({name, option, product:{name:product}});
  assert.equal(extra('원두커피', '원두커피, 홀빈, 500g, 1개'), '홀빈, 500g, 1개');
  assert.equal(extra('매트 / 회색', '매트, 회색, 110x200cm'), '110x200cm');
  assert.equal(extra('의자', '의자', '검정'), '검정');
  assert.equal(extra('의자 / 검정', '의자', '검정'), '');
  assert.equal(extra('내가 바꾼 이름', '의자, 1개', '검정'), '의자, 1개 / 검정');
});

test('카테고리마다 세기: 인식한 줄이 있는 프로덕트만, 카테고리가 빈 것은 뺀다', () => {
  const product = (id, category, kind = 'consumable') => ({id, name:id, category, kind}), line = (id, on = true) => ({order_id:id, line_no:1, product:id, recognized:on});
  const data = connect({products:[product('컵', 'kitchen'), product('접시', 'kitchen'), product('식빵', 'food'), product('구독', 'service', 'service'), product('새것', null)],
    lines:[line('컵'), line('접시'), line('식빵', false), line('구독'), line('새것')], things:[]});
  assert.deepEqual([...countByCategory(data)], [['kitchen', 2], ['service', 1]]);
});

test('물건은 프로덕트명을 따라가고 별칭만 따로 가진다', () => {
  const data = connect({products:[{id:'p', name:'잔', kind:'durable'}], lines:[{order_id:'o', line_no:1, product:'p', name:'잔', at:null, recognized:true}],
    things:[{id:'o-1#1', order_id:'o', line_no:1, unit:1}, {id:'o-1#2', order_id:'o', line_no:1, unit:2}, {id:'input-1', order_id:null, product:'p', unit:1}]}, new Map([['o-1#2', '손님용'], ['input-1', '선물']]));
  assert.deepEqual(['o-1#1', 'o-1#2', 'input-1'].map(id => data.thingById.get(id).alias), [null, '손님용', '선물']);
  assert.equal(changeRows([{at:'2026-12-28T10:00:00Z', name:'잔', field:'alias', before:null, after:'손님용'}])[0].label, '별칭');
});

const bought = (order_id, line_no, product, more) => ({order_id, line_no, product, name:product + line_no, at:'2026-12-0' + order_id + 'T01:00:00Z', recognized:true, quantity:1, ...more});
test('주문 탭은 프로덕트가 든 주문을 통째로 준다', () => {
  const data = connect({products:['a', 'b'].map(id => ({id, name:id, kind:'durable'})), things:[],
    lines:[bought('1', 1, 'a'), bought('2', 2, 'b', {recognized:false}), bought('2', 1, 'a', {amount:14990}), bought('3', 1, 'b')],
    orders:[{order_id:'2', total:36660, discount:3810, shipping_fee:0, currency:'KRW', lines:[1, 2, 3].map(line_no => ({line_no, name:'줄' + line_no, amount:line_no * 1000, status:line_no === 3 ? 'canceled' : 'delivered'}))}]});
  const orders = wholeOrders(data, data.productById.get('a').lines);
  assert.deepEqual(orders.map(lines => lines.map(line => line.id)), [['2-1', '2-2'], ['1-1']]);
  assert.deepEqual(orderMoney(orders[0][0].order), [['할인', '−3,810원'], ['배송비', '0원'], ['총액', '36,660원']]);
  assert.deepEqual(orderMoney({total:42.5, discount:null, shipping_fee:null, currency:'CNY'}).map(([name]) => name), ['총액']);
  // 주문서의 줄은 취소한 것까지 모두, 답할 줄이 있으면 이어서
  assert.deepEqual(orderLines(data, orders[0]).map(one => [one.name, one.amount, one.line?.id ?? null]), [['줄1', 1000, '2-1'], ['줄2', 2000, '2-2'], ['줄3', 3000, null]]);
  assert.deepEqual(orderLines(data, orders[1]).map(one => [one.name, one.line.id]), [['a1', '1-1']]);
  assert.equal(moneyText(orders[0][0].amount), '14,990원');
  assert.equal(moneyText(orders[1][0].amount), '');
});
test('태그는 붙인 번호가 지금 든 프로덕트를 따라간다', () => {
  const lines = [bought('1', 1, 'x'), bought('2', 1, 'x')], tags = [{name:'커피', numbers:['1-1']}, {name:'선물', numbers:['2-1']}];
  const at = products => connect({products:[...new Set(products)].map(id => ({id, name:id, kind:'durable'})), things:[], lines:lines.map((line, i) => ({...line, product:products[i]}))});
  const on = (data, id) => tags.filter(tag => tagNumbers(data, data.productById.get(id), tag).length).map(tag => tag.name);
  const apart = at(['1-1', '2-1']), together = at(['1-1', '1-1']);
  assert.deepEqual([on(apart, '1-1'), on(apart, '2-1'), on(together, '1-1')], [['커피'], ['선물'], ['커피', '선물']]);
  assert.deepEqual(tagOrder(apart, apart.productById.get('2-1'), [...tags, {name:'자전거', numbers:['1-1', '2-1']}]), ['자전거', '선물', '커피']);
  assert.equal(tagNumber(together, together.productById.get('1-1')), '1-1');
  const cancelled = at(['0-1', '0-1']); // 프로덕트의 번호가 취소된 주문
  assert.equal(tagNumber(cancelled, cancelled.productById.get('0-1')), '1-1');
  assert.equal(sameTag('Coffee', ' ｃｏｆｆｅｅ'), true);
  assert.deepEqual(changeRows([{at:'2026-12-28T10:00:00Z', name:'잔', field:'tag', before:'커피', after:null}]).map(row => [row.label, row.before, row.after]), [['태그', '커피', '뺌']]);
});

test('직접 적은 수는 저장 전에도 물건 줄에 보인다. 11개부터는 묶음 하나이고, 있다고 직접 적은 것은 남는다', () => {
  const data = connect(state()), desk = data.lineById.get('2-1');
  setItemCount(data, desk, 4);
  assert.deepEqual([desk.item_count_by, desk.things.map(t => t.unit), desk.things.map(t => t.id).slice(1)], ['input', [1, 2, 3, 4], ['2-1#2', '2-1#3', '2-1#4']]);
  assert.equal(data.thingById.get('2-1#3').product, 'a');
  Object.assign(desk.things[3], {owned:true, owned_by:'input'});
  setItemCount(data, desk, 2);
  assert.deepEqual([desk.things.map(t => t.unit), data.thingById.has('2-1#3')], [[1, 2, 4], false]);
  Object.assign(desk.things[2], {owned:false});
  setItemCount(data, desk, 12);
  assert.deepEqual([desk.things.map(t => t.unit), desk.things[0].bought], [[1], 12]);
});
