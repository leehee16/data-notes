create index page_events_hit_id on blog.page_events ((detail->>'hit_id')) where event = 'view';
create index page_events_ip on blog.page_events (ip_address) where event = 'view';

-- 한 줄 = 연 페이지 하나, 또는 화면이 뜨지 않은 페이지 요청 하나
create view blog.page_visits with (security_invoker = true) as
with opened as (
  select d.id, d.viewed_at as visited_at, d.view_id, d.visit_id, d.visitor_id, d.visitor_number,
    coalesce(d.user_id, case when e.detail->>'login_user' ~ '^[0-9a-f-]{36}$' then (e.detail->>'login_user')::uuid end) as account_id,
    d.is_bot or coalesce(e.detail->>'webdriver' = 'true', false) as is_bot,
    d.host, d.path, d.referrer_host, d.country, d.user_agent, d.visible_seconds, d.scroll_percent, e.ip_address, e.headers, e.detail->>'hit_id' as hit_id
  from blog.page_view_details d join blog.page_events e on e.id = d.id
), rows as (
  select o.id, o.visited_at, true as is_view, h.id is not null as is_request, o.view_id, o.visit_id, o.visitor_id, o.visitor_number, o.account_id, o.is_bot,
    o.host, o.path, o.referrer_host, o.country, o.user_agent, o.visible_seconds, o.scroll_percent, o.headers
  from opened o left join blog.page_events h on h.event = 'hit' and h.view_id::text = o.hit_id
  union all
  select h.id, h.received_at, false, true, null, null, n.visitor_id, n.visitor_number, n.account_id, coalesce(n.is_bot, true),
    regexp_replace(substring(h.url from '^https?://([^/?]+)'), '^www\.', ''),
    split_part(regexp_replace(h.url, '^https?://[^/?]+', ''), '?', 1) || coalesce('?view=' || substring(h.url from '[?&]view=([^&]*)'), ''),
    nullif(regexp_replace(substring(h.referrer from '^https?://([^/?]+)'), '^www\.', ''), regexp_replace(substring(h.url from '^https?://([^/?]+)'), '^www\.', '')),
    h.country, h.user_agent, null, null, h.headers
  from blog.page_events h
  left join lateral (select o.visitor_id, o.visitor_number, o.account_id, o.is_bot from opened o where o.ip_address = h.ip_address and o.user_agent = h.user_agent
    order by abs(extract(epoch from o.visited_at - h.received_at)) limit 1) n on true
  where h.event = 'hit' and not exists (select 1 from blog.page_events v where v.event = 'view' and v.detail->>'hit_id' = h.view_id::text)
)
select r.id, r.visited_at, case when r.account_id is not null then 'account' when r.is_bot then 'bot' else 'visitor' end as audience,
  r.is_view, r.is_request, r.view_id, r.visit_id, r.account_id, r.visitor_id, r.visitor_number,
  case when r.account_id is null and r.is_bot then coalesce(substring(r.user_agent from '(?i)[\w.-]*(?:bot(?![a-z])|crawl|spider|slurp|headless|lighthouse|preview|claude|gpt|fetch|curl|wget|python|java/|go-http|node|axios|okhttp|dalvik)[\w.-]*'), r.user_agent, '') end as bot_name,
  r.host, r.path, r.referrer_host, r.country, r.headers->>'x-vercel-ip-city' as city, r.user_agent, r.visible_seconds, r.scroll_percent
from rows r;
comment on view blog.page_visits is '한 줄 = 연 페이지 하나, 또는 화면이 뜨지 않은 페이지 요청 하나. audience로 나눈다: account = 로그인한 브라우저, bot = 이름표가 봇이거나(page_view_details.is_bot) 자동 조종이거나 같은 IP와 이름표로 화면을 띄운 적이 없는 요청, visitor = 나머지';
comment on column blog.page_visits.is_view is '화면이 떴는지';
comment on column blog.page_visits.is_request is '서버에 온 요청이 적혀 있는지. 사이트 안에서 옮긴 것과 요청을 적기 전(12-29 11:23)의 줄은 아님';
revoke all on blog.page_visits from anon, public;
grant select on blog.page_visits to authenticated;

-- 통계 화면의 숫자 전부. p_audience: visitor, bot, account. p_account_id: 계정 탭에서 고른 계정
create function blog.visit_report(p_days integer, p_audience text, p_account_id uuid) returns jsonb language sql stable set search_path to '' as $$
  with seen as materialized (
    select v.*, (v.visited_at at time zone 'Asia/Seoul')::date as day, extract(hour from v.visited_at at time zone 'Asia/Seoul')::int as hour,
      coalesce(v.bot_name, v.visitor_id::text, v.account_id::text) as who
    from blog.page_visits v
    where v.audience = p_audience and v.host = 'hojinlee.com' and v.visited_at >= blog.days_ago_start(p_days) and (p_account_id is null or v.account_id = p_account_id)
  ), visit as (
    select s.visit_id, s.path, coalesce(f.referrer_host, '') as host from (select distinct visit_id, path from seen where visit_id is not null) s join blog.page_visits f on f.id = s.visit_id
  ), acts as (
    select e.event, e.view_id, e.detail from blog.page_events e join seen s on s.view_id = e.view_id where e.event in ('click', 'search')
  )
  select jsonb_build_object(
    'total', (select jsonb_build_object('people', count(distinct who), 'views', count(*) filter (where is_view), 'requests', count(*) filter (where is_request), 'seconds', coalesce(sum(visible_seconds), 0), 'timed', count(visible_seconds)) from seen),
    'bars', (select jsonb_agg(b order by b.from_day) from (
      select b.from_day, b.to_day, count(distinct s.who) as people, count(*) filter (where s.is_view) as views, count(*) filter (where s.is_request) as requests, coalesce(sum(s.visible_seconds), 0) as seconds, count(s.visible_seconds) as timed
      from blog.report_bars(p_days, (select min(day) from seen)) b left join seen s on s.day between b.from_day and b.to_day group by b.from_day, b.to_day) b),
    'pages', (select coalesce(jsonb_agg(p), '[]') from (
      select path, count(*) filter (where is_view) as views, count(*) filter (where is_request) as requests, coalesce(sum(visible_seconds), 0) as seconds, count(visible_seconds) as timed, round(avg(scroll_percent)) as scroll,
        (select coalesce(jsonb_agg(x), '[]') from (select host, count(distinct visit_id) as visits from visit where visit.path = seen.path group by host) x) as sources
      from seen group by path) p),
    'sources', (select coalesce(jsonb_agg(x), '[]') from (select host, count(distinct visit_id) as visits from visit group by host) x),
    'clicks', (select coalesce(jsonb_agg(x order by x.count desc), '[]') from (select coalesce(detail->>'name', detail->>'element') as name, detail->>'href' as href, count(*) as count from acts where event = 'click' group by 1, 2) x),
    'searches', (select coalesce(jsonb_agg(x order by x.count desc), '[]') from (select detail->>'q' as name, count(distinct view_id) as count from acts where event = 'search' and detail->>'q' <> '' group by 1) x),
    'hours', (select coalesce(jsonb_agg(x), '[]') from (select hour, count(*) filter (where is_view) as views, count(*) filter (where is_request) as requests, coalesce(sum(visible_seconds), 0) as seconds from seen group by hour) x),
    'agents', (select coalesce(jsonb_agg(x), '[]') from (select user_agent, count(*) filter (where is_view) as views, count(*) filter (where is_request) as requests, coalesce(sum(visible_seconds), 0) as seconds from seen group by user_agent) x),
    'places', (select coalesce(jsonb_agg(x), '[]') from (select country, city, count(*) filter (where is_view) as views, count(*) filter (where is_request) as requests, coalesce(sum(visible_seconds), 0) as seconds from seen group by country, city) x)
  )
$$;

-- 방문자나 봇 한 명이 한 줄. 방문자는 최근에 온 순서, 봇은 많이 온 순서
create function blog.visit_list(p_days integer, p_audience text) returns table (visitor_id uuid, bot_name text, visitor_number bigint, visits bigint, views bigint, requests bigint, last_visit_at timestamptz, referrer_host text, country text, city text, user_agent text)
language sql stable set search_path to '' as $$
  select (array_agg(v.visitor_id order by v.visited_at desc))[1], v.bot_name, min(v.visitor_number), count(distinct v.visit_id), count(*) filter (where v.is_view), count(*) filter (where v.is_request), max(v.visited_at),
    (array_agg(f.referrer_host order by v.visited_at desc))[1], (array_agg(v.country order by v.visited_at desc))[1], (array_agg(v.city order by v.visited_at desc))[1], (array_agg(v.user_agent order by v.visited_at desc))[1]
  from blog.page_visits v left join blog.page_visits f on f.id = v.visit_id
  where v.audience = p_audience and v.host = 'hojinlee.com' and v.visited_at >= blog.days_ago_start(p_days)
  group by v.bot_name, case when p_audience = 'visitor' then v.visitor_id end
  order by case when p_audience = 'bot' then greatest(count(*) filter (where v.is_view), count(*) filter (where v.is_request)) end desc, max(v.visited_at) desc
$$;

revoke all on function blog.visit_report(integer, text, uuid), blog.visit_list(integer, text) from public, anon;
grant execute on function blog.visit_report(integer, text, uuid), blog.visit_list(integer, text) to authenticated;
