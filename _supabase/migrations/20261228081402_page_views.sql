-- 공개 사이트를 연 기록. 사이트의 /visit/가 한 줄씩 넣고, 작업공간 '방문자' 화면이 읽는다.
create table blog.page_views (
  id bigint generated always as identity primary key,
  viewed_at timestamptz not null default now(),
  visitor_id uuid not null,
  path text not null check (path ~ '^/' and length(path) <= 300),
  referrer_host text check (referrer_host <> '' and length(referrer_host) <= 200)
);
create index page_views_viewed_at on blog.page_views (viewed_at);
create index page_views_visitor on blog.page_views (visitor_id, viewed_at);
comment on table blog.page_views is '공개 사이트를 연 기록. 한 줄 = 방문자 한 명이 페이지 하나를 한 번 연 것';
comment on column blog.page_views.viewed_at is '연 때';
comment on column blog.page_views.visitor_id is '방문자. 처음 왔을 때 그 브라우저에 만들어 둔 난수라 같은 브라우저면 같다';
comment on column blog.page_views.path is '연 페이지의 주소. 글은 /notes/<slug>/';
comment on column blog.page_views.referrer_host is '들어온 곳의 호스트(예: google.com). 바로 열었거나 사이트 안에서 옮겨 왔으면 비운다';

alter table blog.page_views enable row level security;
revoke all on blog.page_views from anon, authenticated;
grant all on blog.page_views to service_role;
grant insert (visitor_id, path, referrer_host) on blog.page_views to anon;
grant select on blog.page_views to authenticated;
create policy visitor_insert on blog.page_views for insert to anon with check (true);
create policy admin_read on blog.page_views for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);

-- 세는 규칙은 여기 한곳에만 있다. 30분 넘게 쉬었다 오면 새 방문이고, 같은 페이지를 30분 안에 다시 열면 조회로 세지 않는다.
create view blog.page_view_details with (security_invoker = true) as
select id, viewed_at, visitor_id, dense_rank() over (order by first_id) as visitor_number, path, referrer_host, counted,
  max(id) filter (where starts) over (partition by visitor_id order by viewed_at, id) as visit_id
from (
  select v.*, min(id) over (partition by visitor_id) as first_id,
    coalesce(viewed_at - lag(viewed_at) over (partition by visitor_id order by viewed_at, id) >= interval '30 minutes', true) as starts,
    coalesce(viewed_at - lag(viewed_at) over (partition by visitor_id, path order by viewed_at, id) >= interval '30 minutes', true) as counted
  from blog.page_views v
) seen;
comment on view blog.page_view_details is '연 기록에 세는 규칙을 더한 것. 한 줄 = blog.page_views 한 줄';
comment on column blog.page_view_details.visitor_number is '처음 온 차례대로 붙인 번호';
comment on column blog.page_view_details.counted is '조회로 세는 줄인지. 같은 방문자가 같은 페이지를 30분 안에 다시 연 것은 false';
comment on column blog.page_view_details.visit_id is '방문. 그 방문에서 처음 연 줄의 id. 30분 넘게 쉬었다 오면 새 방문';
revoke all on blog.page_view_details from anon, authenticated;
grant select on blog.page_view_details to authenticated;

-- 오늘까지 p_days일(한국 날짜). 비우면 처음부터.
create function blog.days_ago_start(p_days integer) returns timestamptz language sql stable set search_path to '' as $$
  select case when p_days is null then '-infinity'::timestamptz else ((now() at time zone 'Asia/Seoul')::date - (p_days - 1))::timestamp at time zone 'Asia/Seoul' end
$$;

create function blog.visitor_report(p_days integer default null) returns jsonb language sql stable set search_path to '' as $$
  with seen as materialized (
    select v.*, (v.viewed_at at time zone 'Asia/Seoul')::date as day, coalesce(f.referrer_host, '') as source
    from blog.page_view_details v join blog.page_views f on f.id = v.visit_id
    where v.viewed_at >= blog.days_ago_start(p_days)
  ), post as (
    select path, count(distinct visitor_id) as visitors, count(*) filter (where counted) as views
    from seen where path like '/notes/_%' group by path
  )
  select jsonb_build_object(
    'today', (now() at time zone 'Asia/Seoul')::date,
    'visitors', (select count(distinct visitor_id) from seen),
    'views', (select count(*) from seen where counted),
    'days', (select coalesce(jsonb_agg(d order by d.day), '[]') from (select day, count(distinct visitor_id) as visitors, count(*) filter (where counted) as views from seen group by day) d),
    'sources', (select coalesce(jsonb_agg(s), '[]') from (select source as host, count(distinct visit_id) as visits from seen group by source) s),
    'posts', (select coalesce(jsonb_agg(jsonb_build_object('path', p.path, 'title', d.title, 'visitors', p.visitors, 'views', p.views,
        'sources', (select jsonb_agg(s) from (select source as host, count(distinct visit_id) as visits from seen where seen.path = p.path group by source) s)) order by p.views desc, p.path), '[]')
      from post p left join blog.drafts d on p.path = '/notes/published-' || d.id || '/')
  )
$$;
comment on function blog.visitor_report(integer) is '작업공간 방문자 화면의 숫자. 오늘까지 p_days일(비우면 처음부터)의 방문자·조회·날짜별·들어온 곳별·글별';

-- 가장 최근에 온 사람부터. visits는 지금까지 온 횟수, posts는 마지막 방문에서 연 글 수
create function blog.visitor_list(p_days integer default null) returns table (visitor_id uuid, visitor_number bigint, visits bigint, last_visit_at timestamptz, referrer_host text, posts bigint)
language sql stable set search_path to '' as $$
  select v.visitor_id, min(v.visitor_number), count(distinct v.visit_id), min(v.viewed_at) filter (where v.visit_id = v.last_visit), max(v.referrer_host) filter (where v.id = v.last_visit),
    count(distinct v.path) filter (where v.visit_id = v.last_visit and v.path like '/notes/_%')
  from (select d.*, max(d.visit_id) over (partition by d.visitor_id) as last_visit from blog.page_view_details d) v
  group by v.visitor_id
  having max(v.viewed_at) >= blog.days_ago_start(p_days)
  order by 4 desc, 1
$$;
comment on function blog.visitor_list(integer) is '오늘까지 p_days일 안에 온 방문자 목록. 한 줄 = 방문자 한 명, 가장 최근에 온 사람부터';
revoke execute on function blog.days_ago_start(integer), blog.visitor_report(integer), blog.visitor_list(integer) from public, anon;
grant execute on function blog.days_ago_start(integer), blog.visitor_report(integer), blog.visitor_list(integer) to authenticated, service_role;
