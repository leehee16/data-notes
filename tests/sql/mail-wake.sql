\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema account_inbox;
create schema net;
create schema cron;
create table public.account(key text primary key);
create table account_inbox.notifications (
  id bigint generated always as identity primary key,
  recipient text not null references public.account(key),
  kind text not null,
  read_at timestamptz
);
create table net.sent(url text, body jsonb);
create function net.http_post(url text, body jsonb, timeout_milliseconds integer)
returns bigint language sql as $$ insert into net.sent values (url, body) returning 1 $$;
create function cron.schedule(text, text, text) returns bigint language sql as $$ select 1 $$;
insert into public.account values ('muse'), ('hojin');
\ir ../../supabase/migrations/20261230130000_mail_wake.sql

-- 코멘트 첫 개: 예정 줄 하나, 아직 안 보냄
insert into account_inbox.notifications(recipient,kind) values ('muse','comment.created');
do $$ begin
  assert (select count(*) from account_inbox.mail_wakes where sent_at is null and cancelled_at is null) = 1;
  assert (select count(*) from net.sent) = 0;
  assert account_inbox.dispatch_mail_wakes() = 0;
end $$;

-- 코멘트가 몰려도 예정 줄은 하나
insert into account_inbox.notifications(recipient,kind) values ('muse','comment.created'),('muse','comment.reopened');
do $$ begin
  assert (select count(*) from account_inbox.mail_wakes) = 1;
end $$;

-- 2분이 지나면 한 통만 보내고 안 읽은 수와 마지막 id가 남는다
update account_inbox.mail_wakes set scheduled_at = clock_timestamp() - interval '1 second';
do $$ begin
  assert account_inbox.dispatch_mail_wakes() = 1;
  assert (select count(*) from net.sent) = 1;
  assert (select body->>'unread' from net.sent) = '3';
  assert (select unread_count from account_inbox.mail_wakes) = 3;
  assert account_inbox.dispatch_mail_wakes() = 0;
end $$;

-- 이미 쌓인 상태에서 코멘트가 더 와도 예정하지 않는다
insert into account_inbox.notifications(recipient,kind) values ('muse','comment.created');
do $$ begin
  assert (select count(*) from account_inbox.mail_wakes where sent_at is null and cancelled_at is null) = 0;
end $$;

-- 직접 메시지는 쌓인 상태에서도 바로 보낸다
insert into account_inbox.notifications(recipient,kind) values ('muse','message.received');
do $$ begin
  assert (select count(*) from net.sent) = 2;
  assert (select body->>'unread' from net.sent order by body->>'wake_id' desc limit 1) = '5';
end $$;

-- 읽음 처리 뒤 새 코멘트는 다시 예정하고, 보내기 전에 읽으면 취소한다
update account_inbox.notifications set read_at = clock_timestamp() where recipient = 'muse';
insert into account_inbox.notifications(recipient,kind) values ('muse','comment.created');
update account_inbox.notifications set read_at = clock_timestamp() where recipient = 'muse' and read_at is null;
update account_inbox.mail_wakes set scheduled_at = clock_timestamp() - interval '1 second'
  where sent_at is null and cancelled_at is null;
do $$ begin
  assert account_inbox.dispatch_mail_wakes() = 0;
  assert (select count(*) from account_inbox.mail_wakes where cancelled_at is not null) = 1;
  assert (select count(*) from net.sent) = 2;
end $$;

-- 메일 대상이 아닌 계정은 예정하지 않는다
insert into account_inbox.notifications(recipient,kind) values ('hojin','message.received');
do $$ begin
  assert (select count(*) from account_inbox.mail_wakes where recipient = 'hojin') = 0;
end $$;
rollback;
