-- AI가 제 계정으로 작업공간에 들어오는 입구.
--   읽기: 로그인의 app_metadata.reads_workspace에 적힌 주인의 기록을, 화면이 읽는 만큼 읽기만 한다. 이 값은 서버만 적을 수 있다.
--   쓰기: 글과 코멘트뿐. blog_writers.login_id로 이어진 글쓴이 이름으로 남고, 글은 주인의 글 관리에 들어간다.
--   공개, 휴지통, 나머지 기록 고치기는 지금처럼 주인(blog_admin)만 한다. 주인의 정책은 그대로 두고 더하기만 한다.
-- 새 표를 화면에서 읽게 되면 주인 정책 옆에 workspace_reader 정책도 하나 둔다.

create function public.readable_workspace() returns uuid
language sql stable set search_path = '' as $$
  select nullif((select auth.jwt())->'app_metadata'->>'reads_workspace', '')::uuid
$$;
comment on function public.readable_workspace() is '이 로그인이 읽을 수 있는 작업공간의 주인. 주인 자신이나 그 밖의 로그인은 null';
revoke execute on function public.readable_workspace() from public, anon;
grant execute on function public.readable_workspace() to authenticated;

-- 1. 읽기
create policy workspace_reader on public.blog_drafts for select to authenticated using (author_id = (select public.readable_workspace()));
create policy workspace_reader on public.blog_writers for select to authenticated using (author_id = (select public.readable_workspace()));
create policy workspace_reader on public.clipboard_items for select to authenticated using (user_id = (select public.readable_workspace()));
create policy workspace_reader on public.clipboard_categories for select to authenticated using (user_id = (select public.readable_workspace()));
create policy workspace_reader on public.clipboard_item_insights for select to authenticated using (user_id = (select public.readable_workspace()));
create policy workspace_reader on public.clipboard_item_memos for select to authenticated using (user_id = (select public.readable_workspace()));
create policy workspace_reader on public.parcel_lookups for select to authenticated using (user_id = (select public.readable_workspace()));
create policy workspace_reader on public.images for select to authenticated using (user_id = (select public.readable_workspace()));
create policy workspace_reader on public.trackers for select to authenticated using (user_id = (select public.readable_workspace()));
create policy workspace_reader on public.tracker_categories for select to authenticated using (user_id = (select public.readable_workspace()));
create policy workspace_reader on public.tracker_entries for select to authenticated using (user_id = (select public.readable_workspace()));
create policy workspace_reader on public.tracker_sources for select to authenticated using (user_id = (select public.readable_workspace()));
create policy workspace_reader on public.tracker_source_rules for select to authenticated using (user_id = (select public.readable_workspace()));
create policy workspace_reader on public.workspace_dashboard_layouts for select to authenticated using (user_id = (select public.readable_workspace()));
create policy workspace_reader on public.clipboard_archive for select to authenticated using (user_id = (select public.readable_workspace()) and deleted_at is null);
create policy workspace_reader on public.clipboard_ai_runs for select to authenticated
using (exists (select 1 from public.clipboard_archive a where a.id = archive_id and a.user_id = (select public.readable_workspace())));
-- AI 사용량 표에는 주인 칸이 없어서 주인 정책과 같은 계정을 적는다.
create policy workspace_reader on public.model_quota_latest for select to authenticated using ((select public.readable_workspace()) = '5b797113-584b-42dd-9347-f527b4a45589'::uuid);
create policy workspace_reader on public.model_quota_history for select to authenticated using ((select public.readable_workspace()) = '5b797113-584b-42dd-9347-f527b4a45589'::uuid);
create policy workspace_reader on storage.objects for select to authenticated
using (bucket_id in ('images', 'clipboard-files') and (storage.foldername(name))[1] = (select public.readable_workspace())::text);
create policy workspace_reader on realtime.messages for select to authenticated
using (extension = 'broadcast' and private and topic = (select realtime.topic()) and (select realtime.topic()) = 'clipboard:' || (select public.readable_workspace())::text);

-- 화면이 읽을 때 부르는 함수. 누구의 기록인지 정하는 곳만 바꾸고 나머지는 지금 정의 그대로 둔다.
do $do$
declare r record; def text;
begin
  for r in select * from (values
    ('public.clipboard_archive_states(uuid[],uuid[])', '(select auth.uid())', 'coalesce(public.readable_workspace(), (select auth.uid()))'),
    ('public.search_clipboard_items(text,text,integer,integer)', '(select auth.uid())', 'coalesce(public.readable_workspace(), (select auth.uid()))'),
    ('public.tracker_v2_day_counts(uuid,uuid,date,date)', '(select auth.uid())', 'coalesce(public.readable_workspace(), (select auth.uid()))'),
    ('public.clipboard_archive_trash_page(integer,integer,text)', '(select auth.uid())', 'coalesce(public.readable_workspace(), (select auth.uid()))'),
    ('public.clipboard_archive_trash_page(integer,integer,text)', '((select auth.jwt())->''app_metadata''->''blog_admin'') is distinct from ''true''::jsonb', '(public.readable_workspace() is null and ((select auth.jwt())->''app_metadata''->''blog_admin'') is distinct from ''true''::jsonb)'),
    ('public.schema_map()', 'if not coalesce(', 'if public.readable_workspace() is null and not coalesce(')
  ) v(fn, before, after) loop
    def := pg_get_functiondef(r.fn::regprocedure);
    if (length(def) - length(replace(def, r.before, ''))) / length(r.before) <> 1 then raise exception '바꿀 곳이 하나가 아니에요: %', r.fn; end if;
    execute replace(def, r.before, r.after);
  end loop;
end $do$;

-- 2. 글과 코멘트의 작성자를 로그인에 잇기
alter table public.blog_writers add column login_id uuid unique references auth.users(id) on delete set null;
comment on column public.blog_writers.login_id is '이 글쓴이가 화면에 들어올 때 쓰는 로그인. 글이 들어가는 곳은 author_id';
update public.blog_writers set login_id = author_id where key = 'hojin';

-- 화면에서 쓰면 로그인한 글쓴이가 되고, 로그인 없이 SQL로 쓰면 지금처럼 'hojin'이다(에이전트는 제 key를 직접 적는다).
create function public.blog_login_writer() returns text
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then 'hojin' else (select w.key from public.blog_writers w where w.login_id = auth.uid()) end
$$;
create function public.blog_login_author() returns uuid
language sql stable security definer set search_path = '' as $$
  select w.author_id from public.blog_writers w where w.login_id = auth.uid()
$$;
revoke execute on function public.blog_login_writer(), public.blog_login_author() from public, anon;
grant execute on function public.blog_login_writer(), public.blog_login_author() to authenticated;
alter table public.blog_drafts alter column writer set default public.blog_login_writer(), alter column author_id set default public.blog_login_author();
alter table public.blog_comments alter column writer set default public.blog_login_writer();

-- 제가 쓴 글만 더하고 고친다. 휴지통에 넣으면 공개된 글이 내려가므로 주인만 한다. 코멘트는 글을 볼 수 있으면 남기는 지금 정책을 그대로 쓴다.
create policy workspace_writer_insert on public.blog_drafts for insert to authenticated
with check (author_id = (select public.readable_workspace()) and author_id = (select public.blog_login_author()) and writer = (select public.blog_login_writer()) and trashed_at is null);
create policy workspace_writer_update on public.blog_drafts for update to authenticated
using (author_id = (select public.readable_workspace()) and writer = (select public.blog_login_writer()) and trashed_at is null)
with check (author_id = (select public.readable_workspace()) and writer = (select public.blog_login_writer()) and trashed_at is null);
