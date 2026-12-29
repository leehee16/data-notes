-- 메뉴 권한을 '계정 관리'에서 바꾼다. 메뉴마다 누가 가질 수 있고 남의 자료를 어디까지 줄 수 있는지를 표에 적는다.
--   account_area: 한 줄 = 작업공간의 메뉴 하나. account_access.area가 여기를 가리킨다
--   set_account_access: 계정 관리에서 관리 권한이 있는 로그인만. 자기 권한은 바꾸지 않는다
set local lock_timeout = '5s';

create table public.account_area (
  key text primary key,
  available_to text not null constraint account_area_available_to_check check (available_to in ('person', 'everyone')),
  top_access text not null constraint account_area_top_access_check check (top_access in ('read', 'write'))
);
comment on table public.account_area is '작업공간의 메뉴. 줄 하나가 메뉴 하나';
comment on column public.account_area.key is '메뉴(admin/features의 key)';
comment on column public.account_area.available_to is 'person 사람 계정만 / everyone 모든 계정';
comment on column public.account_area.top_access is '남의 자료에 줄 수 있는 가장 높은 단계. read 보기 / write 쓰기';
insert into public.account_area (key, available_to, top_access) values
  ('dashboard', 'everyone', 'read'), ('timeline', 'everyone', 'read'), ('tracker', 'everyone', 'read'),
  ('purchases', 'everyone', 'read'), ('schema', 'everyone', 'read'), ('accounts', 'everyone', 'read'),
  ('editor', 'everyone', 'write'), ('home', 'everyone', 'write'), ('clipboard', 'person', 'read');
alter table public.account_area enable row level security;
revoke all on public.account_area from public, anon, authenticated;
grant select on public.account_area to authenticated;
grant all on public.account_area to service_role;
create policy account_area_read on public.account_area for select to authenticated
using ((select public.workspace_owner('accounts')) is not null);

-- 메뉴 이름과 '남의 자료는 어디까지'는 글자로 박아 두지 않고 account_area를 본다
alter table public.account_access
  drop constraint account_access_area_check,
  drop constraint account_access_ready_check,
  add constraint account_access_area_fkey foreign key (area) references public.account_area(key) on update cascade;
create function public.check_account_access() returns trigger
language plpgsql security definer set search_path = '' as $$
declare rule public.account_area;
begin
  select * into rule from public.account_area where key = new.area;
  if rule.available_to = 'person' and (select kind from public.account where key = new.account) <> 'person' then
    raise exception '사람 계정만 쓰는 메뉴예요: %', new.area using errcode = '23514';
  end if;
  if new.account <> new.owner and array_position(array['read', 'write', 'manage'], new.access) > array_position(array['read', 'write', 'manage'], rule.top_access) then
    raise exception '이 메뉴는 남의 자료에 %까지만 줄 수 있어요: %', rule.top_access, new.area using errcode = '23514';
  end if;
  return new;
end $$;
revoke execute on function public.check_account_access() from public, anon, authenticated;
create trigger check_account_access before insert or update on public.account_access for each row execute function public.check_account_access();

-- 이 로그인이 p_account의 권한을 바꿀 수 있으면, 그 계정이 보게 될 자료의 주인(바꾸는 사람)의 key
create function public.access_giver(p_account text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare giver text; target public.account;
begin
  select key into giver from public.account where login_id = public.workspace_owner('accounts', 'manage');
  select * into target from public.account where key = p_account;
  if giver is null or target.key is null or target.login_id = auth.uid() or target.key = giver then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return giver;
end $$;
revoke execute on function public.access_giver(text) from public, anon, authenticated;

-- 한 계정의 한 메뉴를 꺼짐(null), 보기(read), 쓰기(write)로
create function public.set_account_access(p_account text, p_area text, p_access text) returns void
language plpgsql security definer set search_path = '' as $$
declare giver text := public.access_giver(p_account);
begin
  if p_access is null then
    delete from public.account_access where account = p_account and area = p_area;
  elsif p_access in ('read', 'write') then
    insert into public.account_access (account, area, owner, access) values (p_account, p_area, giver, p_access)
    on conflict (account, area) do update set access = excluded.access;
  else
    raise exception 'Unknown access' using errcode = '22023';
  end if;
end $$;
comment on function public.set_account_access(text, text, text) is '계정 관리: 한 계정의 한 메뉴 권한. null은 꺼짐';

revoke execute on function public.set_account_access(text, text, text) from public, anon;
grant execute on function public.set_account_access(text, text, text) to authenticated;
