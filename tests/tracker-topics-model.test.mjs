import test from 'node:test';
import assert from 'node:assert/strict';
import {clockText,lastFrom,mark,monthDays,shiftMonth,weekOf} from '../admin/features/tracker/topic-model.js';

test('이번 주는 월요일부터 일요일까지이고 달을 넘는다', () => {
  const week = weekOf('2026-12-29'); // 화요일
  assert.equal(week.length, 7);
  assert.equal(week[0], '2026-12-28');
  assert.equal(week.at(-1), '2027-01-03');
  assert.equal(weekOf('2026-12-28')[0], '2026-12-28'); // 월요일
  assert.equal(weekOf('2027-01-03')[0], '2026-12-28'); // 일요일
});

test('달력은 월요일부터 시작한다', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
  const december = monthDays('2026-12');
  assert.equal(december.blanks, 1); // 12월 1일은 화요일
  assert.equal(december.days.length, 31);
  assert.equal(monthDays('2027-02').days.length, 28);
});

test('칸 표시: 트래커가 넣은 줄이 있으면 auto', () => {
  assert.equal(mark([]), '');
  assert.equal(mark(undefined), '');
  assert.equal(mark([{source_id:null}]), 'hand');
  assert.equal(mark([{source_id:null},{source_id:'a'}]), 'auto');
});

test('시각은 서울 시각이고 어림한 것은 약을 붙인다', () => {
  assert.equal(clockText({occurred_at:'2026-12-23T03:29:00Z'}), '12:29');
  assert.equal(clockText({occurred_at:'2026-12-23T03:29:00Z', occurred_at_estimated:true}), '약 12:29');
  assert.equal(clockText({occurred_at:null}), '');
});

test('트래커가 마지막으로 넣은 줄', () => {
  const rows = [
    {source_id:'a', record_date:'2026-12-23', occurred_at:'2026-12-23T09:59:00Z'},
    {source_id:'a', record_date:'2026-12-23', occurred_at:'2026-12-23T03:29:00+00:00'},
    {source_id:'b', record_date:'2026-12-24', occurred_at:null},
  ];
  assert.equal(lastFrom(rows, 'a'), rows[0]);
  assert.equal(lastFrom(rows, 'c'), null);
});
