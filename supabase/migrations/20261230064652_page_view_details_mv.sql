-- hojin-apps(wdbkbzholdoenplilwni). 공개 레포(data-notes)에는 넣지 않는다.
-- 12-30 Hojin #302: 통계 화면은 한 번 열 때마다 blog.page_view_details(원본 page_events 전체를 다시 계산)를
-- 읽는 blog.page_visits와 RPC들을 여러 번 불러, 그 계산 결과를 물질화 뷰에 담아 두고 5분마다 새로 고친다.
-- 물질화 뷰는 RLS를 지원하지 않으므로 anon·authenticated에 직접 열지 않는다. 읽기는 blog.page_view_details
-- 뷰로만 하고, 이 뷰가 page_events의 RLS(admin_read, visit_reader)와 같은 조건
-- (blog_admin 또는 visitors 작업공간 열람)을 검사한다.

-- 1. page_view_details의 결과를 담는 물질화 뷰. 정의는 20261230055000의 page_view_details와 같다.
create materialized view if not exists blog.page_view_details_mv as
with happened as (
  -- leave는 연 사람(view)의 것으로 본다. 쿠키가 심기기 전에 떠나도 한 사람으로 이어진다.
  select e.id, e.received_at, e.event, e.view_id, v.visitor_id, v.user_id, coalesce(v.visitor_id, v.user_id) as viewer,
    e.url, e.referrer, e.country, e.user_agent,
    -- 숫자가 아닌 값이 들어와도 뷰가 멈추지 않게 숫자만 읽는다.
    case when jsonb_typeof(e.detail -> 'visible_seconds') = 'number' then least(greatest((e.detail ->> 'visible_seconds')::numeric, 0), 2592000) end as visible_seconds,
    case when jsonb_typeof(e.detail -> 'scroll_percent') = 'number' then least(greatest((e.detail ->> 'scroll_percent')::numeric, 0), 100) end as scroll_percent
  from blog.page_events e join blog.page_events v on v.view_id = e.view_id and v.event = 'view'
), left_at as (
  -- 연 것마다 마지막으로 화면을 떠난 줄 하나. 줄마다 happened를 다시 훑던 lateral을 한 번의 훑기로 바꾼다.
  select distinct on (view_id) view_id, visible_seconds, scroll_percent
  from happened where event = 'leave'
  order by view_id, received_at desc, id desc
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
    -- 조회: 같은 사람이 같은 페이지를 30분 안에 다시 연 것은 한 번. 주소(host)마다 따로 본다.
    coalesce(o.received_at - lag(o.received_at) over (partition by o.viewer, o.host, o.path order by o.received_at, o.id) >= interval '30 minutes', true) as counted
  from opened o
)
select r.id, r.received_at as viewed_at, r.visitor_id,
  case when r.visitor_id is not null and not r.is_bot then dense_rank() over (partition by r.visitor_id is null, r.is_bot order by r.first_id) end as visitor_number,
  r.path, case when r.from_host is distinct from r.host then nullif(r.from_host, '') end as referrer_host,
  r.counted, r.session_id as visit_id, r.user_id,
  r.session_id, r.view_id, r.host, r.url, r.referrer, r.country, r.user_agent, r.is_bot,
  l.visible_seconds, l.scroll_percent
from ranked r left join left_at l on l.view_id = r.view_id
with data;
comment on materialized view blog.page_view_details_mv is 'blog.page_view_details를 계산한 결과. pg_cron이 5분마다 CONCURRENTLY 새로 고친다. RLS가 없으니 anon·authenticated에 직접 열지 않는다(권한은 blog.page_view_details 뷰가 검사한다)';

-- 2. REFRESH MATERIALIZED VIEW CONCURRENTLY에는 WHERE 없는 칸 이름 UNIQUE 인덱스가 필요하다. id는 page_events의 기본 키라 겹치지 않는다.
create unique index if not exists page_view_details_mv_id on blog.page_view_details_mv (id);
revoke all on blog.page_view_details_mv from public, anon, authenticated;

-- 3. 읽는 쪽은 이 뷰 하나만 본다. 뷰 소유자(postgres) 권한으로 물질화 뷰를 읽고,
--    page_events의 RLS와 같은 조건(blog_admin 또는 visitors 작업공간 열람)인 계정에만 보인다.
create or replace view blog.page_view_details
with (security_invoker = false, security_barrier = true) as
select id, viewed_at, visitor_id, visitor_number, path, referrer_host, counted, visit_id, user_id,
  session_id, view_id, host, url, referrer, country, user_agent, is_bot, visible_seconds, scroll_percent
from blog.page_view_details_mv
where (select (auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb)
   or (select public.workspace_owner('visitors') = '5b797113-584b-42dd-9347-f527b4a45589'::uuid);
alter view blog.page_view_details set (security_invoker = false, security_barrier = true);
comment on view blog.page_view_details is '한 줄 = 페이지를 한 번 연 것. blog.page_view_details_mv를 읽고, blog_admin 또는 visitors 작업공간 열람 권한이 있는 계정에만 보인다. 세는 규칙은 물질화 뷰를 새로 고칠 때 다시 계산된다';
revoke all on blog.page_view_details from public, anon;
grant select on blog.page_view_details to authenticated;

-- 4. 5분마다 CONCURRENTLY 새로 고친다. 다시 적용해도 job이 하나만 남도록 이름으로 먼저 지운다.
do $$
declare
  j record;
begin
  for j in select jobid from cron.job where jobname = 'refresh-page-view-details-mv' loop
    perform cron.unschedule(j.jobid);
  end loop;
end $$;
select cron.schedule('refresh-page-view-details-mv', '*/5 * * * *', 'refresh materialized view concurrently blog.page_view_details_mv');

notify pgrst, 'reload schema';
