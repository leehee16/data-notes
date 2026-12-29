-- 에이전트마다 쓰는 MCP 도구를 켜고 끄고, '계정 관리'에서 에이전트 계정을 더한다.
--   mcp_tool: 한 줄 = 작업공간 MCP의 도구 하나
--   account_tool: 한 줄 = 한 에이전트 계정에 켜 둔 도구 하나. 줄이 없으면 꺼짐. 사람 계정은 메뉴 권한만 본다
set local lock_timeout = '5s';

create table public.mcp_tool (
  name text primary key,
  title text not null,
  area text not null constraint mcp_tool_area_fkey references public.account_area(key) on update cascade,
  needs text not null constraint mcp_tool_needs_check check (needs in ('read', 'write'))
);
comment on table public.mcp_tool is '작업공간 MCP의 도구. 줄 하나가 도구 하나';
comment on column public.mcp_tool.name is 'MCP에서 부르는 이름';
comment on column public.mcp_tool.title is '화면에 보이는 이름';
comment on column public.mcp_tool.area is '이 도구가 쓰는 메뉴';
comment on column public.mcp_tool.needs is '그 메뉴에 필요한 권한. read 보기 / write 쓰기';
create table public.account_tool (
  account text not null constraint account_tool_account_fkey references public.account(key) on update cascade on delete cascade,
  tool text not null constraint account_tool_tool_fkey references public.mcp_tool(name) on update cascade on delete cascade,
  primary key (account, tool)
);
comment on table public.account_tool is '에이전트 계정에 켜 둔 MCP 도구. 줄이 없으면 꺼짐';

insert into public.mcp_tool (name, title, area, needs) values
  ('get_writing_guide', '글 쓰는 법 보기', 'editor', 'read'), ('list_posts', '글 목록', 'editor', 'read'),
  ('read_post', '글 읽기', 'editor', 'read'), ('list_comments', '코멘트와 답', 'editor', 'read'),
  ('create_post', '새 글', 'editor', 'write'), ('update_post', '글 고치기', 'editor', 'write');
-- 지금 쓰고 있는 claude는 모두 켜짐. 새 계정은 꺼짐으로 시작한다
insert into public.account_tool (account, tool) select a.key, t.name from public.account a cross join public.mcp_tool t where a.key = 'claude';

alter table public.mcp_tool enable row level security;
alter table public.account_tool enable row level security;
revoke all on public.mcp_tool, public.account_tool from public, anon, authenticated;
grant select on public.mcp_tool, public.account_tool to authenticated;
grant all on public.mcp_tool, public.account_tool to service_role;
create policy mcp_tool_read on public.mcp_tool for select to authenticated using ((select public.workspace_owner('accounts')) is not null);
create policy account_tool_read on public.account_tool for select to authenticated using ((select public.workspace_owner('accounts')) is not null);

-- MCP 서버가 도구를 돌리기 전에 묻는다: 이 로그인이 이 도구를 써도 되나
create function public.tool_allowed(p_tool text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.mcp_tool t join public.account a on a.login_id = auth.uid()
     where t.name = p_tool and public.workspace_owner(t.area, t.needs) is not null
       and (a.kind = 'person' or exists (select 1 from public.account_tool o where o.account = a.key and o.tool = t.name)))
$$;
comment on function public.tool_allowed(text) is '이 로그인이 이 MCP 도구를 써도 되나: 메뉴 권한이 있고, 에이전트면 켜 둔 도구';
revoke execute on function public.tool_allowed(text) from public, anon;
grant execute on function public.tool_allowed(text) to authenticated;

-- 도구 켜고 끄기. 메뉴 권한을 바꿀 수 있는 사람만, 에이전트 계정만
create function public.set_account_tool(p_account text, p_tool text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.access_giver(p_account);
  if (select kind from public.account where key = p_account) <> 'agent' then
    raise exception '에이전트 계정만 도구를 고를 수 있어요' using errcode = '23514';
  end if;
  if p_on then
    insert into public.account_tool (account, tool) values (p_account, p_tool) on conflict do nothing;
  else
    delete from public.account_tool where account = p_account and tool = p_tool;
  end if;
end $$;
comment on function public.set_account_tool(text, text, boolean) is '계정 관리: 에이전트의 MCP 도구 켜고 끄기';

-- 에이전트 계정 더하기. 로그인은 엣지 함수 account-create가 먼저 만들고, 그 번호로 부른 사람의 토큰으로 부른다.
-- 권한도 도구도 없이 시작한다. key는 이메일 앞부분에서 만든다.
create function public.account_add(p_name text, p_email text, p_login uuid) returns text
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
  made := base;
  while exists (select 1 from public.account where key = made) loop n := n + 1; made := base || '-' || n; end loop;
  insert into public.account (key, name, kind, author_id, login_id) values (made, btrim(p_name), 'agent', giver, p_login);
  return made;
end $$;
comment on function public.account_add(text, text, uuid) is '계정 관리: 에이전트 계정 더하기. 엣지 함수 account-create가 부른다';
revoke execute on function public.set_account_tool(text, text, boolean), public.account_add(text, text, uuid) from public, anon;
grant execute on function public.set_account_tool(text, text, boolean), public.account_add(text, text, uuid) to authenticated;
