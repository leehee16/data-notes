import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {dayOf, dayStart, dayStrip, firstDay, fitView, movedDay, project, trace} from '../admin/features/dashboard/location-logic.js';
import {drawMap, unpackMap} from '../admin/features/dashboard/location-map.js';

// 지어낸 기록. 시각은 한국 시각으로 적는다.
const points = list => list.map(([at, latitude, longitude, accuracy = 10]) => ({at:at + ':00+09:00', latitude, longitude, accuracy}));

test('머문 동안은 길이 없고, 움직인 만큼만 잇는다', () => {
  const route = trace(points([['2026-01-01T06:00', 35, 129], ['2026-01-01T07:00', 35.0003, 129.0002], ['2026-01-01T07:05', 35.05, 129], ['2026-01-01T07:10', 35.1, 129]]));
  assert.equal(route.legs.length, 2);
  assert.deepEqual(route.legs.map(leg => leg.unsure), [false, false]);
  assert.deepEqual(route.legs[0].to, route.legs[1].from);
});

test('오래 머물다 떠난 길은 이어진 길이고, 움직이는 사이 한 시간 넘게 비면 모르는 길이다', () => {
  const route = trace(points([['2026-01-01T06:00', 35, 129], ['2026-01-01T11:00', 35, 129], ['2026-01-01T11:05', 35.05, 129], ['2026-01-01T13:00', 35.5, 129]]));
  assert.deepEqual(route.legs.map(leg => leg.unsure), [false, true]);
});

test('정확도가 나쁜 위치와 값이 빈 위치는 뺀다', () => {
  const route = trace(points([['2026-01-01T06:00', 35, 129], ['2026-01-01T06:05', 36, 129, 1500], ['2026-01-01T06:10', null, 129], ['2026-01-01T06:15', 35.1, 129, null]]));
  assert.equal(route.places.length, 2);
  assert.equal(trace([]), null);
});

test('길은 한국 시각의 도착한 날에 들고, 마지막 위치는 가장 새 기록이다', () => {
  const route = trace(points([['2026-01-31T00:05', 35.3, 129], ['2026-01-30T23:55', 35.2, 129], ['2026-01-01T00:05', 35.1, 129], ['2025-12-31T23:55', 35, 129]]));
  const first = dayOf(Date.parse('2026-01-01T00:00+09:00'));
  assert.deepEqual(route.legs.map(leg => leg.day - first), [0, 29, 30]);
  assert.equal(dayStart(first), Date.parse('2026-01-01T00:00+09:00'));
  assert.deepEqual(route.last, project(129, 35.3));
});

test('날짜 띠는 오늘까지 30일이고, 움직인 날만 고른다', () => {
  const legs = [{day:70, km:9}, {day:75, km:1}, {day:75, km:3}, {day:99, km:100}, {day:40, km:900}];
  const strip = dayStrip(legs, 100);
  assert.equal(strip.length, 30);
  assert.deepEqual([strip[0].day, strip[29].day], [71, 100]);
  assert.deepEqual(strip.filter(cell => cell.km).map(({day, km, far}) => [day, km, far]), [[75, 4, .2], [99, 100, 1]]);
  assert.equal(movedDay(strip, 29), 28);
  assert.equal(movedDay(strip, 10.4), 4);
  assert.equal(movedDay(strip, 28, -1), 4);
  assert.equal(movedDay(strip, 28, 1), -1);
  assert.equal(movedDay(dayStrip([], 100), 29), -1);
  assert.equal(firstDay(strip), 28);
  assert.equal(firstDay(dayStrip([{day:90, km:100}, {day:99, km:2}], 100)), 19);
  assert.equal(firstDay(dayStrip([], 100)), -1);
});

test('다닌 곳이 모두 칸 안에 들어오고, 한 곳에만 있어도 둘레가 보인다', () => {
  const places = [[126.5, 33.5], [129, 35.1], [128.5, 38.2]].map(([longitude, latitude]) => project(longitude, latitude));
  const view = fitView(places, 300, 300, 30);
  for (const [x, y] of places) {
    assert.ok(Math.abs((x - view.x) / view.unit) <= 120.001 && Math.abs((y - view.y) / view.unit) <= 120.001);
  }
  const alone = fitView([project(129, 35)], 300, 300, 30);
  assert.ok(Math.abs(240 * alone.unit * 6371 * Math.cos(35 * Math.PI / 180) - 30) < .1);
});

test('지도 파일을 풀어 그리고, 도시 이름은 길과 서로를 비켜 간다', async () => {
  const map = unpackMap(JSON.parse(await readFile('admin/features/dashboard/location-map.json', 'utf8')));
  for (const name of ['land', 'country', 'province', 'district', 'road', 'cities']) assert.ok(map[name].length > 5, name);
  const texts = [], widths = [], dots = [];
  const ctx = new Proxy({measureText:text => ({width:text.length * 12}), fillText:(text, x, y) => texts.push({text, x, y}), stroke() { widths.push(this.lineWidth); }, arc(x, y) { dots.push({x, y, color:this.fillStyle}); }},
    {get:(target, key) => target[key] ?? (() => {}), set:(target, key, value) => { target[key] = value; return true; }});
  const route = trace(points([['2026-01-01T06:00', 35.18, 129.08], ['2026-01-01T06:05', 35.87, 128.6], ['2026-01-01T09:00', 36.35, 127.39]]));
  drawMap(ctx, {width:300, height:300, ratio:1, map, legs:route.legs, day:dayOf(Date.parse('2026-01-01T00:00+09:00')), last:route.last, view:fitView(route.places, 300, 300, 30), look:{last:'red', route:'picked', rest:'rest'}});
  const dot = dots.at(-1);
  assert.equal(dot.color, 'red');
  for (const {text, x, y} of texts) assert.ok(Math.abs(x - dot.x) > text.length * 6 || Math.abs(y - dot.y) > 6, text);
  assert.ok(widths.includes(2) && texts.some(({text}) => text === '부산'));
  for (const a of texts) for (const b of texts) if (a !== b) assert.ok(Math.abs(a.x - b.x) > 24 || Math.abs(a.y - b.y) > 14, a.text + b.text);
});
