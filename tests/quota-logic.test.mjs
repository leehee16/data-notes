import test from 'node:test';
import assert from 'node:assert/strict';
import {claudeWindow, countdown, resetText, usageLine, usageSpeed} from '../admin/features/collection/quota-logic.js';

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

test('그래프는 지금 5시간 창의 쓴 양만, 창 시작 0에서 이어 그린다', () => {
  const end = '2026-12-23T17:20:00Z'; // 창 시작 12:20Z
  const at = (time, left, resets_at = end, minutes = 300) => ({window_minutes:minutes, remaining_pct:left, resets_at, checked_at:`2026-12-23T${time}:00Z`});
  const now = at('14:50', 70);
  assert.deepEqual(usageLine([at('13:20', 90), at('11:43', 16, '2026-12-23T11:50:00Z'), at('13:50', 97, '2026-12-26T17:00:00Z', 10080), now], now),
    [{x:0, used:0}, {x:.2, used:10}, {x:.5, used:30}]);
  assert.deepEqual(usageLine([], now), [{x:0, used:0}, {x:.5, used:30}]);
  assert.equal(usageLine([], null), null);
  assert.equal(usageLine([], {...now, resets_at:null}), null);
});
