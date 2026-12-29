import test from 'node:test';
import assert from 'node:assert/strict';
import {barLabel, botName, browserName, clickName, countryName, daysSince, deviceName, durationText, hourBars, pageName, placeName, sourceName, stack, visitsOf, whenText} from '../admin/features/visitors/visitors-logic.js';

test('같은 이름의 들어온 곳은 더해서 많은 순서로', () => {
  assert.equal(sourceName(''), '직접 유입');
  assert.equal(sourceName('notgoogle.com'), 'notgoogle.com');
  const visits = [{host:'', visits:1}, {host:'google.com', visits:2}, {host:'google.co.kr', visits:1}, {host:'m.search.naver.com', visits:2}];
  assert.deepEqual(stack([visits], row => sourceName(row.host), 'visits').map(({name, value}) => [name, value]), [['구글', 3], ['네이버', 2], ['직접 유입', 1]]);
});

test('날짜와 시각은 한국 시각', () => {
  const now = Date.parse('2026-12-28T01:00:00Z');
  assert.equal(whenText('2026-12-27T15:05:00Z', now), '오늘 00:05');
  assert.equal(whenText('2026-12-27T14:59:00Z', now), '어제 23:59');
  assert.equal(whenText('2026-12-24T00:31:00Z', now), '12.24 09:31');
  assert.equal(whenText('2025-12-24T00:31:00Z', now), '2025.12.24 09:31');
  assert.equal(barLabel({from_day:'2026-12-28', to_day:'2026-12-28'}), '12.28');
  assert.equal(barLabel({from_day:'2026-12-01', to_day:'2026-12-07'}), '12.1~12.7');
});

test('한 사람의 기록은 방문마다 묶고 최근 방문이 먼저. 누른 것과 찾은 말은 그 페이지에', () => {
  const at = (id, visit_id, path, referrer_host = null) => ({id, view_id:'v' + id, visit_id, path, referrer_host, visited_at:`2026-12-28T0${id}:00:00Z`});
  const click = {view_id:'v2', event:'click', detail:{name:'GitHub'}};
  const visits = visitsOf([at(1, 1, '/', 'google.com'), at(2, 1, '/notes/a/'), at(3, 1, '/'), at(5, 5, '/notes/a/')], [click]);
  assert.deepEqual(visits.map(({source, pages}) => [source, pages.map(page => page.path)]), [['직접 유입', ['/notes/a/']], ['구글', ['/', '/notes/a/', '/']]]);
  assert.deepEqual(visits[1].pages.map(({acts}) => acts), [[], [click], []]);
  assert.equal(pageName('/notes/a/', new Map([['/notes/a/', '가']])), '가');
  assert.equal(pageName('/', new Map()), '홈');
});

test('함께 볼 때는 같은 이름을 더하고 방문자, 봇, 계정의 몫을 차례대로 남긴다', () => {
  const page = (path, requests) => ({path, requests});
  const rows = stack([[page('/', 3)], [page('/robots.txt', 4), page('/', 5)], [page('/workspace/', 6), page('/things/', 0)]], row => row.path, 'requests');
  assert.deepEqual(rows.map(({name, value, parts}) => [name, value, parts]), [['/', 8, [3, 5, 0]], ['/workspace/', 6, [0, 0, 6]], ['/robots.txt', 4, [0, 4, 0]]]);
  assert.deepEqual(hourBars([[{hour:5, requests:1}], [], [{hour:5, requests:2}]], 'requests')[5], {label:'5시', parts:[1, 0, 2]});
});

test('첫 기록부터의 날 수는 한국 날짜로 센다', () => {
  const now = Date.parse('2026-12-29T02:00:00Z');
  assert.deepEqual(['2026-12-29T00:00:00Z', '2026-12-28T15:00:00Z', '2026-12-28T14:59:00Z'].map(at => daysSince(at, now)), [1, 1, 2]);
});

test('글자 없이 쌓인 클릭은 종류로 부른다', () => {
  assert.deepEqual(['button.buy-link.buy-name', 'input.control.buy-memo', 'a.card', 'GitHub', '주문'].map(clickName), ['버튼', '입력칸', '링크', 'GitHub', '주문']);
});

test('머문 시간과 장소', () => {
  assert.deepEqual([0, 48, 100, 814, 3136, 3600, 7500].map(durationText), ['0초', '48초', '1분 40초', '13분', '52분', '1시간', '2시간 5분']);
  assert.deepEqual([{city:'San%20Jose', country:'US'}, {city:null, country:'KR'}, {city:null, country:null}].map(placeName), ['San Jose · 미국', '대한민국', '알 수 없음']);
});

test('나라와 기기는 한국어 이름으로, 모르면 비운다', () => {
  assert.deepEqual(['KR', 'US', 'XX', null, ''].map(countryName), ['대한민국', '미국', '', '', '']);
  const agents = ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'Mozilla/5.0 (X11; Linux x86_64)', 'Mozilla/5.0', null];
  assert.deepEqual(agents.map(deviceName), ['아이폰', '안드로이드', '윈도우', '맥', '리눅스', '', '']);
});

test('브라우저는 크롬과 이름을 같이 적는 것부터 본다', () => {
  const agents = ['Chrome/156.0.0.0 Whale/5.41 Safari/537.36', 'Chrome/125.0 Safari/537.36 Edg/125.0', 'SamsungBrowser/29.0 Chrome/136 Safari/537', 'Chrome/156.0.0.0 Safari/537.36', 'Version/27.2 Mobile/15E148 Safari/604.1', 'curl/8', null];
  assert.deepEqual(agents.map(browserName), ['웨일', '엣지', '삼성 인터넷', '크롬', '사파리', '', '']);
});

test('봇은 밝힌 이름으로, 브라우저 이름표를 쓴 것은 브라우저와 기기로', () => {
  assert.deepEqual(['Claude-User', 'Mozilla/5.0 (Windows NT 10.0) Chrome/125 Safari/537', 'Mozilla/5.0', 'Something/1', '', null].map(botName), ['Claude-User', '크롬 · 윈도우', 'Mozilla/5.0', 'Something/1', '이름표 없음', '이름표 없음']);
});
