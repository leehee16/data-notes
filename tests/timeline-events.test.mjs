import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  addDays, amountLabel, dayHeading, fromClipboard, fromDrafts, fromParcels, fromTracker, fromWarehouse,
  groupByDay, kstDay, mergeEvents, sortEvents, timeLabel,
} from '../admin/features/timeline/timeline-events.js';

test('KST day boundary', () => {
  assert.equal(kstDay('2026-12-19T14:59:59Z'), '2026-12-19');
  assert.equal(kstDay('2026-12-19T15:00:00Z'), '2026-12-20');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('warehouse rows keep the shape and turn amount into a number', () => {
  const e = fromWarehouse({id:'order:ordered:k1', at:'2026-12-01T03:00:00.000Z', day:'2026-12-01', precision:'minute',
    source:'order', kind:'ordered', origin:'coupang', title:'물건', detail:null, amount:'12900', currency:'KRW', ref:{table:'t', key:'k1'}});
  assert.equal(e.amount, 12900);
  assert.equal(amountLabel(e.amount, e.currency), '12,900원');
  assert.equal(timeLabel(e), '12:00');
  assert.equal(fromWarehouse({id:'x', day:null, title:'t'}), null);
});

test('clipboard: archived originals count once, trashed items are left out', () => {
  const items = [
    {id:'a', content:'첫 줄\n둘째 줄', created_at:'2026-12-20T01:00:00Z'},
    {id:'b', content:'보관된 원래 항목', created_at:'2026-12-20T02:00:00Z'},
    {id:'c', content:'휴지통', created_at:'2026-12-20T03:00:00Z', deleted_at:'2026-12-20T04:00:00Z'},
  ];
  const archived = [{id:'z', clipboard_item_id:'b', content:'보관된 원래 항목', created_at:'2026-12-20T02:00:00Z'}];
  const events = fromClipboard(items, archived, new Map([['a', {title:'AI 제목'}]]));
  assert.deepEqual(events.map(e => e.id), ['clipboard:clip:a', 'clipboard:archived:z']);
  assert.equal(events[0].title, 'AI 제목');
});

test('parcels: first, last and finished steps only', () => {
  const rows = [{id:'p', number:'123456789', selected_key:'cj', candidates:[{key:'cj', label:'CJ대한통운', events:[
    {at:'2026-12-18T06:51:18Z', status:'배송 완료'}, {at:'2026-12-18T05:22:31Z', status:'배달 중'},
    {at:'2026-12-17T19:21:48Z', status:'간선 이동 중'}, {at:'2026-12-17T13:43:52Z', status:'집화 완료'},
  ]}]}];
  assert.deepEqual(fromParcels(rows).map(e => e.title), ['집화 완료 · 123456789', '배송 완료 · 123456789']);
});

test('tracker entries without a time stay on their record date', () => {
  const [e] = fromTracker([{id:'e', tracker_id:'t', record_date:'2026-12-18', occurred_at:null}], [{id:'t', name:'운동'}]);
  assert.equal(e.day, '2026-12-18');
  assert.equal(e.precision, 'day');
  assert.equal(timeLabel(e), '시각 없음');
});

test('drafts in trash are left out', () => {
  assert.equal(fromDrafts([{id:'d', title:'', created_at:'2026-12-20T00:00:00Z', trashed_at:'2026-12-20T01:00:00Z'}]).length, 0);
  assert.equal(fromDrafts([{id:'d', title:'', created_at:'2026-12-20T00:00:00Z'}])[0].title, '제목 없는 초안');
});

test('time runs down: month-only facts lead their month, untimed events lead their day', () => {
  const events = [
    {id:'b', day:'2025-07-01', at:'2025-07-01T05:00:00Z', precision:'minute', title:'b'},
    {id:'a', day:'2025-07-01', at:null, precision:'month', title:'a'},
    {id:'c', day:'2025-07-01', at:null, precision:'day', title:'c'},
    {id:'d', day:'2025-07-03', at:'2025-07-03T01:00:00Z', precision:'minute', title:'d'},
  ];
  const up = sortEvents(events);
  assert.deepEqual(up.map(e => e.id), ['a', 'c', 'b', 'd']);
  assert.deepEqual(groupByDay(up).map(g => g.day), ['2025-07', '2025-07-01', '2025-07-03']);
  assert.deepEqual(sortEvents(events, true).map(e => e.id), ['d', 'b', 'c', 'a']);
  assert.equal(dayHeading('2025-07', '2026-12-20'), '2025년 7월 중 (날짜 모름)');
  assert.match(dayHeading('2026-12-19', '2026-12-20'), /^어제 · /);
});

test('merge keeps one copy per id', () => {
  const e = {id:'x', day:'2026-12-20', title:'t'};
  assert.equal(mergeEvents([e], [{...e}]).length, 1);
});

test('parcel steps at the same time with different states both stay (#68)', () => {
  const rows = [{id:'p', number:'123456789', selected_key:'cj', candidates:[{key:'cj', label:'CJ', events:[
    {at:'2026-12-18T06:00:00Z', status:'집화'}, {at:'2026-12-18T06:00:00Z', status:'배송 완료'},
  ]}]}];
  const merged = mergeEvents(fromParcels(rows), fromParcels(rows));
  assert.equal(merged.length, 2);
});

test('tracker entries use the checked item name, old entries keep the category name (#67)', () => {
  const events = fromTracker([
    {id:'1', tracker_id:'t', category_id:'run', record_date:'2026-12-18', occurred_at:null},
    {id:'2', tracker_id:'t', category_id:'lift', record_date:'2026-12-18', occurred_at:null},
    {id:'3', tracker_id:'t', category_id:null, record_date:'2026-12-18', occurred_at:null},
  ], [{id:'t', name:'운동'}], [{id:'run', name:'러닝'}, {id:'lift', name:'근력'}]);
  assert.deepEqual(events.map(e => e.title), ['러닝', '근력', '운동']);
});
