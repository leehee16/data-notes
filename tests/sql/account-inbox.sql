\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema auth;
create schema blog;
create schema realtime;
create table public.account(key text primary key,login_id uuid unique);
create table public.mcp_tool(name text primary key,title text,area text,needs text);
create table blog.drafts(id uuid primary key,writer text,author_id uuid,trashed_at timestamptz);
create table blog.draft_paragraphs(id uuid primary key,draft_id uuid);
create table blog.comments(id uuid primary key,paragraph_id uuid);
create table realtime.messages(extension text,private boolean,topic text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create function blog.login_writer() returns text language sql stable as $$ select key from public.account where login_id=auth.uid() $$;
create function public.workspace_owner(text,text) returns uuid language sql stable as $$
 select case when $1='dashboard' or current_setting('test.editor',true)='on' then '00000000-0000-0000-0000-000000000001'::uuid end
$$;
create function realtime.topic() returns text language sql stable as $$ select ''::text $$;
create function realtime.send(jsonb,text,text,boolean) returns void language plpgsql as $$ begin return; end $$;
grant usage on schema auth,blog to authenticated;
grant select on public.account,blog.drafts,blog.draft_paragraphs,blog.comments to authenticated;
\ir ../../supabase/migrations/20261230090000_account_notifications.sql
insert into public.account values ('a','00000000-0000-0000-0000-000000000001'),('b','00000000-0000-0000-0000-000000000002');
insert into blog.drafts values ('10000000-0000-0000-0000-000000000001','a','00000000-0000-0000-0000-000000000001',null);
insert into blog.draft_paragraphs values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
insert into blog.comments values ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001');
select account_inbox.publish('a','b','comment.created','30000000-0000-0000-0000-000000000001','create') from generate_series(1,2);
savepoint before_reopen;
select account_inbox.publish('a','b','comment.reopened','30000000-0000-0000-0000-000000000001','transition-1');
rollback to before_reopen;
set local role authenticated;
set local test.editor='on';
set local test.uid='00000000-0000-0000-0000-000000000002';
do $$ begin
 assert public.notification_unread_count()=0;
 assert public.mark_notifications_read(null,true)=0;
 assert not has_function_privilege(current_user,'account_inbox.publish(text,text,text,uuid,text)','execute');
end $$;
set local test.uid='00000000-0000-0000-0000-000000000001';
set local test.editor='off';
do $$ begin
 assert public.notification_unread_count()=0;
 assert public.mark_notifications_read(null,true)=0;
end $$;
set local test.editor='on';
do $$ begin
 assert public.notification_unread_count()=1;
 assert public.mark_notifications_read(null,true)=1;
 assert public.mark_notifications_read(null,true)=0;
 assert public.notification_unread_count()=0;
 assert (select count(*) from public.list_notifications())=1;
end $$;
rollback;
