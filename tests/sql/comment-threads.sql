\set ON_ERROR_STOP on
-- 빈 격리 DB 전용. #321과 같은 인증 모형, 실제 큐와 트리거.
begin;
create role anon;
create role authenticated;
create schema auth;
create schema blog;
create schema realtime;
create table public.account(key text primary key,login_id uuid unique);
create table public.mcp_tool(name text primary key,title text,area text,needs text);
create table blog.drafts(id uuid primary key,writer text,author_id uuid,trashed_at timestamptz,title text);
create table blog.draft_paragraphs(id uuid primary key,draft_id uuid,content text);
create table realtime.messages(extension text,private boolean,topic text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create function blog.login_writer() returns text language sql stable as $$ select key from public.account where login_id=auth.uid() $$;
create function public.workspace_owner(text,text) returns uuid language sql stable as $$
 select case when $1='dashboard' or current_setting('test.editor',true)='on' then '00000000-0000-0000-0000-000000000009'::uuid end
$$;
create function realtime.topic() returns text language sql stable as $$ select ''::text $$;
create function realtime.send(jsonb,text,text,boolean) returns void language plpgsql as $$ begin return; end $$;
create table blog.comments(id uuid primary key default gen_random_uuid(),paragraph_id uuid,reply_to uuid,
 writer text default blog.login_writer(),content text,created_at timestamptz default now());
grant usage on schema auth,blog to authenticated;
grant select on public.account,blog.drafts,blog.draft_paragraphs,blog.comments to authenticated;
grant insert(paragraph_id,reply_to,content) on blog.comments to authenticated;
\ir ../../supabase/migrations/20261230090000_account_notifications.sql
insert into public.account values ('hojin','00000000-0000-0000-0000-000000000001'),('pickle','00000000-0000-0000-0000-000000000002');
insert into blog.drafts values ('10000000-0000-0000-0000-000000000001','hojin','00000000-0000-0000-0000-000000000009',null,'글');
insert into blog.draft_paragraphs select gen_random_uuid(),id,'일반' from blog.drafts;
insert into blog.draft_paragraphs select gen_random_uuid(),id,'```ask 질문' from blog.drafts;
insert into blog.comments(paragraph_id,writer,content) select id,'pickle','기존' from blog.draft_paragraphs where content='일반';
\ir ../../supabase/migrations/20261230090100_comment_threads.sql
do $$ begin
 assert not has_function_privilege('anon','blog.set_comment_resolved(uuid,boolean,integer)','execute');
 assert not exists(select from account_inbox.notifications);
end $$;
delete from blog.comments;
set local role authenticated;
set local test.editor='on';
set local test.uid='00000000-0000-0000-0000-000000000002';
insert into blog.comments(paragraph_id,content) select id,content from blog.draft_paragraphs;
insert into blog.comments(paragraph_id,reply_to,content) select paragraph_id,id,'답글' from blog.comments where content='일반';
do $$ begin
 assert public.notification_unread_count()=0;
 assert not exists(select from blog.list_pending_comments());
 begin
   perform blog.set_comment_resolved((select id from blog.comments where content='일반'),true,0);
   raise exception 'unauthorized';
 exception when insufficient_privilege then null; end;
end $$;
set local test.uid='00000000-0000-0000-0000-000000000001';
insert into blog.comments(paragraph_id,content) select id,'자기' from blog.draft_paragraphs;
do $$ declare root uuid := (select id from blog.list_pending_comments()); begin
 assert public.notification_unread_count()=1;
 assert public.mark_notifications_read(null,true)=1;
 assert public.notification_unread_count()=0;
 assert (select count(*) from blog.list_pending_comments())=1;
 perform blog.set_comment_resolved(root,true,0);
 perform blog.set_comment_resolved(root,true,0);
 assert not exists(select from blog.list_pending_comments());
 assert (select count(*) from public.list_notifications())=1;
 perform blog.set_comment_resolved(root,false,1);
 assert public.notification_unread_count()=0;
 begin
   perform blog.set_comment_resolved(root,true,0);
   raise exception 'stale replay';
 exception when serialization_failure then null; end;
 perform blog.set_comment_resolved(root,true,2);
end $$;
set local test.uid='00000000-0000-0000-0000-000000000002';
select blog.set_comment_resolved(id,false,3) from blog.comments where content='일반';
select blog.set_comment_resolved(id,false,3) from blog.comments where content='일반';
set local test.uid='00000000-0000-0000-0000-000000000001';
do $$ begin
 assert public.notification_unread_count()=1;
 assert (select count(*) from public.list_notifications())=2;
 assert (select thread_revision from blog.list_pending_comments())=4;
end $$;
set local test.editor='off';
do $$ begin
 assert public.notification_unread_count()=0;
 assert not exists(select from public.list_notifications());
 assert not exists(select from blog.list_pending_comments());
 begin
   perform blog.set_comment_resolved((select id from blog.comments where content='일반'),true,4);
   raise exception 'revoked';
 exception when insufficient_privilege then null; end;
end $$;
set local test.editor='on';
reset role;
update blog.drafts set trashed_at=now();
set local role authenticated;
do $$ begin
 assert public.notification_unread_count()=0;
 assert not exists(select from blog.list_pending_comments());
end $$;
reset role;
update blog.drafts set trashed_at=null;
delete from blog.comments where content='일반';
set local role authenticated;
do $$ begin
 assert not exists(select from public.list_notifications());
 assert not exists(select from blog.list_pending_comments());
end $$;
-- 답글이 달린 코멘트는 해결이다(#348). 이미 답글이 있던 것도, 새로 답글이 달린 것도.
reset role;
insert into blog.comments(paragraph_id,writer,content) select id,'pickle','옛 요청' from blog.draft_paragraphs where content='일반';
insert into blog.comments(paragraph_id,reply_to,writer,content) select paragraph_id,id,'hojin','옛 답글' from blog.comments where content='옛 요청';
insert into blog.comments(paragraph_id,writer,content) select id,'pickle','새 요청' from blog.draft_paragraphs where content='일반';
\ir ../../supabase/migrations/20261230113000_reply_resolves_comment.sql
do $$ begin
 assert (select resolved_at is not null and resolved_by='hojin' and thread_revision=1 from blog.comments where content='옛 요청');
 assert (select resolved_at is null from blog.comments where content='새 요청');
end $$;
set local role authenticated;
insert into blog.comments(paragraph_id,reply_to,content) select paragraph_id,id,'새 답글' from blog.comments where content='새 요청';
do $$ begin
 assert (select resolved_at is not null and thread_revision=1 from blog.comments where content='새 요청');
 assert not exists(select from blog.list_pending_comments());
end $$;
rollback;
