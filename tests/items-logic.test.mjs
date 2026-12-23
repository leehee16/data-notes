import assert from 'node:assert/strict';
import {test} from 'node:test';
import {defaultKind, groupCandidates, kstDay, matches, money} from '../admin/features/items/items-logic.js';

const rows = [
  {id:'a', source:'coupang_api', platform:'coupang', product_key:'coupang:1', product_key_basis:'platform_ref', product_name:'원두 1kg', product_detail:'홀빈', ordered_at:'2026-01-01T00:00:00Z', line_amount:23400, currency:'KRW', delivered_at:'2026-01-02T00:00:00Z', times_bought:3},
  {id:'b', source:'coupang_api', platform:'coupang', product_key:'coupang:1', product_key_basis:'platform_ref', product_name:'원두 1kg', ordered_at:'2026-03-01T00:00:00Z', line_amount:22000, currency:'KRW', delivered_at:null, times_bought:3},
  {id:'c', source:'taobao', platform:'taobao', product_key:'name:케이스', product_key_basis:'name_match', product_name:'케이스', ordered_at:'2026-02-01T00:00:00Z', line_amount:30.5, currency:'CNY'},
  {id:'d', source:'mail_order', platform:'aladin', product_key:null, product_name:'책', ordered_at:null, line_amount:100},
];

test('same product key makes one group, newest first', () => {
  const g = groupCandidates(rows);
  assert.equal(g.length, 3);
  assert.equal(g[0].key, 'coupang:1');
  assert.deepEqual(g[0].ids, ['b', 'a']);
  assert.equal(g[0].total, 45400);
  assert.equal(g[0].delivered, false);
  assert.equal(g[0].lastDay, '2026-03-01');
  assert.equal(g[2].key, 'row:d');
});

test('kind default and search', () => {
  const [coffee, case_] = groupCandidates(rows);
  assert.equal(defaultKind(coffee), 'consumable');
  assert.equal(defaultKind(case_), 'durable');
  assert.ok(matches(coffee, '원두', 'all'));
  assert.ok(!matches(coffee, '원두', 'taobao'));
  assert.ok(matches(case_, 'TAOBAO', 'taobao'));
});

test('money and KST day', () => {
  assert.equal(money(45400, 'KRW'), '45,400원');
  assert.equal(money(30.5, 'CNY'), '¥30.5');
  assert.equal(money(null), '');
  assert.equal(kstDay('2026-12-20T15:00:00Z'), '2026-12-21');
});

test('product enrichment: title, kind hint, search and category filter', async () => {
  const {CATEGORIES, categoryLine, itemMatches, splitList} = await import('../admin/features/items/items-logic.js');
  const product = {name:'杜克RS2棘轮螺丝刀', short_name:'라쳇 드라이버', aliases:['Duke RS2'], category:'공구', subcategory:'수공구', tags:['드라이버'], kind_hint:'durable'};
  const [g] = groupCandidates([rows[2]], key => key === 'name:케이스' ? product : null);
  assert.equal(g.title, '라쳇 드라이버');
  assert.equal(g.name, '케이스');
  assert.equal(defaultKind(g), 'durable');
  assert.ok(matches(g, 'duke', 'all', '공구'));
  assert.ok(matches(g, '드라이버', 'all'));
  assert.ok(!matches(g, '', 'all', '식품'));
  assert.equal(categoryLine(product), '공구 › 수공구');
  assert.deepEqual(splitList(' a, b ,a,\nc,,'), ['a', 'b', 'c']);
  assert.ok(CATEGORIES.includes('도서·음반') && CATEGORIES.includes('담배'));
  assert.ok(itemMatches({name:'x', tags:['작업실']}, product, '작업실'));
  assert.ok(itemMatches({name:'x'}, product, 'rs2', '공구'));
  assert.ok(!itemMatches({name:'x'}, product, '', '식품'));
  const [plain] = groupCandidates([rows[0], rows[1]]);
  assert.equal(plain.title, '원두 1kg');
  assert.equal(defaultKind(plain), 'consumable');
});

test('have or gone with a free-text reason, and split count', async () => {
  const {haveOf, splitCount, itemMatches, HAVE} = await import('../admin/features/items/items-logic.js');
  assert.deepEqual(HAVE.map(h => h[1]), ['소유함', '소유하지 않음']);
  assert.equal(haveOf({have:true}), 'have');
  assert.equal(haveOf({have:false}), 'gone');
  assert.ok(itemMatches({name:'티셔츠', have:false, gone_reason:'동생 선물'}, null, '선물', 'all', 'gone'));
  assert.ok(!itemMatches({name:'티셔츠', have:false}, null, '', 'all', 'have'));
  assert.ok(itemMatches({name:'즉석밥', have:true, kind:'food'}, null, '', 'all', 'consumable'));
  assert.ok(itemMatches({name:'휴지', have:true, kind:'consumable'}, null, '', 'all', 'consumable'));
  assert.ok(!itemMatches({name:'즉석밥', have:true, kind:'food'}, null, '', 'all', 'have'));
  assert.ok(itemMatches({name:'즉석밥', have:false, kind:'food'}, null, '', 'all', 'gone'));
  assert.equal(splitCount(2), 2);
  assert.equal(splitCount(10), 10);
  assert.equal(splitCount(11), 0);
  assert.equal(splitCount(1), 0);
  assert.equal(splitCount(2.5), 0);
  const [coffee] = groupCandidates([rows[0], rows[1]]);
  assert.equal(coffee.qty, 2);
});

test('research helpers', async () => {
  const {latestResearch, warrantyUntil, safeUrl} = await import('../admin/features/items/items-logic.js');
  const m = latestResearch([
    {product_id:'p1', requested_at:'2026-12-01T00:00:00Z', status:'done'},
    {product_id:'p1', requested_at:'2026-12-10T00:00:00Z', status:'requested'},
    {product_id:'p2', requested_at:'2026-12-05T00:00:00Z', status:'done'},
  ]);
  assert.equal(m.get('p1').status, 'requested');
  assert.equal(m.size, 2);
  assert.equal(warrantyUntil('2026-06-21T15:30:00Z', 12), '2027-06-22');
  assert.equal(warrantyUntil('2026-01-31T00:00:00Z', 1), '2026-02-28');
  assert.equal(warrantyUntil(null, 12), '');
  assert.equal(safeUrl('https://www.lge.co.kr/monitors/32gx870b'), 'https://www.lge.co.kr/monitors/32gx870b');
  assert.equal(safeUrl('javascript:alert(1)'), '');
  assert.equal(safeUrl('http://example.com'), '');
});

test('one order with two option lines is one purchase of two pieces', async () => {
  const {groupCandidates, optionText, defaultKind} = await import('../admin/features/items/items-logic.js');
  const tee = [
    {id:'a', source:'taobao', order_key:'taobao-1', ordered_at:'2026-12-05T01:00:00Z', product_name:'T恤', product_detail:'水洗黑;M', qty:1, line_amount:42.41, currency:'CNY', product_key:'name:t恤'},
    {id:'b', source:'taobao', order_key:'taobao-1', ordered_at:'2026-12-05T01:00:00Z', product_name:'T恤', product_detail:'水洗黑;L', qty:1, line_amount:42.41, currency:'CNY', product_key:'name:t恤'},
  ];
  const [g] = groupCandidates(tee);
  assert.equal(g.orders, 1);
  assert.equal(g.qty, 2);
  assert.equal(Math.round(g.total * 100), 8482);
  assert.equal(optionText(g.options), '水洗黑;M · 水洗黑;L');
  assert.equal(defaultKind(g), 'durable');
  const [same] = groupCandidates([{...tee[0], qty:2}, {...tee[0], id:'c', order_key:'taobao-2'}]);
  assert.equal(same.orders, 2);
  assert.equal(optionText(same.options), '水洗黑;M ×3');
});

test('search finds an older option of the same product (#66)', () => {
  const [g] = groupCandidates([
    {id:'n', source:'coupang_api', product_key:'coupang:9', product_name:'티셔츠', product_detail:'흰색 M', ordered_at:'2026-03-01T00:00:00Z', line_amount:10000},
    {id:'o', source:'coupang_api', product_key:'coupang:9', product_name:'티셔츠', product_detail:'검정 XL', ordered_at:'2026-01-01T00:00:00Z', line_amount:10000},
  ]);
  assert.ok(matches(g, '흰색 M', 'all'));
  assert.ok(matches(g, '검정 XL', 'all'));
  assert.ok(!matches(g, '빨강 S', 'all'));
});

test('unknown amounts are not shown as 0원 or a full total (#69)', () => {
  const group = (...amounts) => groupCandidates(amounts.map((line_amount, i) => ({id:'x' + i, source:'s', product_key:'k', product_name:'물건', ordered_at:'2026-01-0' + (i + 1) + 'T00:00:00Z', line_amount})))[0];
  assert.equal(group(null).total, null);
  assert.equal(money(group(null).total), '');
  assert.equal(group(0).total, 0);
  assert.equal(money(group(0).total), '0원');
  const partial = group(12000, null);
  assert.equal(partial.total, 12000);
  assert.equal(partial.totalPartial, true);
  assert.equal(group(12000, 3000).totalPartial, false);
});

test('크기·개수 한 줄과 숫자 칸', async () => {
  const {sizeLine, positiveOrNull} = await import('../admin/features/items/items-logic.js');
  assert.equal(sizeLine({size_value: '1000', size_unit: 'ml', pack_count: '12', inner_count: null}), '1000ml · 12개');
  assert.equal(sizeLine({size_value: '8.500', size_unit: 'g', pack_count: null, inner_count: '12'}), '8.5g · 한 묶음 12개입');
  assert.equal(sizeLine({size_value: null, pack_count: null, inner_count: null}), '');
  assert.equal(positiveOrNull(''), null);
  assert.equal(positiveOrNull('1,000'), 1000);
  assert.equal(positiveOrNull('0'), undefined);
  assert.equal(positiveOrNull('abc'), undefined);
});

test('소유 시작 날짜 순서', async () => {
  const {ownedSince} = await import('../admin/features/items/items-logic.js');
  assert.deepEqual(ownedSince({owned_on: '2026-03-01', owned_marked_at: '2026-12-21T10:00:00Z', acquired_at: '2026-01-01T00:00:00Z'}), {day: '2026-03-01', basis: '직접 입력'});
  assert.deepEqual(ownedSince({owned_on: null, owned_marked_at: '2026-12-21T16:00:00Z', acquired_at: '2026-01-01T00:00:00Z'}), {day: '2026-12-22', basis: '소유함으로 둔 날'});
  assert.deepEqual(ownedSince({acquired_at: '2026-01-01T00:00:00Z'}), {day: '2026-01-01', basis: '주문일'});
  assert.equal(ownedSince({}), null);
});

test('sort by time, newest or oldest, no date last', async () => {
  const {sortByTime} = await import('../admin/features/items/items-logic.js');
  const list = [{id:'a', at:'2026-01-02T00:00:00Z'}, {id:'b', at:null}, {id:'c', at:'2026-03-01T00:00:00Z'}, {id:'d', at:'2025-12-31T00:00:00Z'}];
  assert.deepEqual(sortByTime(list, x => x.at).map(x => x.id), ['c', 'a', 'd', 'b']);
  assert.deepEqual(sortByTime(list, x => x.at, 'oldest').map(x => x.id), ['d', 'a', 'c', 'b']);
});

test('where a line came from', async () => {
  const {sourceLabel, sourceFacts} = await import('../admin/features/items/items-logic.js');
  assert.equal(sourceLabel({source:'mail_order', platform:'aladin'}), '알라딘 주문 메일');
  assert.equal(sourceLabel({source:'coupang_api', platform:'coupang'}), '쿠팡 주문 내역');
  assert.equal(sourceLabel({source:'mail_order', platform:'geonworks'}), 'geonworks 주문 메일');
  const f = sourceFacts({source:'naverpay_order', platform:'naverpay', product_name:'끈', product_detail:'', qty:1, line_amount:3000, currency:'KRW', ordered_at:'2024-02-05T03:00:00Z', delivered_at:null});
  assert.deepEqual(f.map(([k]) => k), ['받은 곳', '상품명', '주문한 날', '금액']);
});

test('order number without storage prefixes', async () => {
  const {orderNumber} = await import('../admin/features/items/items-logic.js');
  assert.equal(orderNumber({order_key:'coupang_order:32000118335938', platform:'coupang'}), '32000118335938');
  assert.equal(orderNumber({order_key:'aladin-001-A058063418', platform:'aladin'}), '001-A058063418');
  assert.equal(orderNumber({order_key:'apple_store-W861515317', platform:'apple_store'}), 'W861515317');
  assert.equal(orderNumber({order_key:'gmail-1a27a2ac96f95543', platform:'coupang'}), '');
  assert.equal(orderNumber({order_key:'coupang-0c276194375b', platform:'coupang'}), '');
});

test('unpack a pack and split one off', async () => {
  const {packCount, splitOneCount} = await import('../admin/features/items/items-logic.js');
  assert.equal(packCount({qty:1}, {inner_count:2}), 2);
  assert.equal(packCount({qty:1, unit:'개'}, {inner_count:2}), 0);
  assert.equal(packCount({qty:1}, {inner_count:1}), 0);
  assert.equal(packCount({qty:1}, null), 0);
  assert.equal(splitOneCount({qty:1}), 0);
  assert.equal(splitOneCount({qty:12, unit:'개'}), 12);
  assert.equal(splitOneCount({qty:12}), 0);
  assert.equal(splitOneCount({qty:2}), 2);
});

test('unpack into single pieces', async () => {
  const {unpackPieces} = await import('../admin/features/items/items-logic.js');
  assert.equal(unpackPieces({qty:1}, {inner_count:2}), 2);
  assert.equal(unpackPieces({qty:2}, {inner_count:3}), 6);
  assert.equal(unpackPieces({qty:3}, null), 3);
  assert.equal(unpackPieces({qty:1}, null), 0);
  assert.equal(unpackPieces({qty:1, unit:'개'}, {inner_count:2}), 0);
  assert.equal(unpackPieces({qty:1}, {inner_count:100}), 0);
});

test('history lines and quick dates', async () => {
  const {eventText, quickDays, kstStamp} = await import('../admin/features/items/items-logic.js');
  assert.equal(eventText({kind:'created', detail:{}}), '들어옴');
  assert.equal(eventText({kind:'created', detail:{from_item:'x'}}), '묶음 풀기로 나옴');
  assert.equal(eventText({kind:'kind', detail:{from:'durable', to:'food'}}), '종류 바꿈: 오래 쓰는 물건 → 음식');
  assert.equal(eventText({kind:'edit', detail:{fields:['name', 'tags']}}), '고침: 이름 · 내 태그');
  assert.equal(eventText({kind:'unpack', detail:{pieces:2}}), '묶음 풀기: 낱개 2개로');
  const now = Date.parse('2026-12-23T00:30:00Z'); // KST 09:30
  assert.deepEqual(quickDays(now).map(([, d]) => d), ['2026-12-23', '2026-12-22', '2026-12-21']);
  assert.equal(kstStamp('2026-12-23T00:30:00Z'), '2026-12-23 09:30');
});
