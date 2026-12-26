-- 에이전트마다 메뉴별 권한을 따로 주고, 주인이 만들어 준 일회용 코드로 들어오게 한다.
--   agent_permissions: 글쓴이(blog_writers) × 영역(작업공간 메뉴의 key) = read | write. 줄이 없는 영역은 보이지 않는다.
--   login_codes: 주인이 '에이전트' 화면에서 만든 코드. 10분 안에 한 번 쓴다. edge function agent-login이 로그인으로 바꾼다.
create table public.agent_permissions (
  writer text not null references public.blog_writers(key) on update cascade on delete cascade,
  area text not null check (area in ('dashboard', 'clipboard', 'timeline', 'tracker', 'purchases', 'schema', 'editor', 'home')),
  access text not null check (access in ('read', 'write')),
  primary key (writer, area),
  constraint write_only_where_ready check (access = 'read' or area = 'editor')  -- 에이전트가 쓰는 정책은 아직 글 관리(글과 코멘트)에만 있다
);
comment on table public.agent_permissions is '에이전트가 작업공간의 어느 메뉴를 읽거나 쓸 수 있는지. 줄이 없으면 보이지 않는다';
alter table public.agent_permissions enable row level security;
revoke all on public.agent_permissions from public, anon, authenticated;

-- 이 로그인이 그 영역을 볼 수 있는 작업공간의 주인. 권한이 없거나 주인 자신이면 null. p_access가 write면 쓸 수 있는 영역만.
create function public.readable_workspace(p_area text, p_access text default 'read') returns uuid
language sql stable security definer set search_path = '' as $$
  select w.author_id from public.blog_writers w join public.agent_permissions p on p.writer = w.key
   where w.login_id = auth.uid() and w.login_id <> w.author_id and p.area = p_area and (p_access = 'read' or p.access = 'write')
$$;
revoke execute on function public.readable_workspace(text, text) from public, anon;
grant execute on function public.readable_workspace(text, text) to authenticated;

-- 기록 DB(hojin-dw)의 함수와 화면의 메뉴는 이 표를 못 읽으므로, 같은 내용을 로그인 토큰(app_metadata)에 옮겨 적는다.
create function public.sync_agent_token() returns trigger
language plpgsql security definer set search_path = '' as $$
declare logins uuid[];
begin
  if tg_table_name = 'agent_permissions' then
    select array_agg(w.login_id) into logins from public.blog_writers w
     where w.key in (case when tg_op <> 'INSERT' then old.writer end, case when tg_op <> 'DELETE' then new.writer end);
  else
    logins := array[case when tg_op <> 'INSERT' then old.login_id end, case when tg_op <> 'DELETE' then new.login_id end];
  end if;
  update auth.users u set raw_app_meta_data = (u.raw_app_meta_data - 'reads_workspace' - 'areas') || coalesce((
    select jsonb_build_object('reads_workspace', w.author_id, 'areas', jsonb_object_agg(p.area, p.access))
    from public.blog_writers w join public.agent_permissions p on p.writer = w.key
    where w.login_id = u.id group by w.author_id), '{}')
  where u.id = any (logins) and not exists (select 1 from public.blog_writers o where o.author_id = u.id);
  return null;
end $$;
revoke execute on function public.sync_agent_token() from public, anon, authenticated;
create trigger sync_agent_token after insert or update or delete on public.agent_permissions
for each row execute function public.sync_agent_token();
create trigger sync_agent_token after update of login_id, author_id or delete on public.blog_writers
for each row execute function public.sync_agent_token();

-- 지금 Claude의 권한을 그대로 옮긴다.
insert into public.agent_permissions (writer, area, access)
select 'claude', a, case when a = 'editor' then 'write' else 'read' end
from unnest(array['dashboard', 'clipboard', 'timeline', 'tracker', 'purchases', 'schema', 'editor', 'home']) a;

-- 한 묶음이던 읽기 정책을 영역별로 바꾼다. 주인의 정책은 그대로다.
alter policy workspace_reader on public.blog_drafts using (author_id = (select public.readable_workspace('editor')));
alter policy workspace_reader on public.blog_writers using (author_id = (select public.readable_workspace('editor')));
alter policy workspace_reader on public.images using (user_id = (select public.readable_workspace('editor')));
alter policy workspace_reader on public.clipboard_items using (user_id = (select public.readable_workspace('clipboard')));
alter policy workspace_reader on public.clipboard_categories using (user_id = (select public.readable_workspace('clipboard')));
alter policy workspace_reader on public.clipboard_item_insights using (user_id = (select public.readable_workspace('clipboard')));
alter policy workspace_reader on public.clipboard_item_memos using (user_id = (select public.readable_workspace('clipboard')));
alter policy workspace_reader on public.trackers using (user_id = (select public.readable_workspace('tracker')));
alter policy workspace_reader on public.tracker_categories using (user_id = (select public.readable_workspace('tracker')));
alter policy workspace_reader on public.tracker_entries using (user_id = (select public.readable_workspace('tracker')));
alter policy workspace_reader on public.tracker_sources using (user_id = (select public.readable_workspace('tracker')));
alter policy workspace_reader on public.tracker_source_rules using (user_id = (select public.readable_workspace('tracker')));
alter policy workspace_reader on public.parcel_lookups using (user_id = (select public.readable_workspace('timeline')));
alter policy workspace_reader on public.workspace_dashboard_layouts using (user_id = (select public.readable_workspace('dashboard')));
alter policy workspace_reader on public.clipboard_archive using (user_id = (select public.readable_workspace('clipboard')) and deleted_at is null);
alter policy workspace_reader on public.clipboard_ai_runs
using (exists (select 1 from public.clipboard_archive a where a.id = archive_id and a.user_id = (select public.readable_workspace('clipboard'))));
alter policy workspace_reader on public.model_quota_latest using ((select public.readable_workspace('dashboard')) = '5b797113-584b-42dd-9347-f527b4a45589'::uuid);
alter policy workspace_reader on public.model_quota_history using ((select public.readable_workspace('dashboard')) = '5b797113-584b-42dd-9347-f527b4a45589'::uuid);
alter policy workspace_reader on storage.objects
using ((storage.foldername(name))[1] = case bucket_id when 'images' then (select public.readable_workspace('editor'))::text when 'clipboard-files' then (select public.readable_workspace('clipboard'))::text end);
alter policy workspace_reader on realtime.messages
using (extension = 'broadcast' and private and topic = (select realtime.topic()) and (select realtime.topic()) = 'clipboard:' || (select public.readable_workspace('clipboard'))::text);
alter policy workspace_writer_insert on public.blog_drafts
with check (author_id = (select public.readable_workspace('editor', 'write')) and writer = (select public.blog_login_writer()) and trashed_at is null);
alter policy workspace_writer_update on public.blog_drafts
using (author_id = (select public.readable_workspace('editor', 'write')) and writer = (select public.blog_login_writer()) and trashed_at is null)
with check (author_id = (select public.readable_workspace('editor', 'write')) and writer = (select public.blog_login_writer()) and trashed_at is null);
-- 읽기만 하는 에이전트는 코멘트를 남기지 못한다.
alter policy draft_owner_insert on public.blog_comments
with check (exists (select 1 from public.blog_draft_paragraphs p where p.id = paragraph_id)
  and ((select auth.jwt())->'app_metadata'->'blog_admin' = 'true'::jsonb or (select public.readable_workspace('editor', 'write')) is not null));

do $do$
declare r record; def text;
begin
  for r in select * from (values
    ('public.clipboard_archive_states(uuid[],uuid[])', 'clipboard'), ('public.search_clipboard_items(text,text,integer,integer)', 'clipboard'),
    ('public.clipboard_archive_trash_page(integer,integer,text)', 'clipboard'), ('public.tracker_v2_day_counts(uuid,uuid,date,date)', 'tracker'), ('public.schema_map()', 'schema')
  ) v(fn, area) loop
    def := pg_get_functiondef(r.fn::regprocedure);
    if strpos(def, 'public.readable_workspace()') = 0 then raise exception '바꿀 곳이 없어요: %', r.fn; end if;
    execute replace(def, 'public.readable_workspace()', format('public.readable_workspace(%L)', r.area));
  end loop;
end $do$;
drop function public.readable_workspace();

-- 일회용 코드
create table public.login_codes (
  code text primary key,
  login_id uuid not null unique references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
comment on table public.login_codes is '주인이 에이전트에게 만들어 준 로그인 코드. 에이전트마다 하나이고, 쓰면 지워진다';
alter table public.login_codes enable row level security;
revoke all on public.login_codes from public, anon, authenticated, service_role;

-- 주인이 화면에서 제 에이전트의 코드를 만든다. 로그인한 주인만 부를 수 있어서 에이전트는 제 코드를 만들지 못한다.
create function public.issue_login_code(p_writer text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_login uuid; v_code text := replace(gen_random_uuid()::text, '-', '');
begin
  if (auth.jwt()->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  select w.login_id into v_login from public.blog_writers w where w.key = p_writer and w.author_id = auth.uid() and w.login_id <> w.author_id;
  if v_login is null then raise exception '로그인이 있는 에이전트가 아니에요: %', p_writer using errcode = 'PT404'; end if;
  insert into public.login_codes values (v_code, v_login, now() + interval '10 minutes')
  on conflict (login_id) do update set code = excluded.code, expires_at = excluded.expires_at;
  return v_code;
end $$;
revoke execute on function public.issue_login_code(text) from public, anon, service_role;
grant execute on function public.issue_login_code(text) to authenticated;

-- 코드를 쓰면 바로 지우고 그 계정의 이메일을 돌려준다. 없거나 지난 코드는 null. edge function agent-login만 부른다.
create function public.use_login_code(p_code text) returns text
language sql security definer set search_path = '' as $$
  with used as (delete from public.login_codes where code = p_code returning login_id, expires_at)
  select u.email::text from used join auth.users u on u.id = used.login_id where used.expires_at > now()
$$;
revoke execute on function public.use_login_code(text) from public, anon, authenticated;
grant execute on function public.use_login_code(text) to service_role;
