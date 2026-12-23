import test from 'node:test';
import assert from 'node:assert/strict';
import {claudeWindow, countdown, resetText, usageAhead, usageDay, usageSpeed, weeklyPieces} from '../admin/features/collection/quota-logic.js';

const row = (extra = {}) => ({provider:'anthropic', window_minutes:10080, remaining_pct:95.9, severity:'normal', locked_reason:null, ...extra});

test('한도 창은 Claude 행만 보고, 새 열이 비어 있어도 그대로 그린다', () => {
  const rows = [{provider:'openai', window_minutes:10080, remaining_pct:5}, row({severity:undefined, locked_reason:undefined})];
  const week = claudeWindow(rows, 10080);
  assert.equal(week.remaining, 95.9);
  assert.equal(week.warn, false);
  assert.equal(week.locked, null);
  assert.deepEqual(claudeWindow(rows, 300), {row:null, remaining:null, locked:null, warn:false});
});

test('적게 남았거나 상태가 normal이 아니거나 막히면 주의로 표시한다', () => {
  assert.equal(claudeWindow([row({remaining_pct:20})], 10080).warn, true);
  assert.equal(claudeWindow([row({severity:'warning'})], 10080).warn, true);
  const locked = claudeWindow([row({locked_reason:'weekly_limit'})], 10080);
  assert.equal(locked.warn, true);
  assert.equal(locked.locked, 'weekly_limit');
  assert.equal(claudeWindow([row({remaining_pct:null, locked_reason:'x'})], 10080).warn, true);
});

test('재설정 시계는 초까지 줄어들고, 하루가 넘으면 일을 붙이고, 0에서 멈춘다', () => {
  const now = Date.parse('2026-12-23T14:39:00Z');
  const after = seconds => countdown(now + seconds * 1000, now);
  assert.equal(after(2 * 3600 + 41 * 60 + 8), '2:41:08');
  assert.equal(after(2 * 3600 + 41 * 60 + 7), '2:41:07');
  assert.equal(after(59), '0:00:59');
  assert.equal(after(86399), '23:59:59');
  assert.equal(after(86400), '1일 00:00:00');
  assert.equal(after(3 * 86400 + 2 * 3600 + 19 * 60 + 8), '3일 02:19:08');
  assert.equal(after(0), '0:00:00');
  assert.equal(after(-500), '0:00:00');
});

test('읽기 프로그램용 말은 재설정까지 남은 시간을 분 단위로 알려 준다', () => {
  const now = Date.parse('2026-12-23T14:39:00Z');
  assert.equal(resetText(now + 9660e3, now), '재설정까지 2시간 41분');
  assert.equal(resetText(now + 86400e3 * 3 + 7200e3, now), '재설정까지 3일 2시간');
  assert.equal(resetText(now + 20e3, now), '재설정까지 1분');
  assert.equal(resetText(now, now), '재설정됨');
});

const past = (minutes, list, resets_at = '2026-12-26T17:00:00Z') => list.map(([ago, left, reset]) => ({
  window_minutes:minutes, remaining_pct:left, resets_at:reset ?? resets_at, checked_at:new Date(Date.parse('2026-12-23T14:38:00Z') - ago * 60000).toISOString(),
}));

test('사용 속도는 최근 한 시간의 줄어든 양을 시간당으로 바꾼다', () => {
  assert.equal(usageSpeed(past(300, [[115,95],[82,87],[62,84],[42,80],[22,77.1],[10,75],[0,72]]), 300), 12);
  // 정수 행과 소수 행이 섞여 조금 올라가 보여도 끊지 않는다.
  assert.equal(usageSpeed(past(10080, [[62,97],[42,96],[32,96.6],[22,96.2],[10,95.9],[0,95.4]]), 10080), 1.5);
  assert.equal(usageSpeed(past(300, [[30,50],[0,50]]), 300), 0);
});

test('채워진 뒤부터만 세고, 기록이 모자라면 속도를 내지 않는다', () => {
  assert.equal(usageSpeed(past(10080, [[60,21],[30,99],[0,98]]), 10080), 2);
  assert.equal(usageSpeed(past(10080, [[60,21],[0,99]]), 10080), null);
  assert.equal(usageSpeed(past(300, [[40,90,'2026-12-23T11:50:00Z'],[10,90],[0,88]]), 300), null);
  assert.equal(usageSpeed(past(300, [[90,80],[0,60]]), 300), null);
  assert.equal(usageSpeed([], 300), null);
  assert.equal(usageSpeed(past(300, [[60,80],[0,60]]), 10080), null);
});

// 24시간 창: 12-22 14:00Z ~ 12-23 14:00Z. 한 시간이 1/24.
const asOf = Date.parse('2026-12-23T14:00:00Z');
const reading = (time, left, resets_at, minutes = 300) => ({window_minutes:minutes, remaining_pct:left, resets_at, checked_at:`2026-12-${time}:00Z`});
const hours = list => list.map(points => points.map(p => [+(p.x * 24).toFixed(3), +p.used.toFixed(3)]));

test('24시간 그래프는 초기화를 넘어 잇지 않고, 창마다 0에서 다시 시작한다', () => {
  const a = '2026-12-23T08:00:00Z', b = '2026-12-23T16:00:00Z';
  const now = reading('23T13:30', 70, b);
  const {segments, resets} = usageDay([
    reading('23T07:30', 0, a), reading('23T05:00', 60, a),
    reading('23T09:00', 100, null), reading('23T10:00', 100, null),
    reading('23T12:00', 90, b), reading('23T12:30', 50, '2026-12-27T00:00:00Z', 10080), now,
  ], now, asOf);
  assert.deepEqual(hours(segments), [[[13,0],[15,40],[17.5,100]], [[19,0],[20,0]], [[21,0],[22,10],[23.5,30]]]);
  // 이미 지난 초기화만 세로선이 된다(16:00Z는 아직).
  assert.deepEqual(resets.map(x => +(x * 24).toFixed(3)), [18]);
});

test('24시간 그래프는 왼쪽 끝에서 잘리고, 같은 창이 채워지면 선을 끊는다', () => {
  const old = '2026-12-22T16:00:00Z', c = '2026-12-23T15:00:00Z';
  const cut = usageDay([reading('22T13:30', 50, old), reading('22T14:30', 40, old)], null, asOf);
  assert.deepEqual(hours(cut.segments), [[[0,55],[.5,60]]]);
  assert.deepEqual(cut.resets.map(x => x * 24), [2]);
  const refilled = usageDay([reading('23T12:00', 40, c), reading('23T13:00', 99, c), reading('23T14:00', 95, c)], null, asOf);
  assert.deepEqual(hours(refilled.segments), [[[20,0],[22,60]], [[23,1],[24,5]]]);
});

test('24시간 그래프는 기록이 하나뿐이거나 없어도 된다', () => {
  const now = reading('23T13:00', 70, '2026-12-23T16:00:00Z');
  assert.deepEqual(hours(usageDay([], now, asOf).segments), [[[21,0],[23,30]]]);
  assert.deepEqual(hours(usageDay([], {...now, resets_at:null, remaining_pct:100}, asOf).segments), [[[23,0]]]);
  assert.equal(usageDay([], null, asOf), null);
  assert.equal(usageDay([], {...now, remaining_pct:null}, asOf), null);
});

const week = '2026-12-26T17:00:00Z';
const both = (time, left, shortReset, reset = week) => [reading(time, left, reset, 10080), reading(time, 50, shortReset)];
const w1 = '2026-12-23T01:00:00Z', w2 = '2026-12-23T06:00:00Z', w3 = '2026-12-23T11:00:00Z';
const sum = list => +list.reduce((a, b) => a + b, 0).toFixed(6);
const round = list => list.map(n => +n.toFixed(3));

test('주간 조각은 5시간 창마다 쓴 몫이고, 합은 쓴 양과 같다', () => {
  const history = [
    ...both('22T19:00', 21, '2026-12-22T19:30:00Z'), // 채워지기 전
    ...both('22T21:00', 98, w1), ...both('23T00:30', 82, w1),
    ...both('23T01:30', 81, null), // 창이 없던 때 줄어든 1은 앞 창에
    ...both('23T02:00', 80, w2), ...both('23T05:30', 65, w2),
    ...both('23T07:00', 65, w3), ...both('23T08:00', 64, w3),
  ];
  const now = reading('23T08:10', 63.5, week, 10080);
  const pieces = weeklyPieces([...history].reverse(), now);
  assert.deepEqual(round(pieces), [19, 16, 1.5]);
  assert.equal(sum(pieces), 36.5);
});

test('주간 조각은 새 주에서 다시 시작하고, 반올림으로 뒤로 간 값에도 합이 맞는다', () => {
  const history = [
    ...both('22T21:00', 96, w1), // 아래와 재설정 시각이 다른 지난주
    ...both('23T02:00', 96, w2, '2026-12-30T17:00:00Z'), ...both('23T07:00', 96.6, w3, '2026-12-30T17:00:00Z'),
  ];
  const pieces = weeklyPieces(history, reading('23T07:10', 96.2, '2026-12-30T17:00:00Z', 10080));
  assert.equal(sum(pieces), 3.8);
  assert.ok(pieces.every(share => share > 0));
});

test('주간 조각은 이력이 없으면 쓴 양 하나, 안 썼으면 없음', () => {
  assert.deepEqual(round(weeklyPieces([], reading('23T07:10', 95, week, 10080))), [5]);
  assert.deepEqual(weeklyPieces([], reading('23T07:10', 100, week, 10080)), []);
  assert.deepEqual(weeklyPieces([], null), []);
  assert.deepEqual(weeklyPieces([], reading('23T07:10', null, week, 10080)), []);
});

test('다음 초기화를 알면 지금 점이 그만큼 왼쪽으로 가고, 지난 시각이면 그대로다', () => {
  const next = Date.parse('2026-12-23T16:00:00Z'); // asOf(14:00Z)에서 두 시간 뒤
  const now = reading('23T14:00', 70, '2026-12-23T16:00:00Z');
  const end = day => { const line = day.segments.at(-1); return +line.at(-1).x.toFixed(6); };
  const day = usageDay([], now, asOf, next);
  assert.equal(end(day), +(24 / 26).toFixed(6));
  assert.equal(day.next, true);
  assert.equal(day.x(next), 1);
  for (const missing of [null, asOf - 1]) {
    const plain = usageDay([], now, asOf, missing);
    assert.equal(end(plain), 1);
    assert.equal(plain.next, false);
  }
});

test('예상은 초기화 때의 %이고, 그 전에 한도에 닿으면 닿는 시각이다', () => {
  const next = Date.parse('2026-12-23T16:00:00Z');
  const now = reading('23T14:00', 70, '2026-12-23T16:00:00Z');
  assert.deepEqual(usageAhead(now, 13, next, asOf), {at:next, used:56, full:false});
  assert.deepEqual(usageAhead(now, 0, next, asOf), {at:next, used:30, full:false});
  assert.deepEqual(usageAhead(now, 70, next, asOf), {at:asOf + 3600000, used:100, full:true});
});

test('초기화 시각이 없거나 지났거나, 막혔거나, 속도를 모르면 예상이 없다', () => {
  const next = Date.parse('2026-12-23T16:00:00Z');
  const now = reading('23T14:00', 70, '2026-12-23T16:00:00Z');
  assert.equal(usageAhead(now, 13, null, asOf), null);
  assert.equal(usageAhead(now, 13, next, next), null);
  assert.equal(usageAhead(now, null, next, asOf), null);
  assert.equal(usageAhead({...now, remaining_pct:0}, 13, next, asOf), null);
  assert.equal(usageAhead({...now, locked_reason:'x'}, 13, next, asOf), null);
  assert.equal(usageAhead(null, 13, next, asOf), null);
});
