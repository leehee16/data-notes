-- hojin-apps(wdbkbzholdoenplilwni). 공개 레포(data-notes)에는 넣지 않는다.
-- 12-29 09:12 Hojin: 미리보기에서 연 것을 작업공간 숫자에서 뺀다. 원본 blog.page_events는 그대로 둔다.
-- 방문자 숫자와 같은 규칙: host = 'hojinlee.com'만 센다.

-- 1. 조회 규칙: 30분 안에 다시 연 것인지를 주소(host)마다 따로 본다. 미리보기에서 먼저 연 것 때문에 운영에서 연 것이 빠지지 않는다.
do $$
declare
  old text := 'PARTITION BY o.viewer, o.path ORDER BY';
  def text := pg_get_viewdef('blog.page_view_details'::regclass);
begin
  if (length(def) - length(replace(def, old, ''))) / length(old) <> 1 then raise exception 'page_view_details has changed'; end if;
  execute 'create or replace view blog.page_view_details with (security_invoker = true) as ' || replace(def, old, 'PARTITION BY o.viewer, o.host, o.path ORDER BY');
end $$;
comment on column blog.page_view_details.counted is '조회로 세는 줄인지. 같은 사람이 같은 주소의 같은 페이지를 30분 안에 다시 연 것은 한 번';

-- 2. 작업공간 탭의 숫자
create or replace function blog.workspace_report(p_days integer default null) returns jsonb language sql stable set search_path to '' as $$
  with seen as materialized (
    select v.*, (v.viewed_at at time zone 'Asia/Seoul')::date as day
    from blog.page_view_details v
    where v.user_id = (select auth.uid()) and v.counted and v.host = 'hojinlee.com' and v.viewed_at >= blog.days_ago_start(p_days)
  )
  select jsonb_build_object(
    'views', (select count(*) from seen),
    'bars', (select jsonb_agg(b order by b.from_day) from (
        select b.from_day, b.to_day, count(s.id) as views
        from blog.report_bars(p_days, (select min(day) from seen)) b left join seen s on s.day between b.from_day and b.to_day group by b.from_day, b.to_day) b),
    'screens', (select coalesce(jsonb_agg(s), '[]') from (select path, count(*) as views, max(viewed_at) as last_viewed_at from seen group by path) s)
  )
$$;
