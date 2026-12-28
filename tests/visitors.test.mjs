import test from 'node:test';
import assert from 'node:assert/strict';
import {referrerHost, visitRow} from '../lib/visit.js';
import {barLabel, bySource, pageName, screenRows, sourceName, visitsOf, whenText} from '../admin/features/visitors/visitors-logic.js';

const visitor = '3f0c1d2e-aaaa-4bbb-8ccc-0123456789ab', host = 'hojinlee.com';
const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const row = (sent, userAgent = phone) => visitRow(JSON.stringify({visitor, path:'/', referrer:'', ...sent}), {userAgent, host});

test('공개 페이지를 연 것만 한 줄이 된다', () => {
  assert.deepEqual(row({path:'/notes/duplicate-events/', referrer:'https://www.google.com/'}),
    {slug:'duplicate-events', row:{visitor_id:visitor, path:'/notes/duplicate-events/', referrer_host:'google.com'}});
  assert.equal(row({path:'/'}).row.referrer_host, null);
  assert.equal(row({path:'/notes/'}).slug, null);
  for (const path of ['/admin/', '/notes/a/b/', '/notes/a', 'https://x.com/', '/notes/a/?q=1', '/notes/%E0/', null]) assert.equal(row({path}), null, String(path));
  assert.equal(row({visitor:'me'}), null);
  for (const text of ['', '{', 'null', '3']) assert.equal(visitRow(text, {userAgent:phone, host}), null);
});

test('봇과 프로그램은 세지 않고 사람이 쓰는 브라우저는 센다', () => {
  for (const agent of [null, '', 'curl/8.1', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/140.0 Safari/537.36', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0)']) assert.equal(row({}, agent), null, agent);
  for (const agent of [phone, phone + ' KAKAOTALK 25.9.0', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Linux; Android 16; SM-S931N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36 NAVER(inapp; search; 2000; 12.9.1)']) assert.ok(row({}, agent), agent);
});

test('들어온 곳은 다른 사이트일 때만 적는다', () => {
  assert.equal(referrerHost('https://search.naver.com/search?q=1', host), 'search.naver.com');
  for (const from of ['', undefined, 'https://hojinlee.com/notes/', 'https://www.hojinlee.com/', 'abc']) assert.equal(referrerHost(from, host), null);
});

test('같은 이름의 들어온 곳은 더해서 많은 순서로', () => {
  assert.equal(sourceName(''), '바로 열기');
  assert.equal(sourceName('notgoogle.com'), 'notgoogle.com');
  assert.deepEqual(bySource([{host:'', visits:1}, {host:'google.com', visits:2}, {host:'google.co.kr', visits:1}, {host:'m.search.naver.com', visits:2}]),
    [{name:'구글', count:3}, {name:'네이버', count:2}, {name:'바로 열기', count:1}]);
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
  const at = (id, visit_id, path, counted = true, referrer_host = null) => ({id, visit_id, path, counted, referrer_host, viewed_at:`2026-12-28T0${id}:00:00Z`});
  const visits = visitsOf([at(1, 1, '/', true, 'google.com'), at(2, 1, '/notes/a/'), at(3, 1, '/', false), at(5, 5, '/notes/a/')]);
  assert.deepEqual(visits.map(({source, pages}) => [source, pages.map(page => page.path)]), [['바로 열기', ['/notes/a/']], ['구글', ['/', '/notes/a/']]]);
  assert.equal(pageName('/notes/a/', new Map([['/notes/a/', '가']])), '가');
  assert.equal(pageName('/', new Map()), '홈');
});

test('작업공간 화면은 많이 연 순서이고, 연 적 없는 화면은 0', () => {
  const features = [{href:'/workspace/', label:'대시보드'}, {href:'/clipboard/', label:'클립보드'}, {href:'/admin/?view=editor', label:'글 관리'}];
  const rows = [{path:'/clipboard/', views:3, last_viewed_at:'2026-12-28T01:00:00Z'}, {path:'/admin/?view=editor', views:5, last_viewed_at:'2026-12-28T02:00:00Z'}, {path:'/old/', views:1, last_viewed_at:'2026-12-20T02:00:00Z'}];
  assert.deepEqual(screenRows(rows, features).map(({name, views}) => [name, views]), [['글 관리', 5], ['클립보드', 3], ['/old/', 1], ['대시보드', 0]]);
});
