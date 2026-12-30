-- hojin-apps(wdbkbzholdoenplilwni). 공개 레포(data-notes)에는 넣지 않는다.
-- 12-29 09:55 Hojin "만들기": 방문자 목록에 나라와 기기를 보인다. 원본에 이미 있는 country, user_agent를 가장 최근 방문에서 읽는다.
-- 돌려주는 칸이 늘어서 함수를 새로 만든다. 앞의 여섯 칸과 줄은 그대로다.
drop function blog.visitor_list(integer);
create function blog.visitor_list(p_days integer default null)
returns table (visitor_id uuid, visitor_number bigint, visits bigint, last_visit_at timestamptz, referrer_host text, posts bigint, country text, user_agent text) language sql stable set search_path to '' as $$
  select v.visitor_id, min(v.visitor_number), count(distinct v.visit_id), min(v.viewed_at) filter (where v.visit_id = v.last_visit), max(v.referrer_host) filter (where v.id = v.last_visit),
    count(distinct v.path) filter (where v.visit_id = v.last_visit and v.path like '/notes/_%'),
    max(v.country) filter (where v.id = v.last_visit), max(v.user_agent) filter (where v.id = v.last_visit)
  from (select d.*, max(d.visit_id) over (partition by d.visitor_id) as last_visit from blog.page_view_details d
    where d.visitor_id is not null and not d.is_bot and d.host = 'hojinlee.com') v
  group by v.visitor_id
  having max(v.viewed_at) >= blog.days_ago_start(p_days)
  order by 4 desc, 1
$$;
comment on function blog.visitor_list(integer) is '오늘까지 p_days일 안에 온 방문자 목록. 한 줄 = 방문자 한 명, 가장 최근에 온 사람부터. country와 user_agent는 가장 최근 방문의 것';
revoke all on function blog.visitor_list(integer) from public, anon;
grant execute on function blog.visitor_list(integer) to authenticated, service_role;
