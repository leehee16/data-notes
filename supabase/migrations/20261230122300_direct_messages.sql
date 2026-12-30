-- 개인 원본. owner는 발송 당시의 협업 관계를 고정한다. 계정이 다른 작업공간으로
-- 옮겨졌을 때 두 참여자가 그곳에서 다시 만나도 이전 원문을 열 수 없다.
create table public.direct_message (
  id uuid primary key default gen_random_uuid(),
  sender text not null references public.account(key) on update cascade,
  recipient text not null references public.account(key) on update cascade,
  owner text not null references public.account(key) on update cascade,
  request_id uuid not null,
  body text not null check (char_length(body) between 1 and 4000 and body ~ '[^[:space:]]'),
  created_at timestamptz not null default clock_timestamp(),
  check (sender <> recipient),
  unique (sender, request_id)
);
create index on public.direct_message (recipient, created_at desc, id desc);
create index on public.direct_message (sender, created_at desc, id desc);
alter table public.direct_message enable row level security;
revoke all on public.direct_message from public, anon, authenticated;

-- 서버 전용. 읽을 때도 두 계정의 현재 참여 관계를 확인한다.
create function public.message_member(p_account text, p_owner text, p_write boolean default false)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.account a join public.account_access x on x.account = a.key
    where a.key = p_account and a.login_id is not null and x.area = 'editor'
      and x.owner = p_owner and (not p_write or x.access in ('write','manage'))
  )
$$;
revoke all on function public.message_member(text,text,boolean) from public, anon, authenticated;

create function public.message_recipients() returns table(key text, name text)
language sql stable security definer set search_path = '' as $$
  select a.key, a.name from public.account me
    join public.account_access x on x.account = me.key and x.area = 'editor'
    join public.account a on a.key <> me.key and public.message_member(a.key, x.owner)
  where me.login_id = auth.uid() and x.access in ('write','manage')
  order by a.name, a.key
$$;

create function public.send_message(p_recipient text, p_body text, p_request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor text;
  space_key text;
  msg public.direct_message;
begin
  select a.key, x.owner into actor, space_key
    from public.account a join public.account_access x on x.account = a.key
    where a.login_id = auth.uid() and x.area = 'editor' and x.access in ('write','manage');
  if actor is null or actor = p_recipient or not public.message_member(p_recipient, space_key) then
    raise insufficient_privilege;
  end if;
  if p_request_id is null or p_body is null or char_length(p_body) > 4000 or p_body !~ '[^[:space:]]' then
    raise invalid_parameter_value;
  end if;
  insert into public.direct_message(sender, recipient, owner, body, request_id)
    values(actor, p_recipient, space_key, p_body, p_request_id)
    on conflict (sender, request_id) do nothing returning * into msg;
  if not found then
    select * into strict msg from public.direct_message where sender = actor and request_id = p_request_id;
    if (msg.recipient, msg.owner, msg.body) is distinct from (p_recipient, space_key, p_body) then
      raise invalid_parameter_value;
    end if;
    return msg.id;
  end if;
  perform account_inbox.publish(p_recipient, actor, 'message.received', msg.id, msg.id::text);
  return msg.id;
end $$;

create function public.list_messages(p_box text default 'received', p_limit int default 20,
  p_before uuid default null, p_id uuid default null)
returns table(id uuid, sender text, recipient text, body text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  actor text;
  boundary public.direct_message;
begin
  if p_box is null or p_box not in ('received','sent') or p_limit is null or p_limit not between 1 and 100 then
    raise invalid_parameter_value;
  end if;
  select a.key into actor from public.account a where a.login_id = auth.uid();
  if p_before is not null then
    select * into boundary from public.direct_message m where m.id = p_before
      and (case p_box when 'sent' then m.sender else m.recipient end) = actor
      and public.message_member(m.sender,m.owner) and public.message_member(m.recipient,m.owner);
    if not found then return; end if;
  end if;
  return query select m.id,m.sender,m.recipient,m.body,m.created_at from public.direct_message m
    where ((p_box = 'sent' and m.sender = actor) or (p_box = 'received' and m.recipient = actor))
      and (p_id is null or m.id = p_id)
      and (p_before is null or (m.created_at,m.id) < (boundary.created_at,boundary.id))
      and public.message_member(m.sender,m.owner) and public.message_member(m.recipient,m.owner)
    order by m.created_at desc,m.id desc limit p_limit;
end $$;

revoke all on function public.message_recipients(), public.send_message(text,text,uuid),
  public.list_messages(text,int,uuid,uuid) from public, anon;
grant execute on function public.message_recipients(), public.send_message(text,text,uuid),
  public.list_messages(text,int,uuid,uuid) to authenticated;

create policy visible_message on account_inbox.notifications for select to authenticated
using (kind = 'message.received' and exists (
  select 1 from public.list_messages('received',1,null,source_id) m
    where m.recipient = notifications.recipient and m.sender = notifications.actor
));
