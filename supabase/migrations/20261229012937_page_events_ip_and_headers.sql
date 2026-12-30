-- hojin-apps(wdbkbzholdoenplilwni). 공개 레포(data-notes)에는 넣지 않는다.
-- 12-29 10:28 Hojin "일단 가져올 수 있는것들 저장하도록해": IP와, 요청에 딸려 온 방문자 정보를 원본에 더한다. 앞서 쌓인 줄은 비어 있다.
alter table blog.page_events add column ip_address inet, add column headers jsonb;
comment on column blog.page_events.ip_address is '접속한 IP. Vercel이 알려 준 값';
comment on column blog.page_events.headers is 'view에만. 요청 머리글 중 방문자에 대한 것을 받은 그대로. x-vercel-ip-…(IP로 찾은 지역·도시·위도·경도·시간대, 도시는 주소 글자로 바뀐 채), sec-ch-ua-…(기기 모델·운영체제 판), accept-language 등. 로그인 토큰과 쿠키는 없다';
comment on column blog.page_events.detail is '그 일의 값. view: 브라우저가 알려 준 title, navigation, languages, time_zone, screen_width, screen_height, viewport_width, viewport_height, pixel_ratio, touch_points, color_scheme, connection, device_memory, cpu_cores, platform, webdriver. leave: visible_seconds(이 페이지를 본 시간을 이어서 더한 초), scroll_percent(가장 아래까지 내린 곳, 0~100). click: element(누른 것의 모양 이름), name(공통 버튼에 적힌 글자). request: action(insert, update, upsert, delete, call, upload), target(표나 함수), op(기록 DB 창구에 시킨 일), status(답, 없으면 0)';
alter table blog.page_events drop constraint page_events_row_size,
  add constraint page_events_row_size check (octet_length(url) + coalesce(octet_length(referrer), 0) + coalesce(octet_length(country), 0) + coalesce(octet_length(user_agent), 0)
    + coalesce(octet_length(detail::text), 0) + coalesce(octet_length(headers::text), 0) <= 20000);
grant insert (ip_address, headers) on blog.page_events to anon, authenticated;
