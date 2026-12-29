import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {dayOf, dayPlaces, dayStart, dayStrip, firstDay, fitView, movedDay, project, trace, viewBetween} from '../admin/features/dashboard/location-logic.js';
import {drawMap, unpackMap, unpackNear} from '../admin/features/dashboard/location-map.js';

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

test('처음 고를 날은 가장 새 기록이 있는 날이고, 기록이 띠 밖이면 움직인 날로 돌아간다', () => {
  const strip = dayStrip([{day:90, km:100}, {day:99, km:2}], 100);
  assert.equal(firstDay(strip, 100), 29); // 움직임이 없는 마지막 기록일도 고른다
  assert.equal(firstDay(strip, 97), 26);
  assert.equal(firstDay(strip, 50), 19);  // 띠 밖이면 지금처럼 움직인 날 중에서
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

test('오차가 겹치는 두 위치는 움직인 것으로 보지 않는다', () => {
  const at = accuracy => trace(points([['2026-01-01T06:00', 35, 129, 10], ['2026-01-01T06:05', 35.0018, 129, accuracy]])).legs.length;
  assert.equal(at(10), 1); // 200m 떨어짐
  assert.equal(at(195), 0);
});

test('고른 날만 크게 보면 그날 다닌 곳이 다 들어오고, 거의 안 움직인 날도 길이 커진다', () => {
  const route = trace(points([['2026-01-01T06:00', 35, 129], ['2026-01-01T09:00', 37, 127], ['2026-01-02T09:00', 37, 127], ['2026-01-02T09:05', 37.005, 127]]));
  const short = dayPlaces(route.legs, route.legs[1].day);
  assert.equal(short.length, 2);
  const whole = fitView(route.places, 300, 240, 22), close = fitView(short, 300, 240, 30, 3);
  const px = view => Math.abs(short[0][1] - short[1][1]) / view.unit;
  assert.ok(px(whole) < 1 && px(close) > 25);
  assert.ok(px(close) <= 180);
});

test('다가가는 동안 배율이 고르게 변하고, 처음과 끝이 맞는다', () => {
  const a = {x:0, y:0, unit:1}, b = {x:10, y:-4, unit:.01};
  assert.deepEqual(viewBetween(a, b, 0), a);
  const end = viewBetween(a, b, 1), half = viewBetween(a, b, .5);
  assert.ok(Math.abs(end.x - 10) < 1e-9 && Math.abs(end.unit - .01) < 1e-9);
  assert.ok(Math.abs(half.unit - .1) < 1e-9);
  assert.deepEqual(viewBetween(a, {x:2, y:0, unit:1}, .5), {x:1, y:0, unit:1});
});

test('동네를 크게 보면 고른 날 길과 동 이름만 남는다', async () => {
  const read = async name => JSON.parse(await readFile('admin/features/dashboard/' + name, 'utf8'));
  const map = unpackMap(await read('location-map.json')), near = unpackNear(await read('location-near.json'));
  const route = trace(points([['2026-01-01T06:00', 35.5, 128.9], ['2026-01-01T09:00', 35.1577, 129.0592], ['2026-01-02T09:00', 35.1577, 129.0592], ['2026-01-02T09:05', 35.1650, 129.0650]]));
  const texts = [], colors = [];
  const ctx = new Proxy({measureText:text => ({width:text.length * 12}), fillText:text => texts.push(text), stroke() { colors.push(this.strokeStyle); }},
    {get:(target, key) => target[key] ?? (() => {}), set:(target, key, value) => { target[key] = value; return true; }});
  const day = route.legs[1].day, view = fitView(dayPlaces(route.legs, day), 300, 240, 30, 3);
  const draw = close => drawMap(ctx, {width:300, height:240, ratio:1, map, near, legs:route.legs, day, last:route.last, view, close, look:{route:'picked', rest:'rest', last:'red'}});
  draw(1);
  assert.ok(colors.includes('picked') && !colors.includes('rest'));
  assert.ok(texts.length && texts.every(name => /[동읍면가]$/.test(name)), texts.join());
  texts.length = 0; draw(.5);
  assert.deepEqual(texts, []);
});
