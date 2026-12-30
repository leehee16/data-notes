-- 작업공간을 연 기록도 같은 표에 적는다. 한 줄은 방문자(visitor_id) 아니면 로그인한 계정(user_id), 둘 중 하나가 연 것이다.
alter table blog.page_views alter column visitor_id drop not null;
alter table blog.page_views add column user_id uuid default auth.uid() references auth.users (id) on delete cascade;
alter table blog.page_views add constraint page_views_one_viewer check (num_nonnulls(visitor_id, user_id) = 1);
create index page_views_user on blog.page_views (user_id, viewed_at) where user_id is not null;
comment on table blog.page_views is '사이트를 연 기록. 한 줄 = 방문자나 로그인한 계정 하나가 페이지 하나를 한 번 연 것';
comment on column blog.page_views.visitor_id is '방문자. 처음 왔을 때 그 브라우저에 만들어 둔 난수라 같은 브라우저면 같다. 로그인한 계정이 연 줄은 비운다';
comment on column blog.page_views.user_id is '작업공간을 연 로그인 계정. 넣을 때 저절로 적힌다. 방문자가 연 줄은 비운다';
comment on column blog.page_views.path is '연 페이지의 주소. 글은 /notes/<slug>/, 작업공간 화면은 메뉴의 주소(예: /clipboard/)';
grant insert (path) on blog.page_views to authenticated;
create policy admin_insert on blog.page_views for insert to authenticated
  with check (user_id = (select auth.uid()) and (select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);

create or replace view blog.page_view_details with (security_invoker = true) as
select id, viewed_at, visitor_id, case when visitor_id is not null then dense_rank() over (partition by visitor_id is null order by first_id) end as visitor_number, path, referrer_host, counted,
  max(id) filter (where starts) over (partition by viewer order by viewed_at, id) as visit_id, user_id
from (
  select v.*, min(id) over (partition by viewer) as first_id,
    coalesce(viewed_at - lag(viewed_at) over (partition by viewer order by viewed_at, id) >= interval '30 minutes', true) as starts,
    coalesce(viewed_at - lag(viewed_at) over (partition by viewer, path order by viewed_at, id) >= interval '30 minutes', true) as counted
  from (select *, coalesce(visitor_id, user_id) as viewer from blog.page_views) v
) seen;
comment on column blog.page_view_details.visitor_number is '방문자가 처음 온 차례대로 붙인 번호. 로그인한 계정이 연 줄은 비운다';
comment on column blog.page_view_details.counted is '조회로 세는 줄인지. 같은 사람이 같은 페이지를 30분 안에 다시 연 것은 false';
comment on column blog.page_view_details.user_id is '작업공간을 연 로그인 계정';

-- 막대 하나의 첫날과 끝날. 하루에 하나, 31일이 넘으면 오늘로 끝나는 7일에 하나. p_days를 비우면 p_first부터 오늘까지
create function blog.report_bars(p_days integer, p_first date) returns table (from_day date, to_day date) language sql stable set search_path to '' as $$
  select greatest(s.today - (n + 1) * s.size + 1, s.today - s.days + 1), s.today - n * s.size
  from (select t.today, t.days, case when t.days > 31 then 7 else 1 end as size
    from (select d.today, coalesce(p_days, d.today - p_first + 1, 1) as days from (select (now() at time zone 'Asia/Seoul')::date as today) d) t) s,
    generate_series(0, (s.days - 1) / s.size) n
$$;

create or replace function blog.visitor_report(p_days integer default null) returns jsonb language sql stable set search_path to '' as $$
  with seen as materialized (
    select v.*, (v.viewed_at at time zone 'Asia/Seoul')::date as day, coalesce(f.referrer_host, '') as source
    from blog.page_view_details v join blog.page_views f on f.id = v.visit_id
    where v.visitor_id is not null and v.viewed_at >= blog.days_ago_start(p_days)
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

create or replace function blog.visitor_list(p_days integer default null) returns table (visitor_id uuid, visitor_number bigint, visits bigint, last_visit_at timestamptz, referrer_host text, posts bigint)
language sql stable set search_path to '' as $$
  select v.visitor_id, min(v.visitor_number), count(distinct v.visit_id), min(v.viewed_at) filter (where v.visit_id = v.last_visit), max(v.referrer_host) filter (where v.id = v.last_visit),
    count(distinct v.path) filter (where v.visit_id = v.last_visit and v.path like '/notes/_%')
  from (select d.*, max(d.visit_id) over (partition by d.visitor_id) as last_visit from blog.page_view_details d where d.visitor_id is not null) v
  group by v.visitor_id
  having max(v.viewed_at) >= blog.days_ago_start(p_days)
  order by 4 desc, 1
$$;

create function blog.workspace_report(p_days integer default null) returns jsonb language sql stable set search_path to '' as $$
  with seen as materialized (
    select v.*, (v.viewed_at at time zone 'Asia/Seoul')::date as day
    from blog.page_view_details v where v.user_id = (select auth.uid()) and v.counted and v.viewed_at >= blog.days_ago_start(p_days)
  )
  select jsonb_build_object(
    'views', (select count(*) from seen),
    'bars', (select jsonb_agg(b order by b.from_day) from (
        select b.from_day, b.to_day, count(s.id) as views
        from blog.report_bars(p_days, (select min(day) from seen)) b left join seen s on s.day between b.from_day and b.to_day group by b.from_day, b.to_day) b),
    'screens', (select coalesce(jsonb_agg(s), '[]') from (select path, count(*) as views, max(viewed_at) as last_viewed_at from seen group by path) s)
  )
$$;
comment on function blog.workspace_report(integer) is '작업공간 탭의 숫자. 지금 로그인한 계정이 오늘까지 p_days일(비우면 처음부터) 동안 화면을 연 횟수·막대·화면별';
revoke execute on function blog.report_bars(integer, date), blog.workspace_report(integer) from public, anon;
grant execute on function blog.report_bars(integer, date), blog.workspace_report(integer) to authenticated, service_role;
