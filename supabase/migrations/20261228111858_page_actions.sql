-- 누른 것(click)과 저장·함수 부르기(request)도 원본에 받는다. 칸은 그대로다.
alter table blog.page_events drop constraint page_events_event_check,
  add constraint page_events_event_check check (event in ('view', 'leave', 'click', 'request'));
comment on column blog.page_events.event is '일어난 일. view = 페이지가 화면에 보임, leave = 화면에서 사라짐(한 번 연 동안 여러 줄일 수 있음), click = 작업공간에서 누름, request = 작업공간이 DB에 저장이나 함수 부르기를 보냄';
comment on column blog.page_events.detail is '그 일의 값. leave: visible_seconds(이 페이지를 본 시간을 이어서 더한 초), scroll_percent(가장 아래까지 내린 곳, 0~100). click: element(누른 것의 모양 이름), name(공통 버튼에 적힌 글자). request: action(insert, update, upsert, delete, call, upload), target(표나 함수), op(기록 DB 창구에 시킨 일), status(답, 없으면 0)';

create view blog.page_action_details with (security_invoker = true) as
select a.id, a.received_at as acted_at, a.user_id, v.session_id, v.path, v.host, a.event,
  a.detail ->> 'name' as name, a.detail ->> 'element' as element, a.detail ->> 'action' as action, a.detail ->> 'target' as target, a.detail ->> 'op' as op, a.detail ->> 'status' as status,
  -- 저장인가. 함수는 DB에 읽기만 한다고 적혀 있으면(stable, immutable) 저장이 아니다. 기록 DB 창구(functions.…)는 시킨 일(op)로 가린다.
  a.event = 'request' and case
    when a.detail ->> 'action' <> 'call' then true
    when a.detail ->> 'target' like 'functions.%' then coalesce(a.detail ->> 'op' not in ('read', 'changes'), false)
    else not exists (select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = split_part(a.detail ->> 'target', '.', 1) and p.proname = split_part(a.detail ->> 'target', '.', 2) and p.provolatile <> 'v')
  end as is_save
from blog.page_events a join blog.page_view_details v on v.view_id = a.view_id
where a.event in ('click', 'request');
comment on view blog.page_action_details is '한 줄 = 작업공간에서 누른 것이나 DB에 보낸 것 하나. is_save = 저장인지';
revoke all on blog.page_action_details from anon, authenticated, service_role;
grant select on blog.page_action_details to authenticated, service_role;
