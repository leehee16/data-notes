-- 서버에 온 요청(hit)과 검색(search)을 더하고, 로그인한 계정이면 누구든 적는다.
alter table blog.page_events drop constraint page_events_event_check;
alter table blog.page_events add constraint page_events_event_check check (event in ('hit','view','leave','click','search','request'));
-- 요청은 화면 코드가 돌기 전이라 방문자 번호가 없다.
alter table blog.page_events drop constraint page_events_one_viewer;
alter table blog.page_events add constraint page_events_one_viewer check (num_nonnulls(visitor_id, user_id) = case when event = 'hit' then 0 else 1 end);
drop policy admin_insert on blog.page_events;
create policy account_insert on blog.page_events for insert to authenticated with check (user_id = (select auth.uid()));
comment on table blog.page_events is '방문 원본. 한 줄 = 일어난 일 하나(서버에 온 페이지 요청, 페이지를 엶, 화면에서 사라짐, 누름, 찾음, 저장). 더하기만 하고 고치거나 지우지 않는다. 봇도 들어 있다';
comment on column blog.page_events.event is '일어난 일. hit = 서버에 페이지를 달라는 요청이 옴, view = 페이지가 화면에 보임, leave = 화면에서 사라짐(한 번 연 동안 여러 줄일 수 있음), click = 누름, search = 전체 글에서 찾거나 거름, request = 작업공간이 DB에 저장이나 함수 부르기를 보냄';
comment on column blog.page_events.view_id is '한 번 연 것의 번호. view와 leave, click, search, request를 잇는다. hit은 요청마다 새 번호이고, 그 요청으로 열린 view의 detail.hit_id와 같다';
comment on column blog.page_events.visitor_id is '방문자 난수. 서버가 심은 1년짜리 쿠키. 로그인한 줄과 hit은 비움';
comment on column blog.page_events.user_id is '로그인 계정. 방문자 줄과 hit은 비움';
comment on column blog.page_events.headers is 'view와 hit에만. 요청 머리글 중 방문자에 대한 것을 받은 그대로. x-vercel-ip-…(IP로 찾은 지역·도시·위도·경도·시간대, 도시는 주소 글자로 바뀐 채), sec-ch-ua-…(기기 모델·운영체제 판), accept-language 등. 로그인 토큰과 쿠키는 없다';
comment on column blog.page_events.url is '연 주소. 사이트 이름부터 물음표 뒤까지(# 뒤는 뺌). hit은 로그인할 때 한 번 쓰는 값(code, token 등)도 뺌';
comment on column blog.page_events.detail is '그 일의 값. hit: method. view: 브라우저가 알려 준 title, navigation, languages, time_zone, screen_width, screen_height, viewport_width, viewport_height, pixel_ratio, touch_points, color_scheme, connection, device_memory, cpu_cores, platform, webdriver와 hit_id(이 문서를 가져온 hit의 view_id. 사이트 안에서 옮긴 것은 없음). leave: visible_seconds(이 페이지를 본 시간을 이어서 더한 초), scroll_percent(가장 아래까지 내린 곳, 0~100). click: element(누른 것의 모양 이름), name(적힌 글자. 작업공간은 공통 버튼만), href(링크 주소). search: q, topic, sort 등 물음표 뒤의 값. request: action(insert, update, upsert, delete, call, upload), target(표나 함수), op(기록 DB 창구에 시킨 일), status(답, 없으면 0). login_user = 로그인이 낡은 채 공개 페이지를 본 브라우저의 계정';
