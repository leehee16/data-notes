-- 막대를 DB에서 만든다. 하루에 하나, 31일이 넘으면 오늘로 끝나는 7일에 하나. 방문자는 막대마다 한 사람을 한 번만 세므로 하루 숫자를 더해서는 7일 숫자가 되지 않는다.
create or replace function blog.visitor_report(p_days integer default null) returns jsonb language sql stable set search_path to '' as $$
  with today as (select (now() at time zone 'Asia/Seoul')::date as day),
  seen as materialized (
    select v.*, (v.viewed_at at time zone 'Asia/Seoul')::date as day, coalesce(f.referrer_host, '') as source
    from blog.page_view_details v join blog.page_views f on f.id = v.visit_id
    where v.viewed_at >= blog.days_ago_start(p_days)
  ), span as (
    select t.day as today, coalesce(p_days, t.day - (select min(day) from seen) + 1, 1) as days from today t
  ), step as (
    select s.*, case when s.days > 31 then 7 else 1 end as size from span s
  ), bar as (
    select greatest(s.today - (n + 1) * s.size + 1, s.today - s.days + 1) as from_day, s.today - n * s.size as to_day
    from step s, generate_series(0, (s.days - 1) / s.size) n
  ), post as (
    select path, count(distinct visitor_id) as visitors, count(*) filter (where counted) as views
    from seen where path like '/notes/_%' group by path
  )
  select jsonb_build_object(
    'visitors', (select count(distinct visitor_id) from seen),
    'views', (select count(*) from seen where counted),
    'bars', (select jsonb_agg(b order by b.from_day) from (
        select b.from_day, b.to_day, count(distinct s.visitor_id) as visitors, count(s.id) filter (where s.counted) as views
        from bar b left join seen s on s.day between b.from_day and b.to_day group by b.from_day, b.to_day) b),
    'sources', (select coalesce(jsonb_agg(s), '[]') from (select source as host, count(distinct visit_id) as visits from seen group by source) s),
    'posts', (select coalesce(jsonb_agg(jsonb_build_object('path', p.path, 'visitors', p.visitors, 'views', p.views,
        'sources', (select jsonb_agg(s) from (select source as host, count(distinct visit_id) as visits from seen where seen.path = p.path group by source) s)) order by p.views desc, p.path), '[]')
      from post p)
  )
$$;
comment on function blog.visitor_report(integer) is '작업공간 방문자 화면의 숫자. 오늘까지 p_days일(비우면 처음부터)의 방문자·조회·막대(하루 또는 7일)·들어온 곳별·글별';
