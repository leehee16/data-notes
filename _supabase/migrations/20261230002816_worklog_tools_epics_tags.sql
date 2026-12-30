-- 작업일지의 MCP 도구에 에픽, 태그, 테스크 번호를 더한다. (#219, 앞서 20261230004000_worklog_numbers_epics.sql)
--   log_task: epic(있는 에픽 이름), tags(이름 목록) 칸을 선택으로 받는다. 안 적으면 전과 같다. 태그는 덧붙이고 지우지 않는다
--   list_tasks: p_epic, p_tag로 거르고, 낱말 '#243'은 테스크 번호도 찾는다. 낱말은 에픽, 태그 이름도 찾는다
set local lock_timeout = '5s';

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
  added_tags int := 0;
  epic_name text := nullif(btrim(p_task->>'epic'), '');
  wanted_epic uuid;
  tag text;
  tag_no uuid;
begin
  select a.key into me from public.account a where a.login_id = auth.uid();
  if me is null or public.workspace_owner('worklog', 'write') is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  if epic_name is not null then
    select e.id into wanted_epic from work.epic e where blog.tag_key(e.name) = blog.tag_key(epic_name);
    if wanted_epic is null then
      raise exception '없는 에픽이에요: %. 있는 에픽: %', epic_name,
        coalesce((select string_agg(e.name, ', ' order by e.position) from work.epic e), '아직 없어요(epic 칸을 빼고 적어요)')
        using errcode = '22023';
    end if;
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

  if wanted_epic is not null then
    update work.task t set epic_id = wanted_epic where t.id = task_row.id and t.epic_id is distinct from wanted_epic;
    changed := changed or found;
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

  for tag in select btrim(v.value) from jsonb_array_elements_text(coalesce(p_task->'tags', '[]')) with ordinality v order by v.ordinality loop
    if char_length(tag) not between 1 and 40 then
      raise exception '태그는 1자에서 40자까지예요' using errcode = '22023';
    end if;
    insert into public.tag (name) values (tag) on conflict do nothing;
    select g.id into tag_no from public.tag g where blog.tag_key(g.name) = blog.tag_key(tag);
    insert into work.task_tag (task_id, tag_id) values (task_row.id, tag_no) on conflict do nothing;
    if found then added_tags := added_tags + 1; end if;
  end loop;

  changed := not made and (changed or added_requests + added_facts + added_tags > 0);
  if changed then update work.task t set recorded_at = now() where t.id = task_row.id; end if;
  return jsonb_build_object('id', task_row.id, 'number', task_row.number, 'created', made, 'updated', changed,
    'added_requests', added_requests, 'added_facts', added_facts, 'added_tags', added_tags);
end $$;
comment on function work.log_task(jsonb) is 'MCP log_task: 일의 하루를 요구사항, 팩트, 에픽, 태그까지 한 번에 적는다';

drop function work.list_tasks(text, date, date, text[], int);
create function work.list_tasks(p_writer text default null, p_from date default null, p_to date default null, p_words text[] default null, p_limit int default 20,
    p_epic text default null, p_tag text default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with matched as (
    select t.*, (select max(e.log_date) from work.log_entry e where e.task_id = t.id) as last_date,
        (select c.name from work.epic c where c.id = t.epic_id) as epic,
        (select coalesce(jsonb_agg(g.name order by g.name), '[]') from work.task_tag x join public.tag g on g.id = x.tag_id where x.task_id = t.id) as tags
      from work.task t
     where (p_writer is null or t.writer = p_writer)
       and ((p_from is null and p_to is null) or exists (select 1 from work.log_entry e
             where e.task_id = t.id and (p_from is null or e.log_date >= p_from) and (p_to is null or e.log_date <= p_to)))
       and (p_epic is null or exists (select 1 from work.epic c where c.id = t.epic_id and blog.tag_key(c.name) = blog.tag_key(p_epic)))
       and (p_tag is null or exists (select 1 from work.task_tag x join public.tag g on g.id = x.tag_id
             where x.task_id = t.id and blog.tag_key(g.name) = blog.tag_key(p_tag)))
       and not exists (select 1 from unnest(p_words) w(word) where not (
             w.word ~ '^#[0-9]{1,9}$' and t.number = substr(w.word, 2)::bigint)
           and strpos(lower(concat_ws(' ', t.key, t.title,
             (select c.name from work.epic c where c.id = t.epic_id),
             (select string_agg(g.name, ' ') from work.task_tag x join public.tag g on g.id = x.tag_id where x.task_id = t.id),
             (select string_agg(concat_ws(' ', e.result, e.lesson, e.better_ask), ' ') from work.log_entry e where e.task_id = t.id),
             (select string_agg(r.quote, ' ') from work.request r where r.task_id = t.id),
             (select string_agg(concat_ws(' ', f.subject, f.value, f.evidence), ' ') from work.fact f where f.task_id = t.id))), lower(w.word)) = 0)
  )
  select jsonb_build_object(
    'last_recorded_at', (select max(t.recorded_at) from work.task t where p_writer is null or t.writer = p_writer),
    'total', (select count(*) from matched),
    'tasks', coalesce((
      select jsonb_agg((to_jsonb(m) - 'last_date' - 'epic_id') || jsonb_build_object(
        'days', (select coalesce(jsonb_agg(jsonb_build_object('log_date', e.log_date, 'result', e.result, 'lesson', e.lesson, 'better_ask', e.better_ask) order by e.log_date), '[]') from work.log_entry e where e.task_id = m.id),
        'requests', (select coalesce(jsonb_agg(jsonb_build_object('said_on', r.said_on, 'quote', r.quote) order by r.said_on, r.id), '[]') from work.request r where r.task_id = m.id),
        'facts', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'subject', f.subject, 'value', f.value, 'evidence', f.evidence, 'corrects_id', f.corrects_id) order by f.id), '[]') from work.fact f where f.task_id = m.id)
      ) order by m.last_date desc nulls last, m.recorded_at desc)
      from (select * from matched order by last_date desc nulls last, recorded_at desc limit least(greatest(coalesce(p_limit, 20), 1), 100)) m
    ), '[]'))
$$;
comment on function work.list_tasks(text, date, date, text[], int, text, text) is 'MCP list_tasks: 작업일지 찾기';
revoke execute on function work.list_tasks(text, date, date, text[], int, text, text) from public, anon;
grant execute on function work.list_tasks(text, date, date, text[], int, text, text) to authenticated, service_role;

notify pgrst, 'reload schema';
