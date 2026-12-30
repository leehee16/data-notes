-- 작업일지: 에이전트가 끝낸 일. 화면은 admin/features/worklog, 에이전트가 적는 길은 MCP 도구 log_task 하나다.
--   work.task: 한 줄 = 끝난 일 하나
--   work.request: 한 줄 = 그 일의 요구사항 한 줄
--   work.fact: 한 줄 = 그 일의 팩트 한 줄. 지우거나 덮지 않고, 바로잡으면 새 줄
set local lock_timeout = '5s';

create schema work;
comment on schema work is '작업일지: 에이전트가 끝낸 일';

create table work.task (
  id uuid primary key default gen_random_uuid(),
  writer text not null constraint task_writer_fkey references public.account(key) on update cascade,
  key text not null constraint task_key_check check (length(key) between 1 and 200),
  title text not null constraint task_title_check check (btrim(title) <> ''),
  result text not null constraint task_result_check check (btrim(result) <> ''),
  done_on date not null,
  lesson text,
  better_ask text,
  recorded_at timestamptz not null default now(),
  constraint task_writer_key unique (writer, key)
);
create index task_done_on on work.task (done_on desc, recorded_at desc);
comment on table work.task is '끝난 일. 줄 하나가 일 하나';
comment on column work.task.id is '일 번호';
comment on column work.task.writer is '맡은 곳. 적은 계정(account.key)';
comment on column work.task.key is '에이전트가 정한 일의 이름. 같은 계정의 같은 key는 같은 일';
comment on column work.task.title is '이름';
comment on column work.task.result is '결과 한 문장';
comment on column work.task.done_on is '끝난 날';
comment on column work.task.lesson is '배울 것';
comment on column work.task.better_ask is '다음에는 이렇게';
comment on column work.task.recorded_at is '마지막으로 적거나 바꾼 때';

create table work.request (
  id bigint generated always as identity primary key,
  task_id uuid not null constraint request_task_id_fkey references work.task(id) on delete cascade,
  said_on date not null,
  quote text not null constraint request_quote_check check (btrim(quote) <> '')
);
create index request_task_id on work.request (task_id);
comment on table work.request is '요구사항. 줄 하나가 한 번 한 말';
comment on column work.request.id is '줄 번호';
comment on column work.request.task_id is '어느 일';
comment on column work.request.said_on is '말한 날';
comment on column work.request.quote is '말한 그대로';

create table work.fact (
  id bigint generated always as identity primary key,
  task_id uuid not null constraint fact_task_id_fkey references work.task(id) on delete cascade,
  kind text not null constraint fact_kind_check check (kind in ('checked', 'answered', 'corrected', 'decided', 'made')),
  subject text not null constraint fact_subject_check check (btrim(subject) <> ''),
  value text not null constraint fact_value_check check (btrim(value) <> ''),
  evidence text,
  corrects_id bigint,
  constraint fact_task_id_id_key unique (task_id, id),
  constraint fact_corrects_id_fkey foreign key (task_id, corrects_id) references work.fact(task_id, id) on delete cascade
);
comment on table work.fact is '팩트. 줄 하나가 팩트 하나. 지우거나 덮지 않는다';
comment on column work.fact.id is '줄 번호';
comment on column work.fact.task_id is '어느 일';
comment on column work.fact.kind is 'checked 확인 / answered 답변 / corrected 정정 / decided 결정 / made 제작';
comment on column work.fact.subject is '대상';
comment on column work.fact.value is '결과';
comment on column work.fact.evidence is '근거';
comment on column work.fact.corrects_id is '바로잡은 줄(같은 일의 앞 줄)';

alter table work.task enable row level security;
alter table work.request enable row level security;
alter table work.fact enable row level security;
revoke all on work.task, work.request, work.fact from public, anon, authenticated;
grant usage on schema work to authenticated, service_role;
grant select on work.task, work.request, work.fact to authenticated;
grant all on work.task, work.request, work.fact to service_role;
create policy task_read on work.task for select to authenticated using ((select public.workspace_owner('worklog')) is not null);
create policy request_read on work.request for select to authenticated using ((select public.workspace_owner('worklog')) is not null);
create policy fact_read on work.fact for select to authenticated using ((select public.workspace_owner('worklog')) is not null);

-- 일 하나를 요구사항, 팩트까지 한 번에 적는다. 적는 계정은 로그인에서 정한다.
-- 같은 key로 다시 부르면 일의 칸은 새 값으로 바꾸고, 요구사항과 팩트는 없는 줄만 덧붙인다. 같은 내용이면 아무것도 늘지 않는다.
-- facts의 ref는 이 호출 안에서 줄을 가리키는 번호이고, corrects에 앞 줄의 ref를 적으면 그 줄을 바로잡은 줄이 된다.
create function work.log_task(p_task jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text;
  task_row work.task;
  item jsonb;
  refs jsonb := '{}';
  corrected bigint;
  same bigint;
  made boolean;
  changed boolean := false;
  added_requests int := 0;
  added_facts int := 0;
begin
  select a.key into me from public.account a where a.login_id = auth.uid();
  if me is null or public.workspace_owner('worklog', 'write') is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  insert into work.task (writer, key, title, result, done_on, lesson, better_ask)
  values (me, p_task->>'key', p_task->>'title', p_task->>'result', (p_task->>'done_on')::date, p_task->>'lesson', p_task->>'better_ask')
  on conflict (writer, key) do nothing
  returning * into task_row;
  made := found;
  if not made then
    select * into task_row from work.task t where t.writer = me and t.key = p_task->>'key' for update;
    update work.task t set title = p_task->>'title', result = p_task->>'result', done_on = (p_task->>'done_on')::date,
        lesson = coalesce(p_task->>'lesson', t.lesson), better_ask = coalesce(p_task->>'better_ask', t.better_ask)
     where t.id = task_row.id and (t.title, t.result, t.done_on, t.lesson, t.better_ask) is distinct from
       (p_task->>'title', p_task->>'result', (p_task->>'done_on')::date, coalesce(p_task->>'lesson', t.lesson), coalesce(p_task->>'better_ask', t.better_ask));
    changed := found;
  end if;

  for item in select e.value from jsonb_array_elements(coalesce(p_task->'requests', '[]')) with ordinality e order by e.ordinality loop
    insert into work.request (task_id, said_on, quote)
    select task_row.id, (item->>'said_on')::date, item->>'quote'
     where not exists (select 1 from work.request r where r.task_id = task_row.id and r.said_on = (item->>'said_on')::date and r.quote = item->>'quote');
    if found then added_requests := added_requests + 1; end if;
  end loop;

  for item in select e.value from jsonb_array_elements(coalesce(p_task->'facts', '[]')) with ordinality e order by e.ordinality loop
    corrected := null;
    if item->>'corrects' is not null then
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
comment on function work.log_task(jsonb) is 'MCP log_task: 일 하나를 요구사항, 팩트까지 한 번에 적는다';

-- 작성자, 끝난 날, 낱말로 찾는다. 보이는 줄은 표의 정책이 정한다. last_recorded_at은 작성자(없으면 모두)의 마지막 기록 때
create function work.list_tasks(p_writer text default null, p_from date default null, p_to date default null, p_words text[] default null, p_limit int default 20) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with matched as (
    select t.* from work.task t
     where (p_writer is null or t.writer = p_writer) and (p_from is null or t.done_on >= p_from) and (p_to is null or t.done_on <= p_to)
       and not exists (select 1 from unnest(p_words) w(word) where strpos(lower(concat_ws(' ', t.key, t.title, t.result, t.lesson, t.better_ask,
             (select string_agg(r.quote, ' ') from work.request r where r.task_id = t.id),
             (select string_agg(concat_ws(' ', f.subject, f.value, f.evidence), ' ') from work.fact f where f.task_id = t.id))), lower(w.word)) = 0)
  )
  select jsonb_build_object(
    'last_recorded_at', (select max(t.recorded_at) from work.task t where p_writer is null or t.writer = p_writer),
    'total', (select count(*) from matched),
    'tasks', coalesce((
      select jsonb_agg(to_jsonb(m) || jsonb_build_object(
        'requests', (select coalesce(jsonb_agg(jsonb_build_object('said_on', r.said_on, 'quote', r.quote) order by r.said_on, r.id), '[]') from work.request r where r.task_id = m.id),
        'facts', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'subject', f.subject, 'value', f.value, 'evidence', f.evidence, 'corrects_id', f.corrects_id) order by f.id), '[]') from work.fact f where f.task_id = m.id)
      ) order by m.done_on desc, m.recorded_at desc)
      from (select * from matched order by done_on desc, recorded_at desc limit least(greatest(coalesce(p_limit, 20), 1), 100)) m
    ), '[]'))
$$;
comment on function work.list_tasks(text, date, date, text[], int) is 'MCP list_tasks: 작업일지 찾기';
revoke execute on function work.log_task(jsonb), work.list_tasks(text, date, date, text[], int) from public, anon;
grant execute on function work.log_task(jsonb), work.list_tasks(text, date, date, text[], int) to authenticated, service_role;

-- 메뉴, 권한, 도구. 에이전트의 권한과 도구는 '계정 관리'에서 켠다(처음에는 꺼짐)
insert into public.account_area (key, available_to, top_access) values ('worklog', 'everyone', 'write');
alter table public.account_access
  drop constraint account_access_one_owner_check,
  add constraint account_access_one_owner_check check (owner = 'hojin' or area <> all (array['purchases', 'schema', 'home', 'accounts', 'things', 'visitors', 'worklog']));
insert into public.account_access (account, area, owner, access) values ('hojin', 'worklog', 'hojin', 'manage');
insert into public.mcp_tool (name, title, area, needs) values
  ('list_tasks', '작업일지 찾기', 'worklog', 'read'), ('log_task', '작업일지 적기', 'worklog', 'write');
-- 맡은 곳의 이름과 배지
create policy worklog_reader on public.account for select to authenticated using (author_id = (select public.readable_workspace('worklog')));

-- Data API에 work를 연다. 이 값이 있는 동안은 대시보드의 Exposed schemas 대신 이 목록을 쓴다
alter role authenticator set pgrst.db_schemas = 'public, graphql_public, home, tracker, clipboard, blog, purchase, life, work';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
