import assert from 'node:assert/strict';
import {test} from 'node:test';
import {connect, groupByProduct, kstDay, lineFacts, linesOf, matches, money, platformChoices, productFacts, productTab, sortByTime, thingFacts, thingPrice, thingTab} from '../admin/features/items/items-logic.js';

// 모두 지어낸 자료.
const line = (id, product, more = {}) => ({id, product, platform:'coupang', order_no:id.split('-')[0], ordered_at:'2026-01-01T00:00:00Z', name:'지어낸 ' + product,
  option:null, quantity:1, amount:1000, currency:'KRW', seller:null, status:'구매확정', delivered_at:null, received_by:'주문 내역', ...more});
const data = () => connect({
  products:[{id:'cup', name:'컵', kind:'남는 물건'}, {id:'key', name:'스위치', kind:'남는 물건'}, {id:'rope', name:'줄', kind:'남는 물건'},
    {id:'snack', name:'과자', kind:null}, {id:'movie', name:'영화', kind:'물건 아님'}],
  lines:[line('1-1', 'cup', {quantity:2, option:'흰색', delivered_at:'2026-01-03T00:00:00Z'}), line('2-1', 'cup', {ordered_at:'2026-03-01T00:00:00Z', option:'검정', name:'지어낸 cup 새 이름'}),
    line('1-2', 'key', {quantity:2, name:'지어낸 스위치 35개입'}), line('3-1', 'rope', {platform:'taobao', currency:'CNY', amount:30, received_by:'주문 파일'}),
    line('4-1', 'snack', {quantity:3, amount:4500}), line('5-1', 'movie', {platform:'cgv'})],
  things:[
    {id:'1-1#1', product:'cup', ownership:null, marked_at:null, price:10000, price_class:'비품', lines:[{id:'1-1', unit:1, of:2}]},
    {id:'1-1#2', product:'cup', ownership:'있음', marked_at:'2026-02-01T00:00:00Z', price:10000, price_class:'비품', lines:[{id:'1-1', unit:2, of:2}]},
    {id:'2-1#1', product:'cup', ownership:null, marked_at:null, price:null, price_class:null, lines:[{id:'2-1', unit:1, of:1}]},
    {id:'1-2#1', product:'key', ownership:'없음', marked_at:'2026-02-01T00:00:00Z', price:500, price_class:'비품', bought:70, lines:[{id:'1-2', unit:1, of:1}]},
    {id:'3-1#1', product:'rope', ownership:null, marked_at:null, price:6300, price_class:'비품', lines:[{id:'3-1', unit:1, of:1}]},
  ],
});
const fact = (facts, name) => facts.find(([k]) => k === name)?.[1];

test('물건마다 제품과 산 기록이 이어진다', () => {
  const {things, products} = data();
  assert.equal(things[0].product.name, '컵');
  assert.equal(things[0].lines[0].name, '지어낸 cup');
  assert.deepEqual(products.find(p => p.id === 'cup').lines.map(l => l.id), ['2-1', '1-1'], '최근 것이 앞');
  const unit = n => ({id:'1-1#' + n, price:1, lines:[{id:'1-1', unit:n, of:3}]});
  assert.deepEqual(connect({lines:[line('1-1', 'cup')], things:[unit(3), unit(1), unit(2)]}).things.map(t => t.lines[0].unit), [1, 2, 3], '한 번에 산 것은 첫째부터');
});

test('소유가 비면 후보, 구분을 모르는 제품도 후보, 물건이 아니면 인식하지 않음', () => {
  const {things, products} = data();
  assert.deepEqual(Object.fromEntries(things.map(t => [t.id, thingTab(t)])), {'1-1#1':'pending', '1-1#2':'have', '2-1#1':'pending', '1-2#1':'gone', '3-1#1':'pending'});
  assert.deepEqual(products.map(productTab), [null, null, null, 'pending', 'ignored']);
  things[1].product.kind = '소모품';
  assert.equal(thingTab(things[1]), null, '소모품이 되면 그 제품의 물건은 목록에서 빠진다');
  things[1].product.kind = null;
  assert.equal(thingTab(things[0]), null, '구분을 모르면 제품 카드 하나만 묻는다');
  assert.equal(thingTab(things[1]), 'have', '이미 소유를 정한 것은 그대로 보인다');
  assert.equal(productTab({kind:null, lines:[]}), null);
  assert.equal(thingTab({ownership:null, product:{kind:null, lines:[]}}), 'pending', '산 기록 없이 등록한 물건은 제품 카드가 없으니 물건 카드로 묻는다');
});

test('같은 제품의 후보는 한 묶음', () => {
  const pending = data().things.filter(t => thingTab(t) === 'pending');
  const groups = groupByProduct(pending);
  assert.deepEqual(groups.map(g => g.map(t => t.id)), [['1-1#1', '2-1#1'], ['3-1#1']]);
  const facts = thingFacts(groups[0]);
  assert.equal(fact(facts, '수량'), '2개');
  assert.equal(fact(facts, '주문한 날'), '2026-01-01 ~ 2026-03-01 · 2번');
  assert.equal(fact(facts, '받은 날'), '2026-01-03');
  assert.equal(fact(facts, '금액'), '확인된 것만 10,000원');
  assert.equal(fact(facts, '옵션'), '흰색 · 검정');
});

test('여러 개를 산 것은 몇 번째인지, 묶음 하나로 본 것은 산 수량을 보인다', () => {
  const {things} = data();
  assert.equal(fact(thingFacts([things[1]]), '수량'), '2개 중 2번째');
  assert.equal(fact(thingFacts([things[2]]), '수량'), '70개');
  assert.equal(thingPrice(things[2]), 35000);
  assert.equal(thingPrice(things[1]), 10000);
  assert.equal(fact(thingFacts([things[2]]), '금액'), '약 35,000원');
  assert.equal(fact(thingFacts([things[2], {...things[2], id:'x'}]), '수량'), '140개', '묶음끼리는 든 개수를 더한다');
  assert.equal(fact(thingFacts([things[4]]), '수량'), '');
  assert.equal(fact(thingFacts([things[4]]), '금액'), '약 6,300원', '어림 환율');
  assert.equal(fact(thingFacts([things[3]]), '금액'), '', '모르는 값은 0원으로 적지 않는다');
  assert.equal(linesOf(things.slice(0, 2)).length, 1, '같은 산 기록은 한 번만');
});

test('구분을 고르는 제품 카드는 산 기록을 그대로 더한다', () => {
  const snack = data().products.find(p => p.id === 'snack');
  assert.equal(fact(productFacts(snack), '수량'), '3개');
  assert.equal(fact(productFacts(snack, [{}, {}, {}, {bought:12}]), '수량'), '15개', '물건이 있으면 물건으로 센다');
  assert.equal(fact(productFacts(snack), '금액'), '4,500원');
  assert.equal(fact(productFacts({lines:[line('1-1', 'x', {amount:null}), line('2-1', 'x')]}), '금액'), '확인된 것만 1,000원');
  assert.equal(fact(productFacts({lines:[line('1-1', 'x', {currency:'USD'}), line('2-1', 'x')]}), '금액'), '');
});

test('산 기록 한 줄의 내용', () => {
  assert.deepEqual(lineFacts(line('3-1', 'rope', {platform:'taobao', currency:'CNY', amount:30.5, received_by:'주문 파일', quantity:2, option:' '})), [
    ['받은 곳', '타오바오 주문 파일'], ['상품명', '지어낸 rope'], ['주문한 날', '2026-01-01'], ['수량', '2'], ['금액', '¥30.5'], ['상태', '구매확정'], ['주문 번호', '3']]);
});

test('찾기와 출처 필터', () => {
  const {things, products} = data();
  const cup = products[0];
  assert.ok(matches('컵', cup.lines, '흰색 쿠팡'), '이전에 산 옵션과 쇼핑몰 이름도 찾는다');
  assert.ok(!matches('컵', cup.lines, '빨강'));
  assert.ok(!matches('컵', cup.lines, '', 'taobao'));
  assert.ok(matches('줄', things[4].lines, 'TAOBAO', 'taobao'));
  assert.deepEqual(platformChoices(products.flatMap(p => p.lines)), [['coupang', '쿠팡'], ['taobao', '타오바오'], ['cgv', 'CGV']].sort((a, b) => a[0] === 'coupang' ? -1 : b[0] === 'coupang' ? 1 : a[1].localeCompare(b[1], 'ko')));
});

test('빈 자료와 산 기록이 없는 물건', () => {
  assert.deepEqual(connect({}), {products:[], things:[]});
  const {things:[alone]} = connect({products:[{id:'gift', name:'받은 것', kind:null}], things:[{id:'input-2', product:'gift', ownership:'있음', marked_at:null, price:null, price_class:null, lines:[]}]});
  assert.equal(alone.product.name, '받은 것');
  assert.equal(thingTab(alone), 'have');
  assert.ok(thingFacts([alone]).every(([, v]) => v === ''));
});

test('money and KST day', () => {
  assert.equal(money(45400, 'KRW'), '45,400원');
  assert.equal(money(30.5, 'CNY'), '¥30.5');
  assert.equal(money(null), '');
  assert.equal(money(0), '0원');
  assert.equal(kstDay('2026-12-20T15:00:00Z'), '2026-12-21');
});

test('sort by time, newest or oldest, no date last', () => {
  const list = [{id:'a', at:'2026-01-02T00:00:00Z'}, {id:'b', at:null}, {id:'c', at:'2026-03-01T00:00:00Z'}, {id:'d', at:'2025-12-31T00:00:00Z'}];
  assert.deepEqual(sortByTime(list, x => x.at).map(x => x.id), ['c', 'a', 'd', 'b']);
  assert.deepEqual(sortByTime(list, x => x.at, 'oldest').map(x => x.id), ['d', 'a', 'c', 'b']);
});
