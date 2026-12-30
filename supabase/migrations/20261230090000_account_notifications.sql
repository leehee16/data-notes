set local lock_timeout = '5s';

create schema account_inbox;
revoke all on schema account_inbox from public, anon, authenticated;
grant usage on schema account_inbox to authenticated;

create table account_inbox.notifications (
  id bigint generated always as identity primary key,
  recipient text not null references public.account(key) on update cascade on delete cascade,
  actor text references public.account(key) on update cascade on delete set null,
  kind text not null check (btrim(kind) <> ''),
  source_id uuid not null,
  event_key text not null check (btrim(event_key) <> ''),
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  unique (recipient, kind, event_key)
);
create index notifications_page on account_inbox.notifications(recipient,id desc);
create index notifications_unread on account_inbox.notifications(recipient,id) where read_at is null;

alter table account_inbox.notifications enable row level security;
revoke all on account_inbox.notifications from public, anon, authenticated;
grant select, update(read_at) on account_inbox.notifications to authenticated;
-- Every source policy below is intersected with this mandatory account boundary.
create policy own_inbox on account_inbox.notifications as restrictive for all to authenticated
using (recipient = (select blog.login_writer()) and (select auth.uid()) is not null
  and (select public.workspace_owner('dashboard','read')) is not null)
with check (recipient = (select blog.login_writer()));
create policy visible_comment on account_inbox.notifications for select to authenticated
using (kind in ('comment.created','comment.reopened') and exists (
  select 1 from blog.comments c join blog.draft_paragraphs p on p.id=c.paragraph_id
  join blog.drafts d on d.id=p.draft_id
  where c.id=source_id and d.writer=recipient and d.trashed_at is null
  and d.author_id=(select public.workspace_owner('editor','read'))
));
-- Additional source types must install their own SELECT policy at integration.
create policy mark_own on account_inbox.notifications for update to authenticated
using (read_at is null) with check (read_at is not null);

create function account_inbox.publish(p_recipient text, p_actor text, p_kind text, p_source_id uuid, p_event_key text)
returns void language sql security definer set search_path='' as $$
  insert into account_inbox.notifications(recipient,actor,kind,source_id,event_key)
  values(p_recipient,p_actor,p_kind,p_source_id,p_event_key)
  on conflict(recipient,kind,event_key) do nothing;
$$;
revoke all on function account_inbox.publish(text,text,text,uuid,text) from public, anon, authenticated;

create function public.list_notifications(p_before bigint default null, p_limit integer default 50)
returns table(id text,kind text,actor text,source_id uuid,created_at timestamptz,read_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select n.id::text,n.kind,n.actor,n.source_id,n.created_at,n.read_at from account_inbox.notifications n
  where p_before is null or n.id<p_before order by n.id desc limit least(100,greatest(1,coalesce(p_limit,50)));
$$;
create function public.notification_unread_count() returns bigint
language sql stable security invoker set search_path='' as $$
  select count(*) from account_inbox.notifications where read_at is null;
$$;
create function public.mark_notifications_read(p_id bigint, p_all boolean default false) returns integer
language plpgsql security invoker set search_path='' as $$
declare changed integer;
begin
  if (p_id is null) <> p_all or p_all is null then raise exception '읽을 알림 또는 전체를 지정하세요'; end if;
  update account_inbox.notifications set read_at=statement_timestamp()
  where read_at is null and (p_all or id=p_id);
  get diagnostics changed = row_count;
  return changed;
end $$;
revoke all on function public.list_notifications(bigint,integer), public.notification_unread_count(), public.mark_notifications_read(bigint,boolean) from public,anon;
grant execute on function public.list_notifications(bigint,integer), public.notification_unread_count(), public.mark_notifications_read(bigint,boolean) to authenticated;

create policy personal_inbox_signal on realtime.messages for select to authenticated using (
  extension='broadcast' and private and topic=(select realtime.topic())
  and topic='inbox:'||(select auth.uid())::text and (select public.workspace_owner('dashboard','read')) is not null
);
create function account_inbox.signal_change() returns trigger language plpgsql security definer set search_path='' as $$
declare destination uuid;
begin
  for destination in select distinct a.login_id from changed c join public.account a on a.key=c.recipient where a.login_id is not null loop
    perform realtime.send('{}'::jsonb,'changed','inbox:'||destination::text,true);
  end loop;
  return null;
end $$;
revoke all on function account_inbox.signal_change() from public,anon,authenticated;
create trigger inbox_insert after insert on account_inbox.notifications referencing new table as changed for each statement execute function account_inbox.signal_change();
create trigger inbox_update after update on account_inbox.notifications referencing new table as changed for each statement execute function account_inbox.signal_change();
insert into public.mcp_tool(name,title,area,needs) values
('list_notifications','내 알림 조회','dashboard','read'),
('mark_notification_read','내 알림 읽음 표시','dashboard','read');
