import test from 'node:test';
import assert from 'node:assert/strict';
import { arrivedText, askOwned, inboxUnreadCount, itemNote, orderLines, parcels, rowKey, splitInbox } from '../admin/shared/inbox/inbox-logic.js';
import { connect } from '../admin/shared/purchase/purchases-model.js';

test('온 때는 한국 날짜로 오늘·어제·그 전을 나눈다', () => {
  const now = Date.parse('2026-12-28T00:10+09:00');
  assert.equal(arrivedText('2026-12-27T15:05:00Z', now), '오늘 00:05');
  assert.equal(arrivedText('2026-12-27T14:59:00Z', now), '어제 23:59');
  assert.equal(arrivedText('2026-12-25T06:24:34Z', now), '12월 25일 15:24');
});

test('수신함은 안 연 글과 주문을 새것부터 섞고, 주문 하나를 한 줄로 적는다', () => {
  const posts = [{id:'p1', title:'글 하나', writer_name:'Claude', created_at:'2026-12-28T04:06:00+09:00'}];
  const item = {name:'저울', option:null, quantity:1, amount:'6590'};
  const orders = [
    {id:'o1', platform:'coupang', at:'2026-12-28T15:00:00+09:00', currency:'KRW', items:[item, item]},
    {id:'o2', platform:'taobao', at:'2026-12-27T15:00:00+09:00', currency:'CNY', items:[item]},
    {id:'o3', platform:'coupang', at:'2026-12-28T16:00:00+09:00', currency:'KRW', items:[item], viewed_at:'2026-12-28T16:05:00+09:00'},
  ];
  assert.deepEqual(splitInbox(posts, orders).inbox.map(({id, title, from}) => [id, title, from]),
    [['o1', '쿠팡에서 산 물건 2개', ''], ['p1', '글 하나', 'Claude'], ['o2', '저울', '타오바오']]);
  assert.equal(itemNote({...item, option:'흰색', quantity:2}, 'KRW'), '흰색 · 2개 · 6,590원');
  assert.equal(itemNote({...item, amount:'1.80'}, 'USD'), '1.8 USD');
});

test('보관됨은 나중에 연 것부터 보이고, 방금 옮긴 것이 DB의 답보다 앞선다', () => {
  const post = (id, created_at, viewed_at) => ({id, title:id, created_at, viewed_at});
  const posts = [post('a', '2026-12-20T00:00:00Z', '2026-12-28T01:00:00Z'), post('b', '2026-12-27T00:00:00Z', null), post('c', '2026-12-21T00:00:00Z', '2026-12-28T01:00:00Z')];
  const orders = [{id:'a', platform:'coupang', at:'2026-12-01T00:00:00Z', items:[{name:'저울'}], viewed_at:'2026-12-28T02:00:00Z'}];
  const ids = moves => { const {inbox, archived} = splitInbox(posts, orders, moves); return [inbox.map(rowKey), archived.map(rowKey)]; };
  assert.deepEqual(ids(), [['post b'], ['order a', 'post c', 'post a']]);
  assert.deepEqual(ids(new Map([['order a', {at:null}], ['post b', {at:'2026-12-28T03:00:00Z'}]])), [['order a'], ['post b', 'post c', 'post a']]);
});

test('안 연 것의 개수는 알림센터 메뉴의 미읽음 점과 수신함 위젯 건수가 같이 쓴다', () => {
  const post = viewed_at => ({id:'p1', title:'글', created_at:'2026-12-28T01:00:00Z', viewed_at});
  const order = viewed_at => ({id:'o1', platform:'coupang', at:'2026-12-28T00:00:00Z', items:[{name:'저울'}], viewed_at});
  assert.equal(inboxUnreadCount([post(null)], []), 1);
  assert.equal(inboxUnreadCount([], [order(null)]), 1);
  assert.equal(inboxUnreadCount([post('2026-12-28T02:00:00Z')], [order('2026-12-28T02:00:00Z')]), 0);
  assert.equal(inboxUnreadCount([], []), 0);
  // 방금 읽음으로 옮긴 것은 DB 답보다 앞선다
  assert.equal(inboxUnreadCount([post(null)], [], new Map([['post p1', {at:'2026-12-28T03:00:00Z'}]])), 0);
});

test('주문 팝업은 구매 화면의 줄에 붙고, 물을 것만 묻는다', () => {
  const line = (line_no, product, more) => ({order_id:'o1', line_no, product, recognized:true, delivered:false, received:null, at:'2026-12-28T00:00:00Z', ...more});
  const thing = line_no => ({id:'o1-' + line_no, order_id:'o1', line_no, unit:1, owned:null});
  const data = connect({
    products:[{id:'a', kind:'durable'}, {id:'b', kind:'service'}, {id:'c', kind:null}, {id:'d', kind:'consumable'}],
    lines:[line(1, 'a'), line(2, 'b'), line(3, 'c'), line(4, 'd', {recognized:false}), line(5, 'd', {delivered:true})],
    things:[1, 2, 3, 5].map(thing),
  });
  const order = {id:'o1', items:[1, 2, 3, 4, 5, 9].map(line_no => ({line_no}))};
  assert.deepEqual(orderLines(null, order), [null, null, null, null, null, null]);
  const lines = orderLines(data, order);
  assert.deepEqual(lines.map(one => one?.line_no ?? null), [1, 2, 3, 4, 5, null]);
  assert.deepEqual(lines.slice(0, 5).map(askOwned), [true, false, false, false, true]);
  assert.deepEqual(parcels(lines).map(one => one.line_no), [1, 3]);
});
