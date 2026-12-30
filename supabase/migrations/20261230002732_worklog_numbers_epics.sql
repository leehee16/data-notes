-- 작업일지의 테스크에 번호를 붙이고 에픽과 태그를 둔다. (#218, 앞서 20261230003000_shared_tags.sql)
--   work.task.number: 테스크 번호. 옛 것은 처음 한 날 순(같은 날은 마지막으로 적은 때 순), 새 것은 이어서. 지운 번호는 다시 안 쓴다
--   work.epic: 한 줄 = 에픽 하나(한 목표를 향한 테스크 묶음). 호진이 만든다
--   work.task_tag: 한 줄 = 테스크 하나에 붙은 태그 하나. 태그는 public.tag
set local lock_timeout = '5s';

create table work.epic (
  id uuid primary key default gen_random_uuid(),
  name text not null constraint epic_name_check check (name = btrim(name) and char_length(name) between 1 and 40),
  position integer not null
);
-- 대소문자와 전각 차이만 있으면 같은 에픽이다(log_task가 이름을 찾는 셈과 같다)
create unique index epic_name_key on work.epic (blog.tag_key(name));
comment on table work.epic is '에픽. 한 줄 = 에픽 하나';
comment on column work.epic.id is '에픽 번호';
comment on column work.epic.name is '화면에 보이는 이름';
comment on column work.epic.position is '목록에서의 순서. 작은 것이 먼저';

create function work.next_epic_position() returns integer language sql stable set search_path to ''
as $$ select coalesce(max(position), 0) + 1 from work.epic $$;
alter table work.epic alter column position set default work.next_epic_position();

alter table work.task add column number integer,
  add column epic_id uuid constraint task_epic_id_fkey references work.epic(id) on delete set null;
update work.task t set number = n.num from (
  select x.id, row_number() over (order by (select min(e.log_date) from work.log_entry e where e.task_id = x.id), x.recorded_at, x.id) as num
    from work.task x) n
 where n.id = t.id;
alter table work.task alter column number set not null, add constraint task_number_key unique (number);
alter table work.task alter column number add generated always as identity;
select setval(pg_get_serial_sequence('work.task', 'number'), coalesce(max(number), 0) + 1, false) from work.task;
create index task_epic_id on work.task (epic_id);
comment on column work.task.number is '테스크 번호(#243)';
comment on column work.task.epic_id is '에픽 번호(work.epic.id). 아직 안 정했으면 비어 있음';

create table work.task_tag (
  task_id uuid not null constraint task_tag_task_id_fkey references work.task(id) on delete cascade,
  tag_id uuid not null constraint task_tag_tag_id_fkey references public.tag(id) on delete cascade,
  primary key (task_id, tag_id)
);
create index task_tag_tag_id on work.task_tag (tag_id);
comment on table work.task_tag is '테스크에 붙은 태그. 한 줄 = 테스크 하나에 붙은 태그 하나';
comment on column work.task_tag.task_id is '어느 테스크';
comment on column work.task_tag.tag_id is '태그 번호(public.tag.id)';

create view work.tags with (security_invoker = true) as select id, name from public.tag;
comment on view work.tags is '작업일지 화면이 읽는 태그. public.tag 그대로';

-- ---- 태그: 작업일지까지 세 곳
create or replace function public.drop_left_tag() returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  delete from public.tag g where g.id = old.tag_id
    and not exists (select 1 from blog.draft_tags x where x.tag_id = g.id)
    and not exists (select 1 from purchase.product_tags x where x.tag_id = g.id)
    and not exists (select 1 from work.task_tag x where x.tag_id = g.id);
  return null;
end $$;
create trigger drop_left_tag after delete on work.task_tag for each row execute function public.drop_left_tag();

create or replace function blog.remove_tag(p_id uuid, p_into uuid default null) returns void language plpgsql security definer set search_path to ''
as $$
declare v_name text; v_into text;
begin
  if (auth.jwt()->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  perform 1 from public.tag where id in (p_id, p_into) for update;
  select name into v_name from public.tag where id = p_id;
  select name into v_into from public.tag where id = p_into;
  if v_name is null or p_id = p_into or p_into is not null and v_into is null then
    raise exception '태그가 없어요.' using errcode = 'PT404';
  end if;
  insert into purchase.change_log (target_table, target_id, field, before_value, after_value)
    select 'product_tags', x.product_number, 'tag', v_name, v_into from purchase.product_tags x where x.tag_id = p_id;
  if p_into is not null then
    insert into purchase.product_tags (product_number, tag_id, picked_by, picked_at)
      select product_number, p_into, picked_by, picked_at from purchase.product_tags where tag_id = p_id
      on conflict do nothing;
    insert into work.task_tag (task_id, tag_id) select task_id, p_into from work.task_tag where tag_id = p_id
      on conflict do nothing;
  end if;
  perform blog.replace_tag_name(p_id, v_name, v_into);
  delete from public.tag where id = p_id;
end $$;

drop policy tag_read on public.tag;
create policy tag_read on public.tag for select to authenticated using (
  (select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb
  or (select public.readable_workspace('editor')) is not null
  or (select purchase.can_read())
  or (select public.workspace_owner('worklog')) is not null);

-- ---- 에픽 화면에서 하는 일. 만들기, 이름, 순서, 합치기, 지우기는 작업일지를 관리하는 계정(호진)만
create function work.order_epics(p_ids uuid[]) returns void language sql set search_path to ''
as $$
  update work.epic c set position = o.n from unnest(p_ids) with ordinality o(id, n) where c.id = o.id;
$$;

-- 지우기(p_into가 비면 테스크의 에픽만 비운다)와 합치기(p_into로 테스크를 옮긴다)
create function work.remove_epic(p_id uuid, p_into uuid default null) returns void language plpgsql security definer set search_path to ''
as $$
begin
  if public.workspace_owner('worklog', 'manage') is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  perform 1 from work.epic where id in (p_id, p_into) for update;
  if not exists (select 1 from work.epic where id = p_id) or p_id = p_into
    or p_into is not null and not exists (select 1 from work.epic where id = p_into) then
    raise exception '에픽이 없어요.' using errcode = 'PT404';
  end if;
  update work.task set epic_id = p_into where epic_id = p_id;
  delete from work.epic where id = p_id;
end $$;

-- ---- 권한
alter table work.epic enable row level security;
alter table work.task_tag enable row level security;
revoke all on work.epic, work.task_tag, work.tags from public, anon, authenticated;
grant select on work.epic, work.task_tag, work.tags to authenticated;
grant insert (name), update (name, position) on work.epic to authenticated;
grant all on work.epic, work.task_tag, work.tags to service_role;
create policy epic_read on work.epic for select to authenticated using ((select public.workspace_owner('worklog')) is not null);
create policy epic_add on work.epic for insert to authenticated with check ((select public.workspace_owner('worklog', 'manage')) is not null);
create policy epic_change on work.epic for update to authenticated
  using ((select public.workspace_owner('worklog', 'manage')) is not null)
  with check ((select public.workspace_owner('worklog', 'manage')) is not null);
create policy task_tag_read on work.task_tag for select to authenticated using ((select public.workspace_owner('worklog')) is not null);
revoke all on function work.next_epic_position(), work.order_epics(uuid[]), work.remove_epic(uuid, uuid) from public, anon;
grant execute on function work.next_epic_position(), work.order_epics(uuid[]), work.remove_epic(uuid, uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
