\set ON_ERROR_STOP on
-- 빈 격리 DB 전용. 글 전체 코멘트(draft_id, 비워 둘 수 있는 paragraph_id)를 실제 마이그레이션으로 확인한다.
-- psql -X -v ON_ERROR_STOP=1 -f tests/sql/post-comments.sql
begin;
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create schema blog;
create schema realtime;
create table public.account(key text primary key,login_id uuid unique);
create table public.mcp_tool(name text primary key,title text,area text,needs text);
create table blog.drafts(id uuid primary key,writer text,author_id uuid,trashed_at timestamptz,title text);
create table blog.draft_paragraphs(id uuid primary key default gen_random_uuid(),draft_id uuid references blog.drafts(id) on delete cascade,content text);
create table blog.comment_sets(id uuid primary key default gen_random_uuid(),draft_id uuid,writer text,created_at timestamptz default now());
create table blog.draft_versions(id uuid primary key default gen_random_uuid(),draft_id uuid,revision integer);
create table realtime.messages(extension text,private boolean,topic text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{"app_metadata":{"blog_admin":true}}'::jsonb $$;
create function blog.login_writer() returns text language sql stable security definer as $$ select key from public.account where login_id=auth.uid() $$;
create function public.workspace_owner(text,text) returns uuid language sql stable as $$ select '00000000-0000-0000-0000-000000000009'::uuid $$;
create function public.readable_workspace(text,text) returns uuid language sql stable as $$ select '00000000-0000-0000-0000-000000000009'::uuid $$;
create function realtime.topic() returns text language sql stable as $$ select ''::text $$;
-- 보낸 신호를 적어 두고 담긴 것을 확인한다
create table realtime.sent(n serial,payload jsonb,topic text);
create function realtime.send(jsonb,text,text,boolean) returns void language plpgsql security definer as $$ begin insert into realtime.sent(payload,topic) values($1,$3); end $$;
create table blog.comments(id uuid primary key default gen_random_uuid(),
 paragraph_id uuid not null references blog.draft_paragraphs(id) on delete cascade,
 reply_to uuid references blog.comments(id) on delete cascade,
 writer text not null default blog.login_writer(),content text,created_at timestamptz default now(),
 quote text,before_text text not null default '',after_text text not null default '',comment_set_id uuid,draft_version_id uuid);
alter table blog.comments enable row level security;
create policy draft_owner_read on blog.comments for select to authenticated using (exists (select 1 from blog.draft_paragraphs p where p.id=paragraph_id));
create policy draft_owner_insert on blog.comments for insert to authenticated with check (exists (select 1 from blog.draft_paragraphs p where p.id=paragraph_id));
grant usage on schema auth,blog to authenticated;
grant select on public.account,blog.drafts,blog.draft_paragraphs,blog.comments to authenticated;
grant insert(paragraph_id,reply_to,content) on blog.comments to authenticated;
\ir ../../supabase/migrations/20261230090000_account_notifications.sql
insert into public.account values ('hojin','00000000-0000-0000-0000-000000000001'),('pickle','00000000-0000-0000-0000-000000000002');
insert into blog.drafts values ('10000000-0000-0000-0000-000000000001','hojin','00000000-0000-0000-0000-000000000009',null,'글');
insert into blog.draft_paragraphs(draft_id,content) select id,'일반' from blog.drafts;
create function blog.place_comment() returns trigger language plpgsql as $$ begin return new; end $$;
create trigger place_comment before insert on blog.comments for each row execute function blog.place_comment();
insert into blog.comments(paragraph_id,writer,content) select id,'pickle','기존' from blog.draft_paragraphs;
\ir ../../supabase/migrations/20261230090100_comment_threads.sql
\ir ../../supabase/migrations/20261230113000_reply_resolves_comment.sql
\ir ../../supabase/migrations/20261230120000_post_comments.sql
\ir ../../supabase/migrations/20261231010000_inbox_signal_kind.sql
do $$ begin
 assert (select draft_id='10000000-0000-0000-0000-000000000001' from blog.comments where content='기존');
end $$;

set local role authenticated;
set local test.uid='00000000-0000-0000-0000-000000000002';
insert into blog.comments(draft_id,content) values ('10000000-0000-0000-0000-000000000001','글 전체');
insert into blog.comments(paragraph_id,content) select id,'문단' from blog.draft_paragraphs;
do $$ begin
 assert (select paragraph_id is null and draft_id is not null and comment_set_id is not null and quote is null from blog.comments where content='글 전체');
 assert (select draft_id='10000000-0000-0000-0000-000000000001' from blog.comments where content='문단');
 begin
   insert into blog.comments(draft_id,content) values ('10000000-0000-0000-0000-000000000099','없는 글');
   raise exception 'missing draft accepted';
 exception when foreign_key_violation then null; end;
 begin
   insert into blog.comments(content) values ('어디에도 없음');
   raise exception 'comment without a post accepted';
 exception when foreign_key_violation then null; end;
end $$;
set local test.uid='00000000-0000-0000-0000-000000000001';
do $$ begin
 assert (select count(*) from blog.list_pending_comments())=3;
 assert public.notification_unread_count()=2;
end $$;
insert into blog.comments(reply_to,content) select id,'답글' from blog.comments where content='글 전체';
do $$ begin
 assert (select paragraph_id is null and draft_id='10000000-0000-0000-0000-000000000001' from blog.comments where content='답글');
 assert (select resolved_at is not null from blog.comments where content='글 전체');
 assert (select count(*) from blog.list_pending_comments())=2;
 perform blog.set_comment_resolved((select id from blog.comments where content='글 전체'),false,1);
 assert (select count(*) from blog.list_pending_comments())=3;
end $$;

-- 신호: 무엇이 바뀌었는지(종류와 번호)만 담고 내용은 싣지 않는다
reset role;
truncate realtime.sent;
select account_inbox.publish('hojin','pickle','comment.created',gen_random_uuid(),'신호 한 건');
do $$ begin
 assert (select count(*) from realtime.sent)=1;
 assert (select payload=jsonb_build_object('kind','notification','ids',jsonb_build_array((select max(id)::text from account_inbox.notifications))) from realtime.sent);
 assert (select topic='inbox:00000000-0000-0000-0000-000000000001' from realtime.sent);
end $$;
truncate realtime.sent;
update account_inbox.notifications set read_at=now() where read_at is null and id<0;
do $$ begin assert (select count(*) from realtime.sent)=0; end $$;
insert into account_inbox.notifications(recipient,kind,source_id,event_key)
 select 'hojin','comment.created',gen_random_uuid(),'여러 건 '||n from generate_series(1,21) n;
do $$ begin assert (select payload='{"kind":"notification"}'::jsonb from realtime.sent); end $$;
truncate realtime.sent;
set local role authenticated;
set local test.uid='00000000-0000-0000-0000-000000000001';
select blog.set_comment_resolved((select id from blog.comments where content='문단'),true,0);
reset role;
do $$ begin
 assert (select payload=jsonb_build_object('kind','comment','ids',jsonb_build_array((select id from blog.comments where content='문단'))) from realtime.sent);
end $$;
rollback;
