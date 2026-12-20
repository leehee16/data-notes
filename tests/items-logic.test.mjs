import assert from 'node:assert/strict';
import {test} from 'node:test';
import {defaultKind, groupCandidates, kstDay, matches, money} from '../admin/items-logic.js';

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
