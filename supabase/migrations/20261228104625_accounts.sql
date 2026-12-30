-- 작업공간의 계정과 권한. 사람과 에이전트가 같은 표에 있고, 누구의 자료를 보는지만 다르다.
--   account: 한 줄 = 작업공간에 이름이 있는 계정 하나. 지금까지의 blog_writers
--   account_access: 한 줄 = 한 계정이 한 메뉴에서 누구의 자료를 어디까지 다루는지. 지금까지의 agent_permissions
-- 옛 방식(blog_admin, reads_workspace, areas, readable_workspace, blog_writers라는 이름, author_id 칸)도 그대로 통한다. 메뉴마다 새 방식으로 옮긴 뒤에 뺀다.
set local lock_timeout = '5s';

-- 1. account
alter table public.blog_writers rename to account;
alter table public.account add column kind text not null default 'agent' constraint account_kind_check check (kind in ('person', 'agent'));
update public.account set kind = 'person' where login_id = author_id;
comment on table public.account is '작업공간에 이름이 있는 계정. 글과 코멘트의 쓴 사람도 여기를 가리킨다';
comment on column public.account.key is '계정을 가리키는 이름';
comment on column public.account.name is '화면에 보이는 이름';
comment on column public.account.kind is 'person 사람 / agent 에이전트';
comment on column public.account.login_id is '들어올 때 쓰는 로그인. 비어 있으면 이름만 있다';
comment on column public.account.author_id is '옛 칸. 누구의 자료인지는 account_access.owner가 정한다';
-- 옛 이름으로 읽고 쓰는 곳(hojin-dw의 data-fill, 글쓰기 함수)을 위한 뷰
create view public.blog_writers with (security_invoker = true) as select key, name, author_id, login_id, badge from public.account;
comment on view public.blog_writers is '옛 이름. 표는 public.account';
revoke all on public.blog_writers from public, anon, authenticated, service_role;
grant select on public.blog_writers to authenticated;
grant all on public.blog_writers to service_role;

-- 2. account_access
drop trigger sync_agent_token on public.agent_permissions;
drop trigger sync_agent_token on public.account;
alter table public.agent_permissions rename to account_access;
alter table public.account_access rename column writer to account;
alter table public.account_access rename constraint agent_permissions_pkey to account_access_pkey;
alter table public.account_access rename constraint agent_permissions_writer_fkey to account_access_account_fkey;
alter table public.account_access add column owner text constraint account_access_owner_fkey references public.account(key) on update cascade on delete cascade;
update public.account_access p set owner = o.key from public.account a join public.account o on o.login_id = a.author_id where a.key = p.account;
alter table public.account_access alter column owner set not null;
alter table public.account_access drop constraint agent_permissions_area_check, drop constraint agent_permissions_access_check, drop constraint write_only_where_ready;
alter table public.account_access
  add constraint account_access_area_check check (area in ('dashboard', 'clipboard', 'timeline', 'tracker', 'purchases', 'schema', 'editor', 'home', 'accounts')),
  add constraint account_access_access_check check (access in ('read', 'write', 'manage')),
  -- 사람마다 나뉘지 않는 메뉴
  add constraint account_access_one_owner_check check (owner = 'hojin' or area not in ('purchases', 'schema', 'home', 'accounts')),
  -- 남의 자료를 고치는 규칙은 아직 글 관리와 홈에만 있다
  add constraint account_access_ready_check check (access = 'read' or account = owner or access = 'write' and area in ('editor', 'home'));
comment on table public.account_access is '한 계정이 한 메뉴에서 누구의 자료를 어디까지 다루는지. 줄이 없으면 그 메뉴가 보이지 않는다';
comment on column public.account_access.account is '들어온 계정';
comment on column public.account_access.area is '메뉴(admin/features의 key)';
comment on column public.account_access.owner is '보는 자료의 주인. 에이전트는 hojin, 초대한 사람은 자기 자신';
comment on column public.account_access.access is 'read 보기 / write 제가 만든 것을 더하고 고치기 / manage 전부 고치기와 공개';

-- 3. 권한을 묻는 함수
-- 이 로그인이 그 메뉴에서 다루는 자료의 주인. 권한이 모자라면 null. 주인 자신에게도 같은 방식으로 답한다.
create function public.workspace_owner(p_area text, p_access text default 'read') returns uuid
language sql stable security definer set search_path = '' as $$
  select o.login_id from public.account a join public.account_access p on p.account = a.key join public.account o on o.key = p.owner
   where a.login_id = auth.uid() and p.area = p_area
     and array_position(array['read', 'write', 'manage'], p.access) >= array_position(array['read', 'write', 'manage'], p_access)
$$;
revoke execute on function public.workspace_owner(text, text) from public, anon;
grant execute on function public.workspace_owner(text, text) to authenticated, service_role;
comment on function public.workspace_owner(text, text) is '이 로그인이 그 메뉴에서 다루는 자료의 주인. 권한이 모자라면 null';

-- 옛 함수: 주인 자신에게는 null
create or replace function public.readable_workspace(p_area text, p_access text default 'read') returns uuid
language sql stable security definer set search_path = '' as $$
  select nullif(public.workspace_owner(p_area, p_access), auth.uid())
$$;

-- 4. 토큰. 권한이 바뀌면 그 계정의 app_metadata.access를 새로 적는다. 예: {"editor": {"owner": "…", "access": "write"}}
create function public.sync_account_token() returns trigger
language plpgsql security definer set search_path = '' as $$
declare logins uuid[];
begin
  if tg_table_name = 'account_access' then
    select array_agg(a.login_id) into logins from public.account a
     where a.key in (case when tg_op <> 'INSERT' then old.account end, case when tg_op <> 'DELETE' then new.account end);
  else -- 로그인이 바뀐 계정과, 그 계정의 자료를 보는 계정
    select array_agg(a.login_id) into logins from public.account_access p join public.account a on a.key = p.account
     where p.owner = new.key;
    logins := logins || array[case when tg_op <> 'INSERT' then old.login_id end, case when tg_op <> 'DELETE' then new.login_id end];
  end if;
  update auth.users u set raw_app_meta_data = (coalesce(u.raw_app_meta_data, '{}') - 'access' - 'reads_workspace' - 'areas') || coalesce((
    select jsonb_build_object('access', jsonb_object_agg(p.area, jsonb_build_object('owner', o.login_id, 'access', p.access)))
      -- 옛 화면이 읽는 것. 남의 자료를 보는 계정에만 있다
      || case when a.login_id <> a.author_id then jsonb_build_object('reads_workspace', a.author_id,
           'areas', jsonb_object_agg(p.area, case p.access when 'read' then 'read' else 'write' end)) else '{}' end
    from public.account a join public.account_access p on p.account = a.key join public.account o on o.key = p.owner
    where a.login_id = u.id group by a.login_id, a.author_id), '{}')
  where u.id = any (logins);
  return null;
end $$;
revoke execute on function public.sync_account_token() from public, anon, authenticated;
create trigger sync_account_token after insert or update or delete on public.account_access for each row execute function public.sync_account_token();
create trigger sync_account_token after delete or update of login_id, author_id on public.account for each row execute function public.sync_account_token();
drop function public.sync_agent_token();

insert into public.account_access (account, area, owner, access)
select 'hojin', area, 'hojin', 'manage' from unnest(array['dashboard', 'clipboard', 'timeline', 'tracker', 'purchases', 'schema', 'editor', 'home', 'accounts']) area;
update public.account_access set access = access where account <> 'hojin'; -- 이미 있던 계정의 토큰에도 access를 적는다

-- 5. '계정 관리' 화면
create function public.account_list() returns table (key text, name text, kind text, badge text, email text, can_set_password boolean, access jsonb)
language sql stable security definer set search_path = '' as $$
  select a.key, a.name, a.kind, a.badge, u.email::text, coalesce(a.login_id <> auth.uid(), false) and public.workspace_owner('accounts', 'manage') is not null,
    coalesce((select jsonb_agg(jsonb_build_object('area', p.area, 'owner', o.name, 'access', p.access)) from public.account_access p join public.account o on o.key = p.owner where p.account = a.key), '[]')
  from public.account a left join auth.users u on u.id = a.login_id
  where public.workspace_owner('accounts') is not null
  order by a.kind desc, a.name
$$;
comment on function public.account_list() is '계정 관리의 목록. 계정 관리를 볼 수 있는 로그인에만 답한다';
-- 엣지 함수 account-password가 묻는다: 이 로그인이 비밀번호를 정해 줄 수 있는 계정이면 그 로그인 번호, 아니면 null. 자기 것은 여기서 바꾸지 않는다.
create function public.account_login(p_key text) returns uuid
language sql stable security definer set search_path = '' as $$
  select a.login_id from public.account a
   where a.key = p_key and a.login_id <> auth.uid() and public.workspace_owner('accounts', 'manage') is not null
$$;
comment on function public.account_login(text) is '비밀번호를 정해 줄 수 있는 계정의 로그인 번호. 엣지 함수 account-password가 부른 사람의 토큰으로 묻는다';
revoke execute on function public.account_list(), public.account_login(text) from public, anon;
grant execute on function public.account_list(), public.account_login(text) to authenticated;

-- 6. 글에 넣을 사진. 글을 쓸 수 있는 계정이 올리고, 주인은 그 글 관리의 주인이다.
alter table public.images alter column user_id set default coalesce(public.workspace_owner('editor', 'write'), auth.uid());
create policy workspace_writer_insert on public.images for insert to authenticated
with check (user_id = (select public.workspace_owner('editor', 'write')));
create policy images_writer_insert on storage.objects for insert to authenticated
with check (bucket_id = 'images' and (storage.foldername(name))[1] = (select public.workspace_owner('editor', 'write'))::text);
