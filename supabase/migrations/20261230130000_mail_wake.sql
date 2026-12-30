-- 안 읽은 알림이 0에서 1 이상으로 바뀌면 메일 한 통으로 에이전트를 깨운다.
-- 메일에는 본문이 없고 안 읽은 수만 적는다. 내용은 에이전트가 MCP로 읽고,
-- 처리한 알림은 읽음 표시를 해야 다음 알림이 다시 0에서 1로 바뀐다.
set local lock_timeout = '5s';

-- 누구에게서 누구에게 보낼지. 줄이 있는 계정만 메일로 깨운다.
create table account_inbox.mail_targets (
  recipient text primary key references public.account(key) on update cascade on delete cascade,
  from_address text not null check (btrim(from_address) <> ''),
  to_address text not null check (btrim(to_address) <> '')
);
comment on table account_inbox.mail_targets is '알림 메일을 보낼 계정과 주소. 줄이 없으면 메일을 보내지 않는다';
insert into account_inbox.mail_targets(recipient,from_address,to_address)
values ('muse','muse@hojinlee.com','hojinlee@muse.ai')
on conflict (recipient) do nothing;

-- 발송 기록. 보낼 예정 줄이 계정마다 하나만 있고, 보내거나 취소하면 시각이 남는다.
create table account_inbox.mail_wakes (
  id bigint generated always as identity primary key,
  recipient text not null references public.account(key) on update cascade on delete cascade,
  first_notification_id bigint not null,
  last_notification_id bigint,
  unread_count integer,
  scheduled_at timestamptz not null,
  sent_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
comment on table account_inbox.mail_wakes is '알림 메일 발송 기록. 같은 알림으로 두 번 보내지 않게 남긴다';
create unique index mail_wakes_pending on account_inbox.mail_wakes(recipient)
  where sent_at is null and cancelled_at is null;

alter table account_inbox.mail_targets enable row level security;
alter table account_inbox.mail_wakes enable row level security;
revoke all on account_inbox.mail_targets, account_inbox.mail_wakes from public, anon, authenticated;

-- 예정 줄 중 때가 된 것을 보낸다. 그 사이 읽음 처리가 됐으면 취소한다.
create function account_inbox.dispatch_mail_wakes() returns integer
language plpgsql security definer set search_path='' as $$
declare
  wake record;
  unread integer;
  last_id bigint;
  sent integer := 0;
begin
  for wake in
    select w.id, w.recipient, t.from_address, t.to_address
    from account_inbox.mail_wakes w
    join account_inbox.mail_targets t on t.recipient = w.recipient
    where w.sent_at is null and w.cancelled_at is null and w.scheduled_at <= clock_timestamp()
    order by w.id
    for update of w skip locked
  loop
    select count(*)::integer, max(n.id) into unread, last_id
    from account_inbox.notifications n
    where n.recipient = wake.recipient and n.read_at is null;
    if unread = 0 then
      update account_inbox.mail_wakes set cancelled_at = clock_timestamp() where id = wake.id;
      continue;
    end if;
    update account_inbox.mail_wakes
    set sent_at = clock_timestamp(), unread_count = unread, last_notification_id = last_id
    where id = wake.id;
    perform net.http_post(
      url => 'https://wdbkbzholdoenplilwni.supabase.co/functions/v1/notify-mail',
      body => jsonb_build_object('wake_id', wake.id, 'recipient', wake.recipient,
        'unread', unread, 'from', wake.from_address, 'to', wake.to_address),
      timeout_milliseconds => 30000);
    sent := sent + 1;
  end loop;
  return sent;
end $$;
revoke all on function account_inbox.dispatch_mail_wakes() from public, anon, authenticated;

-- 알림이 들어올 때 판단한다. 직접 메시지는 바로, 나머지는 0에서 1로 바뀐 경우에만
-- 2분 뒤로 예정해 코멘트가 몰려도 메일은 한 통만 간다.
create function account_inbox.mail_wake() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  others integer;
begin
  if not exists (select 1 from account_inbox.mail_targets t where t.recipient = new.recipient) then
    return null;
  end if;
  if new.kind <> 'message.received' then
    select count(*)::integer into others
    from account_inbox.notifications n
    where n.recipient = new.recipient and n.read_at is null and n.id <> new.id;
    if others > 0 then
      return null;
    end if;
  end if;
  insert into account_inbox.mail_wakes(recipient, first_notification_id, scheduled_at)
  values (new.recipient, new.id,
    case when new.kind = 'message.received' then clock_timestamp()
         else clock_timestamp() + interval '2 minutes' end)
  on conflict (recipient) where sent_at is null and cancelled_at is null
  do update set scheduled_at = least(account_inbox.mail_wakes.scheduled_at, excluded.scheduled_at);
  if new.kind = 'message.received' then
    perform account_inbox.dispatch_mail_wakes();
  end if;
  return null;
end $$;
revoke all on function account_inbox.mail_wake() from public, anon, authenticated;
create trigger inbox_mail_wake after insert on account_inbox.notifications
  for each row execute function account_inbox.mail_wake();

select cron.schedule('mail-wake-dispatch', '* * * * *',
  'select account_inbox.dispatch_mail_wakes()');
