-- 작업일지 태그와 엔티티(#290). 작업일지 태그도 같은 public.tag를 쓰므로 #289 연결(blog.tag_entities)을 그대로 공유한다.
-- 연결을 해제해도 작업일지와 태그는 남고, 이 마이그레이션은 기존 기록을 일괄 변경하지 않는다.
-- 대표 이름·별칭으로 찾는 것은 연결된 태그를 통해서만 한다. 이름이 같다는 이유로 자동 연결하지 않는다.
set local lock_timeout = '5s';

-- 엔티티 상세의 작업일지 목록. 글(blog.entity_post_roles)과 따로 본다.
-- security_invoker라 work.task·work.task_tag·work.log_entry의 작업일지 권한과
-- blog.tag_entities·blog.entities의 editor 권한을 그대로 따른다. 접근할 수 없는 기록은 제목도 나오지 않는다.
create view blog.entity_worklog_tasks with (security_invoker = true) as
select l.entity_id, t.id as task_id, t.number, t.title, t.writer, t.recorded_at,
       (select max(e.log_date) from work.log_entry e where e.task_id = t.id) as last_date
  from blog.tag_entities l
  join work.task_tag x on x.tag_id = l.tag_id
  join work.task t on t.id = x.task_id
  join blog.entities n on n.id = l.entity_id
 where n.archived_at is null
   and n.owner_id = (select public.workspace_owner('editor', 'read'))
   and (select public.workspace_owner('worklog')) is not null;
revoke all on blog.entity_worklog_tasks from public, anon, authenticated, service_role;
grant select on blog.entity_worklog_tasks to authenticated;
comment on view blog.entity_worklog_tasks is '한 줄 = 엔티티 하나와 그 연결 태그가 붙은 작업일지 하나. 접근 가능한 기록만, 글 목록과 따로 본다';

-- list_tasks: 태그 필터(p_tag)와 낱말 검색(p_words)이 연결된 엔티티의 대표 이름·별칭으로도 같은 기록을 찾는다.
-- security invoker라 엔티티를 읽을 수 없는 계정에게는 이름·별칭이 검색에 들어가지 않는다.
create or replace function work.list_tasks(p_writer text default null, p_from date default null, p_to date default null, p_words text[] default null, p_limit int default 20,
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
             where x.task_id = t.id and (blog.tag_key(g.name) = blog.tag_key(p_tag)
               or exists (select 1 from blog.tag_entities l join blog.entities n on n.id = l.entity_id
                           where l.tag_id = g.id and n.archived_at is null
                             and blog.entity_key(p_tag) in (
                               select blog.entity_key(label) from unnest(array_prepend(n.name, n.aliases)) label)))))
       and not exists (select 1 from unnest(p_words) w(word) where not (
             w.word ~ '^#[0-9]{1,9}$' and t.number = substr(w.word, 2)::bigint)
           and strpos(lower(concat_ws(' ', t.key, t.title,
             (select c.name from work.epic c where c.id = t.epic_id),
             (select string_agg(g.name, ' ') from work.task_tag x join public.tag g on g.id = x.tag_id where x.task_id = t.id),
             (select string_agg(concat_ws(' ', n.name, array_to_string(n.aliases, ' ')), ' ')
                from work.task_tag x
                join blog.tag_entities l on l.tag_id = x.tag_id
                join blog.entities n on n.id = l.entity_id
               where x.task_id = t.id and n.archived_at is null),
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
comment on function work.list_tasks(text, date, date, text[], int, text, text) is 'MCP list_tasks: 작업일지 찾기. 태그 필터와 낱말은 연결된 엔티티의 대표 이름·별칭으로도 찾는다';
revoke execute on function work.list_tasks(text, date, date, text[], int, text, text) from public, anon;
grant execute on function work.list_tasks(text, date, date, text[], int, text, text) to authenticated, service_role;

notify pgrst, 'reload schema';
