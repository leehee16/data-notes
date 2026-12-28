import test from 'node:test';
import assert from 'node:assert/strict';
import { arrivedText, inboxRows, itemNote } from '../admin/features/dashboard/inbox-logic.js';

test('온 때는 한국 날짜로 오늘·어제·그 전을 나눈다', () => {
  const now = Date.parse('2026-12-28T00:10+09:00');
  assert.equal(arrivedText('2026-12-27T15:05:00Z', now), '오늘 00:05');
  assert.equal(arrivedText('2026-12-27T14:59:00Z', now), '어제 23:59');
  assert.equal(arrivedText('2026-12-25T06:24:34Z', now), '12월 25일 15:24');
});

test('수신함은 글과 아직 안 연 주문을 새것부터 섞고, 주문 하나를 한 줄로 적는다', () => {
  const posts = [{id:'p1', title:'글 하나', writer_name:'Claude', created_at:'2026-12-28T04:06:00+09:00'}];
  const item = {name:'저울', option:null, quantity:1, amount:'6590'};
  const orders = [
    {id:'o1', platform:'coupang', at:'2026-12-28T15:00:00+09:00', currency:'KRW', items:[item, item]},
    {id:'o2', platform:'taobao', at:'2026-12-27T15:00:00+09:00', currency:'CNY', items:[item]},
    {id:'o3', platform:'coupang', at:'2026-12-28T16:00:00+09:00', currency:'KRW', items:[item]},
  ];
  assert.deepEqual(inboxRows(posts, orders, new Set(['o3'])).map(({id, title, from}) => [id, title, from]),
    [['o1', '쿠팡에서 산 물건 2개', ''], ['p1', '글 하나', 'Claude'], ['o2', '저울', '타오바오']]);
  assert.equal(itemNote({...item, option:'흰색', quantity:2}, 'KRW'), '흰색 · 2개 · 6,590원');
  assert.equal(itemNote({...item, amount:'1.80'}, 'USD'), '1.8 USD');
});
