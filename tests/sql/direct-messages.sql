-- Empty isolated DB only. Uses the queue migration with minimal authentication and Realtime fixtures.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema auth;
create schema blog;
create schema realtime;
create table public.account(key text primary key,login_id uuid unique,name text,kind text default 'agent');
create table public.account_access(account text,owner text,area text,access text,primary key(account,area));
create table public.account_tool(account text,tool text,primary key(account,tool));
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
\ir ../../supabase/migrations/20261230122300_direct_messages.sql
insert into public.account values ('c','00000000-0000-0000-0000-000000000003'),('d','00000000-0000-0000-0000-000000000004');
update public.account set name=upper(key);
insert into public.account_access select key,case when key='d' then 'd' else 'a' end,'editor','write' from public.account;
set local role authenticated;
set local test.uid='00000000-0000-0000-0000-000000000001';
do $$
declare m uuid; req uuid := gen_random_uuid();
begin
  assert (select count(*) from public.message_recipients())=2;
  m := public.send_message('b','hello',req);
  assert m=public.send_message('b','hello',req);
  assert (select count(*) from public.list_messages('sent'))=1;
  begin perform public.send_message('b','other',req); raise exception 'conflict'; exception when invalid_parameter_value then null; end;
  begin perform public.send_message('c','hello',req); raise exception 'redirect'; exception when invalid_parameter_value then null; end;
  begin perform public.send_message('d','no',req); raise exception 'outside'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.direct_message; raise exception 'raw'; exception when insufficient_privilege then null; end;
  begin perform account_inbox.publish('c','a','message.received',m,'fake'); raise exception 'forge'; exception when insufficient_privilege then null; end;
  perform set_config('test.uid','00000000-0000-0000-0000-000000000003',true);
  assert not exists(select from public.list_messages(p_id=>m));
  assert not exists(select from public.list_messages('sent',p_id=>m));
  assert public.notification_unread_count()=0;
  perform set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
  assert (select body from public.list_messages(p_id=>m))='hello';
  assert public.notification_unread_count()=1;
  assert (select source_id from public.list_notifications())=m;
  perform public.send_message('a','reply',req);
  assert public.notification_unread_count()=1;
end $$;
reset role;
do $$ begin assert (select count(*) from account_inbox.notifications)=2; end $$;
delete from public.account_access where account='b';
set local role authenticated;
do $$ begin
  assert not exists(select from public.list_messages());
  assert public.notification_unread_count()=0;
  begin perform public.send_message('a','no',gen_random_uuid()); raise exception 'revoked'; exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$ begin
  begin perform public.list_messages(); raise exception 'anonymous'; exception when insufficient_privilege then null; end;
end $$;
rollback;
