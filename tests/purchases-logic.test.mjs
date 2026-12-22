import assert from 'node:assert/strict';
import {test} from 'node:test';
import {groupByDay, memberActions, money, paymentText, purchaseTitle, recordLabel} from '../admin/features/purchases/purchases-logic.js';

test('기록 출처 이름', () => {
  assert.equal(recordLabel({source:'coupang'}), '쿠팡 주문');
  assert.equal(recordLabel({source:'mail', mail_kind:'payment', status_source:'card_alert'}), '카드 알림 메일');
  assert.equal(recordLabel({source:'mail', mail_kind:'payment', status_source:null}), '결제 메일');
  assert.equal(recordLabel({source:'mail', mail_kind:'order'}), '주문 메일');
});

test('구매 제목과 결제 한 줄', () => {
  assert.equal(purchaseTitle({lines:[{name:'우유'}, {name:'바나나'}], members:[]}), '우유 외 1개');
  assert.equal(purchaseTitle({lines:[], members:[{canonical:true, seller:'카페'}]}), '카페');
  assert.equal(paymentText({day:'2026-12-20', direction:'charge', method:'삼성카드 일시불', amount:6200, currency:'KRW'}), '2026-12-20 삼성카드 일시불 6,200원');
  assert.equal(paymentText({day:'2026-12-21', direction:'refund', amount:-6200}), '2026-12-21 환불 -6,200원');
  assert.equal(money(null), '');
});

test('날짜 묶기와 기록별 동작', () => {
  const g = groupByDay([{day:'2026-12-21'}, {day:'2026-12-21'}, {day:'2026-12-20'}]);
  assert.deepEqual(g.map(x => [x.day, x.purchases.length]), [['2026-12-21', 2], ['2026-12-20', 1]]);
  const p = {members:[{}, {}]};
  assert.deepEqual(memberActions(p, {estimated:true}), ['confirm', 'detach']);
  assert.deepEqual(memberActions(p, {estimated:false, manual:true}), ['detach', 'reset']);
  assert.deepEqual(memberActions({members:[{}]}, {manual:true}), ['reset']);
});
