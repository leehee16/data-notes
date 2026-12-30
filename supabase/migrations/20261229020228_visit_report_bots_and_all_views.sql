-- hojin-apps(wdbkbzholdoenplilwni). 공개 레포(data-notes)에는 넣지 않는다.
-- 12-29 11:00 Hojin "봇은 봇으로 나누어서 보여주면 되잖아. 왜 자꾸 왜곡해": 봇을 빼지 않고 따로 세고, 30분 안에 다시 연 것도 연 만큼 센다.
-- 지금 운영 화면은 visitor_report·visitor_list·workspace_report를 그대로 쓴다. 새 화면이 운영에 나가면 그 셋을 지운다.
create function blog.visit_report(p_days integer default null, p_bot boolean default false) returns jsonb language sql stable set search_path to '' as $$
  with seen as materialized (
    select v.*, (v.viewed_at at time zone 'Asia/Seoul')::date as day, coalesce(f.referrer_host, '') as source
    from blog.page_view_details v join blog.page_view_details f on f.id = v.visit_id
    where v.visitor_id is not null and v.is_bot = p_bot and v.host = 'hojinlee.com' and v.viewed_at >= blog.days_ago_start(p_days)
  ), post as (
    select path, count(distinct visitor_id) as visitors, count(*) as views
    from seen where path like '/notes/_%' group by path
  )
  select jsonb_build_object(
    'visitors', (select count(distinct visitor_id) from seen),
    'views', (select count(*) from seen),
    'bars', (select jsonb_agg(b order by b.from_day) from (
        select b.from_day, b.to_day, count(distinct s.visitor_id) as visitors, count(s.id) as views
        from blog.report_bars(p_days, (select min(day) from seen)) b left join seen s on s.day between b.from_day and b.to_day group by b.from_day, b.to_day) b),
    'sources', (select coalesce(jsonb_agg(s), '[]') from (select source as host, count(distinct visit_id) as visits from seen group by source) s),
    'posts', (select coalesce(jsonb_agg(jsonb_build_object('path', p.path, 'visitors', p.visitors, 'views', p.views,
        'sources', (select jsonb_agg(s) from (select source as host, count(distinct visit_id) as visits from seen where seen.path = p.path group by source) s)) order by p.views desc, p.path), '[]')
      from post p)
  )
$$;
comment on function blog.visit_report(integer, boolean) is '통계 화면의 숫자. p_bot이 false면 방문자, true면 봇. 오늘까지 p_days일(비우면 처음부터)의 수·조회(연 만큼)·막대·들어온 곳별·글별';

create function blog.visit_list(p_days integer default null, p_bot boolean default false)
returns table (visitor_id uuid, visitor_number bigint, is_bot boolean, visits bigint, last_visit_at timestamptz, referrer_host text, posts bigint, country text, user_agent text)
language sql stable set search_path to '' as $$
  select v.visitor_id, min(v.visitor_number), p_bot, count(distinct v.visit_id), min(v.viewed_at) filter (where v.visit_id = v.last_visit), max(v.referrer_host) filter (where v.id = v.last_visit),
    count(distinct v.path) filter (where v.visit_id = v.last_visit and v.path like '/notes/_%'),
    max(v.country) filter (where v.id = v.last_visit), max(v.user_agent) filter (where v.id = v.last_visit)
  from (select d.*, max(d.visit_id) over (partition by d.visitor_id) as last_visit from blog.page_view_details d
    where d.visitor_id is not null and d.is_bot = p_bot and d.host = 'hojinlee.com') v
  group by v.visitor_id
  having max(v.viewed_at) >= blog.days_ago_start(p_days)
  order by 5 desc, 1
$$;
comment on function blog.visit_list(integer, boolean) is '오늘까지 p_days일 안에 온 방문자(p_bot이 true면 봇) 목록. 한 줄 = 하나, 가장 최근에 온 것부터';

create function blog.workspace_views(p_days integer default null) returns jsonb language sql stable set search_path to '' as $$
  with seen as materialized (
    select v.*, (v.viewed_at at time zone 'Asia/Seoul')::date as day
    from blog.page_view_details v
    where v.user_id = (select auth.uid()) and v.host = 'hojinlee.com' and v.viewed_at >= blog.days_ago_start(p_days)
  )
  select jsonb_build_object(
    'views', (select count(*) from seen),
    'bars', (select jsonb_agg(b order by b.from_day) from (
        select b.from_day, b.to_day, count(s.id) as views
        from blog.report_bars(p_days, (select min(day) from seen)) b left join seen s on s.day between b.from_day and b.to_day group by b.from_day, b.to_day) b),
    'screens', (select coalesce(jsonb_agg(s), '[]') from (select path, count(*) as views, max(viewed_at) as last_viewed_at from seen group by path) s)
  )
$$;
comment on function blog.workspace_views(integer) is '통계 화면 작업공간 탭의 숫자. 지금 로그인한 계정이 오늘까지 p_days일(비우면 처음부터) 동안 화면을 연 횟수(연 만큼)·막대·화면별';

revoke execute on function blog.visit_report(integer, boolean), blog.visit_list(integer, boolean), blog.workspace_views(integer) from public, anon;
grant execute on function blog.visit_report(integer, boolean), blog.visit_list(integer, boolean), blog.workspace_views(integer) to authenticated, service_role;
