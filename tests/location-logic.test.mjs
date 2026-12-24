import test from 'node:test';
import assert from 'node:assert/strict';
import {distanceLine, kmText} from '../admin/features/dashboard/location-logic.js';

// 지어낸 기록. 시각은 한국 시각으로 적는다.
const points = list => list.map(([at, km]) => ({at:at + ':00+09:00', km}));

test('한국 날짜로 첫 날 0시부터 마지막 날 24시까지 놓는다', () => {
  const line = distanceLine(points([['2026-01-01T06:00', 0], ['2026-01-02T12:00', 0]]));
  assert.equal(line.days.length, 2);
  assert.equal(line.days[0].at, Date.parse('2026-01-01T00:00:00+09:00'));
  assert.deepEqual(line.segments.flat().map(p => p.x), [.125, .75]);
  assert.equal(line.last, Date.parse('2026-01-02T12:00:00+09:00'));
});

test('세 시간 넘게 기록이 비면 선을 나눈다', () => {
  const line = distanceLine(points([['2026-01-01T06:00', 0], ['2026-01-01T09:00', 5], ['2026-01-01T12:01', 5], ['2026-01-01T13:00', 5]]));
  assert.deepEqual(line.segments.map(s => s.length), [2, 2]);
});

test('가장 멀던 때와 눈금을 돌려준다', () => {
  const line = distanceLine(points([['2026-01-01T06:00', 0], ['2026-01-01T08:00', 240], ['2026-01-01T09:00', 90]]));
  assert.equal(line.far.km, 240);
  assert.equal(line.far.at, Date.parse('2026-01-01T08:00:00+09:00'));
  assert.ok(line.far.y > .8 && line.far.y < 1);
  assert.deepEqual(line.grid.map(g => g.km), [100, 200]);
  for (const km of [.1, 1, 3, 7.7, 12, 45, 99, 101, 480, 9000]) {
    const {grid} = distanceLine(points([['2026-01-01T06:00', km]]));
    assert.ok(grid.length >= 1 && grid.length <= 3, `${km}: ${grid.map(g => g.km)}`);
  }
});

test('집에만 있으면 바닥에 붙고 숫자를 붙이지 않는다', () => {
  const line = distanceLine(points([['2026-01-01T06:00', 0], ['2026-01-01T07:00', .02]]));
  assert.equal(line.far, null);
  assert.ok(line.segments[0].every(p => p.y < .05));
});

test('기록이 없으면 그리지 않는다', () => {
  assert.equal(distanceLine([]), null);
  assert.equal(distanceLine([{at:null, km:1}, {at:'2026-01-01T00:00:00Z', km:null}]), null);
});

test('거리 글은 10km부터 정수로 쓴다', () => {
  assert.deepEqual([.25, 4.81, 9.96, 88.35, 241.5].map(kmText), ['0.3km', '4.8km', '10km', '88km', '242km']);
});
