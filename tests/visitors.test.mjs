import test from 'node:test';
import assert from 'node:assert/strict';
import {barLabel, botName, bySource, countryName, deviceName, pageName, screenRows, sourceName, visitsOf, whenText} from '../admin/features/visitors/visitors-logic.js';

test('같은 이름의 들어온 곳은 더해서 많은 순서로', () => {
  assert.equal(sourceName(''), '직접 유입');
  assert.equal(sourceName('notgoogle.com'), 'notgoogle.com');
  assert.deepEqual(bySource([{host:'', visits:1}, {host:'google.com', visits:2}, {host:'google.co.kr', visits:1}, {host:'m.search.naver.com', visits:2}]),
    [{name:'구글', count:3}, {name:'네이버', count:2}, {name:'직접 유입', count:1}]);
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

test('한 사람의 기록은 방문마다 묶고 최근 방문이 먼저', () => {
  const at = (id, visit_id, path, referrer_host = null) => ({id, visit_id, path, referrer_host, viewed_at:`2026-12-28T0${id}:00:00Z`});
  const visits = visitsOf([at(1, 1, '/', 'google.com'), at(2, 1, '/notes/a/'), at(3, 1, '/'), at(5, 5, '/notes/a/')]);
  assert.deepEqual(visits.map(({source, pages}) => [source, pages.map(page => page.path)]), [['직접 유입', ['/notes/a/']], ['구글', ['/', '/notes/a/', '/']]]);
  assert.equal(pageName('/notes/a/', new Map([['/notes/a/', '가']])), '가');
  assert.equal(pageName('/', new Map()), '홈');
});

test('작업공간 화면은 많이 연 순서이고, 연 적 없는 화면은 0', () => {
  const features = [{href:'/workspace/', label:'대시보드'}, {href:'/clipboard/', label:'클립보드'}, {href:'/admin/?view=editor', label:'글 관리'}];
  const rows = [{path:'/clipboard/', views:3, last_viewed_at:'2026-12-28T01:00:00Z'}, {path:'/admin/?view=editor', views:5, last_viewed_at:'2026-12-28T02:00:00Z'}, {path:'/old/', views:1, last_viewed_at:'2026-12-20T02:00:00Z'}];
  assert.deepEqual(screenRows(rows, features).map(({name, views}) => [name, views]), [['글 관리', 5], ['클립보드', 3], ['/old/', 1], ['대시보드', 0]]);
});

test('나라와 기기는 한국어 이름으로, 모르면 비운다', () => {
  assert.deepEqual(['KR', 'US', 'XX', null, ''].map(countryName), ['대한민국', '미국', '', '', '']);
  const agents = ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'Mozilla/5.0 (X11; Linux x86_64)', 'Mozilla/5.0', null];
  assert.deepEqual(agents.map(deviceName), ['아이폰', '안드로이드', '윈도우', '맥', '리눅스', '', '']);
});

test('봇은 이름표에서 밝힌 이름으로', () => {
  const agents = ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-Agent/1.0) Chrome/159.0.0.0 Safari/537.36', 'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/159.0.8154.107 Safari/537.36',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'curl/8.5.0', 'Something/1', null];
  assert.deepEqual(agents.map(botName), ['Claude-Agent', 'HeadlessChrome', 'Googlebot', 'curl', 'Something/1', '이름표 없음']);
});
