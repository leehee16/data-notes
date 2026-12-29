import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentNames, startLabel } from '../admin/features/tracker/topic-names.js';

test('결제 이름은 가게 이름, 없으면 받는 곳이고 취소와 이름 없는 결제는 빠진다', () => {
  const payments = [
    {store:'가게', payee:'대행사', status:'approved'},
    {store:null, payee:'대행사', status:'partially_canceled'},
    {store:'가게', payee:null, status:null},
    {store:'취소한 곳', payee:null, status:'canceled'},
    {store:null, payee:null, status:'approved'},
  ];
  assert.deepEqual(paymentNames(payments), ['가게', '대행사']);
});

test('채우기 시작일', () => {
  assert.equal(startLabel(null), '지난 기록까지');
  assert.equal(startLabel('2026-12-29'), '12월 29일부터');
});
