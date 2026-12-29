-- 작업일지: 일 하나가 여러 날에 이어질 수 있게 날짜별 줄(work.log_entry)을 둔다.
--   work.task: 한 줄 = 일 하나 (결과, 날, 교훈은 여기 두지 않는다)
--   work.log_entry: 한 줄 = 그 일을 한 날 하나
set local lock_timeout = '5s';

create table work.log_entry (
  task_id uuid not null constraint log_entry_task_id_fkey references work.task(id) on delete cascade,
  log_date date not null,
  result text not null constraint log_entry_result_check check (btrim(result) <> ''),
  lesson text,
  better_ask text,
  constraint log_entry_pkey primary key (task_id, log_date)
);
create index log_entry_log_date on work.log_entry (log_date desc);
comment on table work.log_entry is '날짜별 줄. 줄 하나가 일 하나의 하루';
comment on column work.log_entry.task_id is '어느 일';
comment on column work.log_entry.log_date is '그 일을 한 날';
comment on column work.log_entry.result is '그날의 결과 한 문장';
comment on column work.log_entry.lesson is '그날의 배울 것';
comment on column work.log_entry.better_ask is '다음에는 이렇게';

insert into work.log_entry (task_id, log_date, result, lesson, better_ask)
select id, done_on, result, lesson, better_ask from work.task;
alter table work.task drop column result, drop column done_on, drop column lesson, drop column better_ask;
comment on table work.task is '일. 줄 하나가 일 하나';

alter table work.log_entry enable row level security;
revoke all on work.log_entry from public, anon, authenticated;
grant select on work.log_entry to authenticated;
grant all on work.log_entry to service_role;
create policy log_entry_read on work.log_entry for select to authenticated using ((select public.workspace_owner('worklog')) is not null);

-- 일의 하루를 요구사항, 팩트까지 한 번에 적는다. 적는 계정은 로그인에서 정한다.
-- 같은 key는 같은 일이다. 같은 날 다시 부르면 그날 줄을 바꾸고, 다른 날이면 줄을 더한다. title은 처음 적을 때만 꼭 있어야 한다.
-- 요구사항과 팩트는 없는 줄만 덧붙인다. 바로잡는 줄은 앞서 적은 팩트 번호(corrects_id)나 같은 호출의 ref(corrects)를 가리킨다.
create or replace function work.log_task(p_task jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text;
  task_row work.task;
  item jsonb;
  refs jsonb := '{}';
  corrected bigint;
  same bigint;
  new_title text := nullif(btrim(p_task->>'title'), '');
  made boolean := false;
  changed boolean := false;
  added_requests int := 0;
  added_facts int := 0;
begin
  select a.key into me from public.account a where a.login_id = auth.uid();
  if me is null or public.workspace_owner('worklog', 'write') is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  select * into task_row from work.task t where t.writer = me and t.key = p_task->>'key' for update;
  if not found then
    if new_title is null then
      raise exception '처음 적는 일에는 title이 있어야 해요' using errcode = '22023';
    end if;
    insert into work.task (writer, key, title) values (me, p_task->>'key', new_title)
    on conflict (writer, key) do nothing
    returning * into task_row;
    made := found;
    if not made then
      select * into task_row from work.task t where t.writer = me and t.key = p_task->>'key' for update;
    end if;
  end if;
  if not made and new_title is not null then
    update work.task t set title = new_title where t.id = task_row.id and t.title is distinct from new_title;
    changed := found;
  end if;

  insert into work.log_entry as e (task_id, log_date, result, lesson, better_ask)
  values (task_row.id, (p_task->>'log_date')::date, p_task->>'result', p_task->>'lesson', p_task->>'better_ask')
  on conflict (task_id, log_date) do update
     set result = excluded.result, lesson = coalesce(excluded.lesson, e.lesson), better_ask = coalesce(excluded.better_ask, e.better_ask)
   where (e.result, e.lesson, e.better_ask) is distinct from
     (excluded.result, coalesce(excluded.lesson, e.lesson), coalesce(excluded.better_ask, e.better_ask));
  changed := changed or found;

  for item in select v.value from jsonb_array_elements(coalesce(p_task->'requests', '[]')) with ordinality v order by v.ordinality loop
    insert into work.request (task_id, said_on, quote)
    select task_row.id, (item->>'said_on')::date, item->>'quote'
     where not exists (select 1 from work.request r where r.task_id = task_row.id and r.said_on = (item->>'said_on')::date and r.quote = item->>'quote');
    if found then added_requests := added_requests + 1; end if;
  end loop;

  for item in select v.value from jsonb_array_elements(coalesce(p_task->'facts', '[]')) with ordinality v order by v.ordinality loop
    corrected := null;
    if item->>'corrects' is not null and item->>'corrects_id' is not null then
      raise exception 'corrects와 corrects_id는 하나만 적어요' using errcode = '22023';
    elsif item->>'corrects_id' is not null then
      corrected := (item->>'corrects_id')::bigint;
      if not exists (select 1 from work.fact f where f.task_id = task_row.id and f.id = corrected) then
        raise exception 'corrects_id %: 이 일의 팩트가 아니에요', item->>'corrects_id' using errcode = '22023';
      end if;
    elsif item->>'corrects' is not null then
      corrected := (refs->>(item->>'corrects'))::bigint;
      if corrected is null then
        raise exception 'corrects %: 같은 호출의 앞 줄에 그 ref가 없어요', item->>'corrects' using errcode = '22023';
      end if;
    end if;
    select f.id into same from work.fact f
     where f.task_id = task_row.id and f.kind = item->>'kind' and f.subject = item->>'subject' and f.value = item->>'value'
       and f.evidence is not distinct from item->>'evidence' and f.corrects_id is not distinct from corrected
     order by f.id limit 1;
    if same is null then
      insert into work.fact (task_id, kind, subject, value, evidence, corrects_id)
      values (task_row.id, item->>'kind', item->>'subject', item->>'value', item->>'evidence', corrected)
      returning id into same;
      added_facts := added_facts + 1;
    end if;
    if item->>'ref' is not null then refs := refs || jsonb_build_object(item->>'ref', same); end if;
  end loop;

  changed := not made and (changed or added_requests + added_facts > 0);
  if changed then update work.task t set recorded_at = now() where t.id = task_row.id; end if;
  return jsonb_build_object('id', task_row.id, 'created', made, 'updated', changed, 'added_requests', added_requests, 'added_facts', added_facts);
end $$;
comment on function work.log_task(jsonb) is 'MCP log_task: 일의 하루를 요구사항, 팩트까지 한 번에 적는다';

-- 작성자, 일한 날, 낱말로 찾는다. 보이는 줄은 표의 정책이 정한다. last_recorded_at은 작성자(없으면 모두)의 마지막 기록 때
create or replace function work.list_tasks(p_writer text default null, p_from date default null, p_to date default null, p_words text[] default null, p_limit int default 20) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with matched as (
    select t.*, (select max(e.log_date) from work.log_entry e where e.task_id = t.id) as last_date from work.task t
     where (p_writer is null or t.writer = p_writer)
       and ((p_from is null and p_to is null) or exists (select 1 from work.log_entry e
             where e.task_id = t.id and (p_from is null or e.log_date >= p_from) and (p_to is null or e.log_date <= p_to)))
       and not exists (select 1 from unnest(p_words) w(word) where strpos(lower(concat_ws(' ', t.key, t.title,
             (select string_agg(concat_ws(' ', e.result, e.lesson, e.better_ask), ' ') from work.log_entry e where e.task_id = t.id),
             (select string_agg(r.quote, ' ') from work.request r where r.task_id = t.id),
             (select string_agg(concat_ws(' ', f.subject, f.value, f.evidence), ' ') from work.fact f where f.task_id = t.id))), lower(w.word)) = 0)
  )
  select jsonb_build_object(
    'last_recorded_at', (select max(t.recorded_at) from work.task t where p_writer is null or t.writer = p_writer),
    'total', (select count(*) from matched),
    'tasks', coalesce((
      select jsonb_agg((to_jsonb(m) - 'last_date') || jsonb_build_object(
        'days', (select coalesce(jsonb_agg(jsonb_build_object('log_date', e.log_date, 'result', e.result, 'lesson', e.lesson, 'better_ask', e.better_ask) order by e.log_date), '[]') from work.log_entry e where e.task_id = m.id),
        'requests', (select coalesce(jsonb_agg(jsonb_build_object('said_on', r.said_on, 'quote', r.quote) order by r.said_on, r.id), '[]') from work.request r where r.task_id = m.id),
        'facts', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'subject', f.subject, 'value', f.value, 'evidence', f.evidence, 'corrects_id', f.corrects_id) order by f.id), '[]') from work.fact f where f.task_id = m.id)
      ) order by m.last_date desc nulls last, m.recorded_at desc)
      from (select * from matched order by last_date desc nulls last, recorded_at desc limit least(greatest(coalesce(p_limit, 20), 1), 100)) m
    ), '[]'))
$$;

-- 에이전트 계정 준비: 뮤즈, 피클, 닷, 제미나이에 작업일지 쓰기와 도구 둘을 먼저 켜 둔다(로그인과 비밀번호는 '계정 관리'에서 Hojin이).
-- 그 뒤 '계정 추가'에 같은 이메일 앞부분을 넣으면 새 줄 대신 이 줄에 로그인이 붙는다.
create or replace function public.account_add(p_name text, p_email text, p_login uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare giver uuid := public.workspace_owner('accounts', 'manage'); base text; made text; n int := 1;
begin
  if giver is null then raise exception 'Not authorized' using errcode = '42501'; end if;
  if btrim(coalesce(p_name, '')) = '' then raise exception '이름이 비었어요' using errcode = '22023'; end if;
  if not exists (select 1 from auth.users u where u.id = p_login and lower(u.email) = lower(p_email)
      and coalesce(u.raw_app_meta_data -> 'blog_admin', 'false') <> 'true') then
    raise exception 'Unknown login' using errcode = '22023';
  end if;
  base := coalesce(nullif(btrim(regexp_replace(lower(split_part(p_email, '@', 1)), '[^a-z0-9]+', '-', 'g'), '-'), ''), 'agent');
  -- 로그인 없이 먼저 만들어 둔 같은 key의 에이전트 계정이 있으면 새 줄을 만들지 않고 그 줄에 로그인을 붙인다
  update public.account set login_id = p_login, name = btrim(p_name) where key = base and kind = 'agent' and login_id is null;
  if found then return base; end if;
  made := base;
  while exists (select 1 from public.account where key = made) loop n := n + 1; made := base || '-' || n; end loop;
  insert into public.account (key, name, kind, author_id, login_id) values (made, btrim(p_name), 'agent', giver, p_login);
  return made;
end $$;

insert into public.account (key, name, kind, author_id)
select v.key, v.name, 'agent', h.author_id from (values ('pickle', '피클'), ('dot', '닷'), ('gemini', '제미나이')) v(key, name)
cross join public.account h where h.key = 'hojin'
on conflict (key) do nothing;
insert into public.account_access (account, area, owner, access)
select a, 'worklog', 'hojin', 'write' from unnest(array['muse', 'pickle', 'dot', 'gemini']) a
on conflict (account, area) do nothing;
insert into public.account_tool (account, tool)
select a, t from unnest(array['muse', 'pickle', 'dot', 'gemini']) a cross join unnest(array['list_tasks', 'log_task']) t
on conflict (account, tool) do nothing;

notify pgrst, 'reload schema';
