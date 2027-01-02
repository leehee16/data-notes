\set ON_ERROR_STOP on
-- 빈 격리 DB 전용. 새 글 알림(post.created): 만들기, 기존 글 옮기기, 읽은 때를 inbox_views와 맞추기.
-- psql -X -v ON_ERROR_STOP=1 -f tests/sql/post-notifications.sql
begin;
create role anon;
create role authenticated;
create schema auth;
create schema blog;
create schema realtime;
create table public.account(key text primary key,login_id uuid unique);
create table public.mcp_tool(name text primary key,title text,area text,needs text);
create table blog.drafts(id uuid primary key,writer text,author_id uuid,trashed_at timestamptz,title text,created_at timestamptz not null default now());
create table blog.draft_paragraphs(id uuid primary key,draft_id uuid);
create table blog.comments(id uuid primary key,paragraph_id uuid);
create table blog.inbox_views(kind text not null,item_id text not null,viewed_at timestamptz not null default now(),primary key(kind,item_id));
create table realtime.messages(extension text,private boolean,topic text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create function blog.login_writer() returns text language sql stable security definer as $$ select key from public.account where login_id=auth.uid() $$;
create function public.workspace_owner(text,text) returns uuid language sql stable as $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;
create function realtime.topic() returns text language sql stable as $$ select ''::text $$;
create table realtime.sent(n serial,payload jsonb,topic text);
create function realtime.send(jsonb,text,text,boolean) returns void language plpgsql security definer as $$ begin insert into realtime.sent(payload,topic) values($1,$3); end $$;
grant usage on schema auth,blog to authenticated;
grant select on public.account,blog.drafts,blog.draft_paragraphs,blog.comments to authenticated;
grant select,insert,delete on blog.inbox_views to authenticated;
\ir ../../supabase/migrations/20261230090000_account_notifications.sql

insert into public.account values ('hojin','00000000-0000-0000-0000-000000000001'),('claude','00000000-0000-0000-0000-000000000002');
-- 마이그레이션 전부터 있던 글: 안 연 글, 연 글, 주인 글, 휴지통 글
insert into blog.drafts(id,writer,author_id,trashed_at,title,created_at) values
 ('10000000-0000-0000-0000-000000000001','claude','00000000-0000-0000-0000-000000000001',null,'안 연 글','2026-12-01'),
 ('10000000-0000-0000-0000-000000000002','claude','00000000-0000-0000-0000-000000000001',null,'연 글','2026-12-02'),
 ('10000000-0000-0000-0000-000000000003','hojin','00000000-0000-0000-0000-000000000001',null,'주인 글','2026-12-03'),
 ('10000000-0000-0000-0000-000000000004','claude','00000000-0000-0000-0000-000000000001',now(),'휴지통 글','2026-12-04');
insert into blog.inbox_views values ('post','10000000-0000-0000-0000-000000000002','2026-12-05');
\ir ../../supabase/migrations/20261231010000_inbox_signal_kind.sql
\ir ../../supabase/migrations/20261231020000_post_notifications.sql
\ir ../../supabase/migrations/20270102000000_notifications_keep_read_posts.sql
do $$ begin
 assert (select count(*) from account_inbox.notifications)=2;
 assert (select read_at is null and actor='claude' and recipient='hojin' from account_inbox.notifications where source_id='10000000-0000-0000-0000-000000000001');
 assert (select read_at='2026-12-05' and created_at='2026-12-02' from account_inbox.notifications where source_id='10000000-0000-0000-0000-000000000002');
end $$;

-- 새 글: 알림과 신호가 생긴다. 주인 글은 생기지 않는다. 모르는 writer여도 글 저장은 된다.
truncate realtime.sent;
insert into blog.drafts(id,writer,author_id,title) values ('10000000-0000-0000-0000-000000000005','claude','00000000-0000-0000-0000-000000000001','새 글');
insert into blog.drafts(id,writer,author_id,title) values ('10000000-0000-0000-0000-000000000006','hojin','00000000-0000-0000-0000-000000000001','주인 새 글');
insert into blog.drafts(id,writer,author_id,title) values ('10000000-0000-0000-0000-000000000007','nobody','00000000-0000-0000-0000-000000000001','계정 없는 글');
do $$ begin
 assert (select count(*) from account_inbox.notifications where kind='post.created')=4;
 assert (select actor is null from account_inbox.notifications where source_id='10000000-0000-0000-0000-000000000007');
 assert (select count(*) from realtime.sent where payload->>'kind'='notification' and jsonb_array_length(payload->'ids')=1)=2;
end $$;

set local role authenticated;
set local test.uid='00000000-0000-0000-0000-000000000001';
do $$ begin
 assert public.notification_unread_count()=3;
 -- 읽은 글 알림도 목록에 남는다
 assert (select count(*) from public.list_notifications())=4;
end $$;
-- 글 화면에서 열면 알림도 읽음, 수신함으로 되돌리면 다시 안 읽음
insert into blog.inbox_views(kind,item_id) values ('post','10000000-0000-0000-0000-000000000001');
do $$ begin
 assert public.notification_unread_count()=2;
 assert (select count(*) from public.list_notifications())=4;
end $$;
delete from blog.inbox_views where kind='post' and item_id='10000000-0000-0000-0000-000000000001';
do $$ begin
 assert public.notification_unread_count()=3;
end $$;
-- 알림에서 읽음을 누르면 글을 연 기록도 남는다
do $$ begin
 assert public.mark_notifications_read((select max(id::bigint) from public.list_notifications()),false)=1;
 assert (select count(*) from blog.inbox_views where item_id='10000000-0000-0000-0000-000000000007')=1;
 assert public.mark_notifications_read(null,true)=2;
 assert (select count(*) from blog.inbox_views)=4;
 assert public.notification_unread_count()=0;
 assert (select count(*) from public.list_notifications())=4;
end $$;
-- 휴지통에 간 글의 알림은 보이지 않고, 다른 계정에도 보이지 않는다
reset role;
insert into blog.drafts(id,writer,author_id,title) values ('10000000-0000-0000-0000-000000000008','claude','00000000-0000-0000-0000-000000000001','버릴 글');
update blog.drafts set trashed_at=now() where id='10000000-0000-0000-0000-000000000008';
set local role authenticated;
do $$ begin assert public.notification_unread_count()=0; end $$;
set local test.uid='00000000-0000-0000-0000-000000000002';
do $$ begin assert (select count(*) from public.list_notifications())=0 and public.notification_unread_count()=0; end $$;
rollback;
