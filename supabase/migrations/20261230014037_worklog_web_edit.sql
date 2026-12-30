-- 작업일지: 웹 화면에서 직접 쓰고(#221), 상세 팝업에서 에픽과 태그를 고친다.
--   쓰기는 이미 있는 work.log_task를 그대로 쓴다(실행 권한도 이미 authenticated에 있다).
--   태그를 떼는 일과 에픽을 바꾸는 일은 화면용 함수 둘로 연다. 작업일지에 쓸 수 있는 계정(workspace_owner('worklog', 'write'))만.
--   work.task, work.task_tag, work.epic은 화면에 직접 쓰는 권한을 열지 않는다(에픽은 manage만, 이미 20261230002732에 있음).
set local lock_timeout = '5s';

-- 테스크의 에픽을 바꾼다. p_epic이 비면 에픽을 뗀다.
create function work.set_task_epic(p_task uuid, p_epic uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.workspace_owner('worklog', 'write') is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if not exists (select 1 from work.task where id = p_task) then
    raise exception '없는 테스크예요.' using errcode = 'PT404';
  end if;
  if p_epic is not null and not exists (select 1 from work.epic where id = p_epic) then
    raise exception '없는 에픽이에요.' using errcode = '22023';
  end if;
  update work.task t set epic_id = p_epic, recorded_at = now()
   where t.id = p_task and t.epic_id is distinct from p_epic;
end $$;
comment on function work.set_task_epic(uuid, uuid) is '작업일지 화면: 테스크의 에픽을 바꾼다. 비면 뗀다';

-- 테스크의 태그를 p_names 그대로 맞춘다. 없는 태그는 public.tag에 만들고, 빠진 태그는 뗀다(어디에도 안 붙은 태그는 트리거가 지운다).
-- 돌려주는 것: 테스크에 지금 붙은 태그 이름들(표기에 맞춘 이름)
create function work.set_task_tags(p_task uuid, p_names text[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  wanted uuid[] := '{}';
  tag text;
  tag_no uuid;
  before_ids uuid[];
  after_ids uuid[];
begin
  if public.workspace_owner('worklog', 'write') is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if not exists (select 1 from work.task where id = p_task) then
    raise exception '없는 테스크예요.' using errcode = 'PT404';
  end if;
  select coalesce(array_agg(x.tag_id order by x.tag_id), '{}') into before_ids from work.task_tag x where x.task_id = p_task;
  for tag in select btrim(v.value) from unnest(coalesce(p_names, '{}'::text[])) with ordinality v(value, n) order by v.n loop
    if tag = '' then continue; end if;
    if char_length(tag) > 40 then
      raise exception '태그는 1자에서 40자까지예요' using errcode = '22023';
    end if;
    insert into public.tag (name) values (tag) on conflict do nothing;
    select g.id into tag_no from public.tag g where blog.tag_key(g.name) = blog.tag_key(tag);
    if not tag_no = any (wanted) then wanted := wanted || tag_no; end if;
  end loop;

  delete from work.task_tag x where x.task_id = p_task and not (x.tag_id = any (wanted));
  insert into work.task_tag (task_id, tag_id) select p_task, id from unnest(wanted) id on conflict do nothing;
  select coalesce(array_agg(x.tag_id order by x.tag_id), '{}') into after_ids from work.task_tag x where x.task_id = p_task;
  if before_ids is distinct from after_ids then
    update work.task t set recorded_at = now() where t.id = p_task;
  end if;
  return jsonb_build_object('tags', coalesce((
    select jsonb_agg(g.name order by g.name) from work.task_tag x join public.tag g on g.id = x.tag_id where x.task_id = p_task), '[]'));
end $$;
comment on function work.set_task_tags(uuid, text[]) is '작업일지 화면: 테스크의 태그를 이 목록 그대로 맞춘다';

revoke execute on function work.set_task_epic(uuid, uuid), work.set_task_tags(uuid, text[]) from public, anon;
grant execute on function work.set_task_epic(uuid, uuid), work.set_task_tags(uuid, text[]) to authenticated, service_role;

notify pgrst, 'reload schema';
