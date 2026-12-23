import assert from 'node:assert/strict';
import {test} from 'node:test';
import {deliveryText, lineKey, memberActions, money, orderSeen, paymentSummary, paymentText, recordLabel, shortDay, storeName} from '../admin/features/purchases/purchases-logic.js';

test('기록 출처 이름', () => {
  assert.equal(recordLabel({source:'coupang'}), '쿠팡 주문');
  assert.equal(recordLabel({source:'mail', mail_kind:'payment', status_source:'card_alert'}), '카드 알림 메일');
  assert.equal(recordLabel({source:'mail', mail_kind:'payment', status_source:null}), '결제 메일');
  assert.equal(recordLabel({source:'mail', mail_kind:'order'}), '주문 메일');
});

test('가게 이름과 결제 한 줄', () => {
  assert.equal(storeName({members:[{canonical:true, platform:'coupang', seller:'(주)가게'}]}), '쿠팡');
  assert.equal(storeName({members:[{canonical:true, platform:'cafe_x', seller:'동네 카페'}]}), '동네 카페');
  assert.equal(paymentSummary({day:'2026-12-22', payments:[{direction:'charge', method:'신용카드', installment:3}]}, '2026-12-23'), '12월 22일 · 신용카드 3개월');
  assert.equal(paymentText({day:'2026-12-20', direction:'charge', method:'삼성카드 일시불', amount:6200, currency:'KRW'}), '2026-12-20 삼성카드 일시불 6,200원');
  assert.equal(paymentText({day:'2026-12-21', direction:'refund', amount:-6200}), '2026-12-21 환불 -6,200원');
  assert.equal(money(null), '');
});

test('주문 인식과 배송 글', () => {
  assert.equal(orderSeen({has_order:false, members:[]}), null);
  assert.equal(orderSeen({has_order:true, members:[{canonical:true, source:'coupang'}]}), '인식');
  assert.equal(orderSeen({has_order:true, members:[{canonical:true, mail_kind:'payment', source:'mail'}, {source:'mail', mail_kind:'order', manual:true}]}), '직접');
  assert.equal(deliveryText({type:'delivered', day:'2026-12-23'}, '2026-12-23'), '12/23 도착');
  assert.equal(deliveryText(null), '');
  assert.equal(shortDay('2025-01-02', '2026-12-23'), '2025/1/2');
  assert.equal(lineKey({order_key:'a:1', line_no:2}), 'a:1#2');
});

test('기록별 동작', () => {
  const p = {members:[{}, {}]};
  assert.deepEqual(memberActions(p, {estimated:true}), ['confirm', 'detach']);
  assert.deepEqual(memberActions(p, {estimated:false, manual:true}), ['detach', 'reset']);
  assert.deepEqual(memberActions({members:[{}]}, {manual:true}), ['reset']);
});
