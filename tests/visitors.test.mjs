import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {accountCells, accountColumns, audienceNames, audiences, barLabel, botName, browserName, clickName, countryName, daysAgoStart, daysSince, deviceName, durationText, isWorkspace, labelled, orEmpty, pageName, placeName, sourceName, stack, ticks, visitorName, visitsOf, whenText} from '../admin/features/visitors/visitors-logic.js';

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

test('함께 볼 때는 같은 이름을 더하고 visitor, bot, account의 몫을 차례대로 남긴다', () => {
  const page = (path, requests) => ({path, requests});
  const rows = stack([[page('/', 3)], [page('/robots.txt', 4), page('/', 5)], [page('/workspace/', 6), page('/things/', 0)]], row => row.path, 'requests');
  assert.deepEqual(rows.map(({name, value, parts}) => [name, value, parts]), [['/', 8, [3, 5, 0]], ['/workspace/', 6, [0, 0, 6]], ['/robots.txt', 4, [0, 4, 0]]]);
});

test('그래프의 눈금은 가장 큰 값을 담는 깔끔한 수, 가로 이름은 양 끝을 빼지 않고 몇 개만', () => {
  assert.deepEqual([0, 1, 3, 6, 78, 100, 101, 1234].map(most => ticks(most)[2]), [2, 2, 4, 6, 80, 100, 200, 2000]);
  const shown = length => Array.from({length}, (_, i) => i).filter(i => labelled(i, length));
  assert.deepEqual([shown(2), shown(7).length, shown(30)], [[0, 1], 7, [0, 5, 10, 15, 20, 25, 29]]);
});

test('작업공간 화면은 메뉴의 주소로 가린다', () => {
  const screens = ['/workspace/', '/things/', '/admin/?view=editor'];
  assert.deepEqual(['/things/', '/admin/?view=new', '/', '/notes/a/', '/robots.txt'].map(path => isWorkspace(path, screens)), [true, true, false, false, false]);
});

test('첫 기록부터의 날 수는 한국 날짜로 센다', () => {
  const now = Date.parse('2026-12-29T02:00:00Z');
  assert.deepEqual(['2026-12-29T00:00:00Z', '2026-12-28T15:00:00Z', '2026-12-28T14:59:00Z'].map(at => daysSince(at, now)), [1, 1, 2]);
});

test('기간의 첫 순간은 한국 시각 0시이고, daysSince가 그 날부터 days일로 센다', () => {
  const now = Date.parse('2026-12-29T02:00:00Z');
  assert.equal(daysAgoStart(1, now), '2026-12-29T00:00:00+09:00');
  assert.equal(daysAgoStart(7, now), '2026-12-23T00:00:00+09:00');
  assert.equal(daysSince('2026-12-22T15:00:00Z', now), 7);
  assert.equal(daysSince('2026-12-22T14:59:00Z', now), 8);
  assert.equal(daysAgoStart(30, now), '2026-11-30T00:00:00+09:00');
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

test('3축의 화면 이름은 수집 기준과 같은 영어 이름이고, visitor의 줄 이름은 번호로 부른다', () => {
  assert.deepEqual(audiences.map(audience => audienceNames[audience]), ['visitor', 'bot', 'account']);
  assert.equal(audienceNames.all, '전체');
  assert.equal(visitorName(12), 'visitor 12');
});

test('통계 화면 문구는 3축을 방문자·봇·계정 대신 visitor, bot, account로 부른다', async () => {
  const source = await readFile('admin/features/visitors/visitors.js', 'utf8');
  const code = source.split('\n').filter(line => !line.trim().startsWith('//')).join('\n');
  assert.doesNotMatch(code, /방문자|봇|계정/);
  assert.match(code, /'모든 account'/);
  assert.match(code, /label:'account'/);
});

test('account별 접근 표의 한 줄은 방문·조회·본 화면·평균 시간·스크롤·클릭/검색·최근 접근을 글자로 만든다', () => {
  const now = Date.parse('2026-12-28T01:00:00Z');
  assert.deepEqual(accountColumns, ['account', '방문', '조회', '본 화면', '평균 머문 시간', '평균 스크롤', '클릭 / 검색', '최근 접근']);
  assert.deepEqual(accountCells({visits:9, views:374, screens:17, seconds:90, scroll:46, clicks:1929, searches:2, last_visit_at:'2026-12-27T15:05:00Z'}, now), ['9', '374', '17', '1분 30초', '46%', '1,929 / 2', '오늘 00:05']);
  // 머문 시간과 스크롤을 잰 적이 없으면
  assert.deepEqual(accountCells({visits:0, views:0, screens:0, seconds:null, scroll:null, clicks:0, searches:0, last_visit_at:'2026-12-24T00:31:00Z'}, now), ['0', '0', '0', '-', '-', '0 / 0', '12.24 09:31']);
});

test('통계 화면은 account별 접근 표를 visit_accounts 함수로 읽고, 줄을 누르면 account 상세를 연다', async () => {
  const source = await readFile('admin/features/visitors/visitors.js', 'utf8');
  assert.match(source, /rpc\('visit_accounts', \{p_days:length\}\)/);
  assert.match(source, /openers\.account\(person\)/);
  assert.match(source, /aria-current/);
});

test('통계 물질화 뷰는 직접 열지 않고 권한 검사를 남긴 뷰로만 읽으며 5분마다 CONCURRENTLY 새로 고친다', async () => {
  const sql = await readFile('supabase/migrations/20261230064652_page_view_details_mv.sql', 'utf8');
  assert.match(sql, /create materialized view if not exists blog\.page_view_details_mv as\s/);
  assert.match(sql, /create unique index if not exists page_view_details_mv_id on blog\.page_view_details_mv \(id\);/);
  // 물질화 뷰는 RLS가 없으므로 anon·authenticated에 직접 열지 않는다
  assert.match(sql, /revoke all on blog\.page_view_details_mv from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /grant [^;]* on blog\.page_view_details_mv to (?:public|anon|authenticated)/);
  // page_events의 RLS(admin_read, visit_reader)와 같은 조건인 계정에만 보인다
  assert.match(sql, /create or replace view blog\.page_view_details\s+with \(security_invoker = false, security_barrier = true\) as\s+select [^;]*from blog\.page_view_details_mv\s+where \(select \(auth\.jwt\(\) -> 'app_metadata' -> 'blog_admin'\) = 'true'::jsonb\)\s+or \(select public\.workspace_owner\('visitors'\) = '5b797113-584b-42dd-9347-f527b4a45589'::uuid\);/);
  // 다시 적용해도 job이 하나만 남기고, 갱신은 읽기를 막지 않는 CONCURRENTLY다
  assert.match(sql, /cron\.unschedule\(j\.jobid\)/);
  assert.match(sql, /cron\.schedule\('refresh-page-view-details-mv', '\*\/5 \* \* \* \*', 'refresh materialized view concurrently blog\.page_view_details_mv'\)/);
});

test('보조 정보 조회는 실패해도 빈 목록으로 진행하고, 제목이 없으면 경로를 보여 준다', async () => {
  assert.deepEqual(await orEmpty(Promise.reject(new Error('drafts down'))), []);
  assert.deepEqual(await orEmpty(Promise.resolve([{id:1, title:'글'}])), [{id:1, title:'글'}]);
  assert.equal(pageName('/notes/published-1/', new Map()), '/notes/published-1/');
});
