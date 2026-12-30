-- hojin-apps(wdbkbzholdoenplilwni). 공개 레포(data-notes)에는 넣지 않는다.
-- 12-30 Hojin #294: 통계 account 탭에 account별 접근 집계 표를 둔다. account마다 한 줄.
-- 지금까지 방문 목록은 화면이 page_visits를 직접 읽어 account의 최근 줄만 골랐다(visit_list는 account를 나누지 않는다).
-- 그 읽기를 이 함수 하나로 대신해, 표의 숫자와 최근 방문의 마지막 시각·기기를 함께 준다.
create function blog.visit_accounts(p_days integer default null)
returns table (account_id uuid, visits bigint, views bigint, screens bigint, seconds numeric, scroll numeric, clicks bigint, searches bigint, last_visit_at timestamptz, user_agent text)
language sql stable set search_path to '' as $$
  with seen as materialized (
    select v.id, v.visited_at, v.is_view, v.visit_id, v.view_id, v.account_id, v.path, v.visible_seconds, v.scroll_percent, v.user_agent
    from blog.page_visits v
    where v.audience = 'account' and v.host = 'hojinlee.com' and v.visited_at >= blog.days_ago_start(p_days)
  ), acts as (
    select s.account_id, e.event, e.view_id
    from blog.page_events e join seen s on s.view_id = e.view_id
    where e.event in ('click', 'search') and (e.event = 'click' or coalesce(e.detail ->> 'q', '') <> '')
  ), total as (
    select s.account_id,
      count(distinct s.visit_id) as visits,
      count(*) filter (where s.is_view) as views,
      count(distinct s.path) filter (where s.is_view) as screens,
      round(avg(s.visible_seconds)) as seconds,
      round(avg(s.scroll_percent)) as scroll,
      max(s.visited_at) as last_visit_at,
      (array_agg(s.user_agent order by s.visited_at desc, s.id desc))[1] as user_agent
    from seen s group by s.account_id
  ), acted as (
    select a.account_id,
      count(*) filter (where a.event = 'click') as clicks,
      count(distinct a.view_id) filter (where a.event = 'search') as searches
    from acts a group by a.account_id
  )
  select t.account_id, t.visits, t.views, t.screens, t.seconds, t.scroll,
    coalesce(a.clicks, 0) as clicks, coalesce(a.searches, 0) as searches, t.last_visit_at, t.user_agent
  from total t left join acted a on a.account_id = t.account_id
  order by t.views desc, t.last_visit_at desc, t.account_id
$$;
comment on function blog.visit_accounts(integer) is '오늘까지 p_days일(비우면 처음부터) 안에 접근한 account마다 한 줄. 방문(세션)·조회(is_view)·본 화면(고유 path)·평균 머문 시간·평균 스크롤·클릭·검색·최근 접근 시각, 조회 많은 순. user_agent는 최근 접근의 것';
revoke all on function blog.visit_accounts(integer) from public, anon;
grant execute on function blog.visit_accounts(integer) to authenticated, service_role;
notify pgrst, 'reload schema';
