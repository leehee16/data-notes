-- hojin-apps(wdbkbzholdoenplilwni)의 원본 방문 기록. 공개 레포(data-notes)에는 넣지 않는다.

-- 1. 원본: 더하기만 한다
create table blog.page_events (
  id bigint generated always as identity primary key,
  received_at timestamptz not null default now(),
  event text not null check (event in ('view', 'leave')),
  view_id uuid not null,
  visitor_id uuid,
  user_id uuid default auth.uid() references auth.users (id),
  url text not null,
  referrer text,
  country text,
  user_agent text,
  detail jsonb,
  constraint page_events_one_viewer check (num_nonnulls(visitor_id, user_id) = 1),
  constraint page_events_row_size check (octet_length(url) + coalesce(octet_length(referrer), 0) + coalesce(octet_length(country), 0) + coalesce(octet_length(user_agent), 0) + coalesce(octet_length(detail::text), 0) <= 10000)
);
comment on table blog.page_events is '방문 원본. 한 줄 = 브라우저에서 일어난 일 하나(페이지를 엶, 화면에서 사라짐). 더하기만 하고 고치거나 지우지 않는다. 봇도 들어 있다';
comment on column blog.page_events.id is '번호';
comment on column blog.page_events.received_at is 'DB가 받은 때';
comment on column blog.page_events.event is '일어난 일. view = 페이지가 화면에 보임, leave = 화면에서 사라짐(한 번 연 동안 여러 줄일 수 있음)';
comment on column blog.page_events.view_id is '한 번 연 것의 번호. view와 leave를 잇는다';
comment on column blog.page_events.visitor_id is '방문자 난수. 서버가 심은 1년짜리 쿠키. 로그인한 줄은 비움';
comment on column blog.page_events.user_id is '로그인 계정. 방문자 줄은 비움';
comment on column blog.page_events.url is '연 주소. 사이트 이름부터 물음표 뒤까지(# 뒤는 뺌)';
comment on column blog.page_events.referrer is '들어온 곳. 브라우저가 알려 준 그대로, 사이트 안에서 옮겼으면 바로 앞 주소. leave는 비움';
comment on column blog.page_events.country is '두 글자 나라. Vercel이 접속한 곳으로 알아낸 값';
comment on column blog.page_events.user_agent is '브라우저 이름표 그대로';
comment on column blog.page_events.detail is '그 일의 값. leave: visible_seconds(이 페이지를 본 시간을 이어서 더한 초), scroll_percent(가장 아래까지 내린 곳, 0~100)';

create unique index page_events_view on blog.page_events (view_id) where event = 'view';
create index page_events_leave on blog.page_events (view_id) where event = 'leave';
create index page_events_received_at on blog.page_events (received_at);

alter table blog.page_events enable row level security;
create policy visitor_insert on blog.page_events for insert to anon with check (user_id is null);
create policy admin_insert on blog.page_events for insert to authenticated
  with check (user_id = (select auth.uid()) and (select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);
create policy admin_read on blog.page_events for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);
revoke all on blog.page_events from anon, authenticated, service_role;
grant insert (event, view_id, visitor_id, url, referrer, country, user_agent, detail) on blog.page_events to anon;
grant insert (event, view_id, url, referrer, country, user_agent, detail) on blog.page_events to authenticated;
grant select on blog.page_events to authenticated, service_role;

-- 2. 앞서 쌓인 page_views를 옮긴다. 미리보기의 옛 코드가 계속 적으므로, 바뀔 때까지 새로 적힌 줄도 따라 넣는다.
insert into blog.page_events (received_at, event, view_id, visitor_id, user_id, url, referrer)
select viewed_at, 'view', gen_random_uuid(), visitor_id, user_id, path, referrer_host from blog.page_views order by viewed_at, id;

create function blog.copy_page_view() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  insert into blog.page_events (received_at, event, view_id, visitor_id, user_id, url, referrer)
  values (new.viewed_at, 'view', gen_random_uuid(), new.visitor_id, new.user_id, new.path, new.referrer_host);
  return null;
end $$;
revoke all on function blog.copy_page_view() from public, anon, authenticated;
create trigger copy_to_page_events after insert on blog.page_views for each row execute function blog.copy_page_view();

-- 3. 규칙: 한 줄 = 한 번 연 것. 봇, 세션, 조회 규칙은 여기 한 곳에만 있다. 앞의 아홉 칸은 있던 뷰와 같다.
create or replace view blog.page_view_details with (security_invoker = true) as
with happened as (
  -- leave는 연 사람(view)의 것으로 본다. 쿠키가 심기기 전에 떠나도 한 사람으로 이어진다.
  select e.id, e.received_at, e.event, e.view_id, v.visitor_id, v.user_id, coalesce(v.visitor_id, v.user_id) as viewer,
    e.url, e.referrer, e.country, e.user_agent,
    -- 숫자가 아닌 값이 들어와도 뷰가 멈추지 않게 숫자만 읽는다.
    case when jsonb_typeof(e.detail -> 'visible_seconds') = 'number' then least(greatest((e.detail ->> 'visible_seconds')::numeric, 0), 2592000) end as visible_seconds,
    case when jsonb_typeof(e.detail -> 'scroll_percent') = 'number' then least(greatest((e.detail ->> 'scroll_percent')::numeric, 0), 100) end as scroll_percent
  from blog.page_events e join blog.page_events v on v.view_id = e.view_id and v.event = 'view'
), timed as (
  select h.*,
    -- 세션: 30분 넘게 아무 일이 없으면 새로 시작. 읽고 있던 시간은 쉰 것으로 보지 않는다.
    coalesce(h.received_at - make_interval(secs => coalesce(h.visible_seconds, 0)::float8)
      - lag(h.received_at) over (partition by h.viewer order by h.received_at, h.id) >= interval '30 minutes', true) as starts
  from happened h
), grouped as (
  select t.*, count(*) filter (where t.starts) over (partition by t.viewer order by t.received_at, t.id) as session_number from timed t
), numbered as (
  select g.*, min(g.id) filter (where g.event = 'view') over (partition by g.viewer, g.session_number) as session_id from grouped g
), opened as (
  select n.*,
    -- 사이트가 주소에서 화면을 가르는 데 쓰는 view만 남기고 물음표 뒤는 뗀다.
    split_part(regexp_replace(n.url, '^https?://[^/?]+', ''), '?', 1) || coalesce('?view=' || substring(n.url from '[?&]view=([^&]*)'), '') as path,
    regexp_replace(substring(n.url from '^https?://([^/?]+)'), '^www\.', '') as host,
    regexp_replace(coalesce(substring(n.referrer from '^https?://([^/?]+)'), n.referrer), '^www\.', '') as from_host,
    -- 봇: 브라우저 이름표에 봇이나 프로그램이라고 적혔거나, 브라우저 모양이 아닌 것. 로그인한 줄은 보지 않는다.
    n.user_id is null and (n.user_agent is null or n.user_agent !~* '^mozilla/' or n.user_agent ~*
      'bot\M|crawl|spider|slurp|headless|lighthouse|preview|claude|gpt|fetch|curl|wget|python|java/|go-http|node|axios|okhttp|dalvik|compatible;') as is_bot
  from numbered n where n.event = 'view'
), ranked as (
  select o.*, min(o.id) over (partition by o.viewer) as first_id,
    -- 조회: 같은 사람이 같은 페이지를 30분 안에 다시 연 것은 한 번
    coalesce(o.received_at - lag(o.received_at) over (partition by o.viewer, o.path order by o.received_at, o.id) >= interval '30 minutes', true) as counted
  from opened o
)
select r.id, r.received_at as viewed_at, r.visitor_id,
  case when r.visitor_id is not null and not r.is_bot then dense_rank() over (partition by r.visitor_id is null, r.is_bot order by r.first_id) end as visitor_number,
  r.path, case when r.from_host is distinct from r.host then nullif(r.from_host, '') end as referrer_host,
  r.counted, r.session_id as visit_id, r.user_id,
  r.session_id, r.view_id, r.host, r.url, r.referrer, r.country, r.user_agent, r.is_bot,
  l.visible_seconds, l.scroll_percent
from ranked r left join lateral (
  select h.visible_seconds, h.scroll_percent from happened h where h.view_id = r.view_id and h.event = 'leave' order by h.received_at desc, h.id desc limit 1
) l on true;
comment on view blog.page_view_details is '한 줄 = 페이지를 한 번 연 것. page_events에서 세션(30분), 조회(30분), 봇 규칙으로 뽑는다. 규칙을 고치면 지난 줄까지 다시 나온다';

-- 4. 세션: 한 줄 = 한 번 와서 머문 동안
create view blog.visit_sessions with (security_invoker = true) as
select session_id, visitor_id, user_id, min(viewed_at) as started_at, count(*) filter (where counted) as views,
  sum(visible_seconds) as visible_seconds, (array_agg(referrer order by viewed_at, id))[1] as referrer, (array_agg(host order by viewed_at, id))[1] as host, bool_or(is_bot) as is_bot
from blog.page_view_details group by session_id, visitor_id, user_id;
comment on view blog.visit_sessions is '한 줄 = 한 번 와서 머문 동안(세션). session_id는 그 세션에서 처음 연 것의 page_events.id';
revoke all on blog.visit_sessions from anon, authenticated, service_role;
grant select on blog.visit_sessions to authenticated, service_role;

-- 5. '방문자' 화면이 읽는 함수: page_views를 읽던 곳을 바꾸고, 방문자 숫자에서 봇과 미리보기 주소를 뺀다. 나머지는 그대로다.
create or replace function blog.visitor_report(p_days integer default null) returns jsonb language sql stable set search_path to '' as $$
  with seen as materialized (
    select v.*, (v.viewed_at at time zone 'Asia/Seoul')::date as day, coalesce(f.referrer_host, '') as source
    from blog.page_view_details v join blog.page_view_details f on f.id = v.visit_id
    where v.visitor_id is not null and not v.is_bot and v.host = 'hojinlee.com' and v.viewed_at >= blog.days_ago_start(p_days)
  ), post as (
    select path, count(distinct visitor_id) as visitors, count(*) filter (where counted) as views
    from seen where path like '/notes/_%' group by path
  )
  select jsonb_build_object(
    'visitors', (select count(distinct visitor_id) from seen),
    'views', (select count(*) from seen where counted),
    'bars', (select jsonb_agg(b order by b.from_day) from (
        select b.from_day, b.to_day, count(distinct s.visitor_id) as visitors, count(s.id) filter (where s.counted) as views
        from blog.report_bars(p_days, (select min(day) from seen)) b left join seen s on s.day between b.from_day and b.to_day group by b.from_day, b.to_day) b),
    'sources', (select coalesce(jsonb_agg(s), '[]') from (select source as host, count(distinct visit_id) as visits from seen group by source) s),
    'posts', (select coalesce(jsonb_agg(jsonb_build_object('path', p.path, 'visitors', p.visitors, 'views', p.views,
        'sources', (select jsonb_agg(s) from (select source as host, count(distinct visit_id) as visits from seen where seen.path = p.path group by source) s)) order by p.views desc, p.path), '[]')
      from post p)
  )
$$;

create or replace function blog.visitor_list(p_days integer default null)
returns table (visitor_id uuid, visitor_number bigint, visits bigint, last_visit_at timestamptz, referrer_host text, posts bigint) language sql stable set search_path to '' as $$
  select v.visitor_id, min(v.visitor_number), count(distinct v.visit_id), min(v.viewed_at) filter (where v.visit_id = v.last_visit), max(v.referrer_host) filter (where v.id = v.last_visit),
    count(distinct v.path) filter (where v.visit_id = v.last_visit and v.path like '/notes/_%')
  from (select d.*, max(d.visit_id) over (partition by d.visitor_id) as last_visit from blog.page_view_details d
    where d.visitor_id is not null and not d.is_bot and d.host = 'hojinlee.com') v
  group by v.visitor_id
  having max(v.viewed_at) >= blog.days_ago_start(p_days)
  order by 4 desc, 1
$$;
