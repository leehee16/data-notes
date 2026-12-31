-- 새 글을 계정 알림 표에 올린다(kind 'post.created'). 저장되는 순간 DB 신호가 가서 알림센터에 바로 뜬다.
-- 읽은 때는 notifications.read_at이고, 글을 연 기록(blog.inbox_views)과 서로 맞춘다.
-- 읽은 글 알림은 목록에서 빠지고 '보관됨'에서 본다(수신함의 글과 같다).
set local lock_timeout = '5s';

create policy visible_post on account_inbox.notifications for select to authenticated
using (kind = 'post.created' and exists (
  select 1 from blog.drafts d where d.id = source_id and d.trashed_at is null
    and d.author_id = (select public.workspace_owner('editor','read'))));

-- 작업공간 주인이 쓰지 않은 새 글은 주인에게 알린다.
create function blog.notify_new_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner_key text;
begin
  select a.key into owner_key from public.account a where a.login_id = new.author_id;
  if owner_key <> new.writer and new.trashed_at is null then
    perform account_inbox.publish(owner_key, (select a.key from public.account a where a.key = new.writer),
      'post.created', new.id, new.id::text);
  end if;
  return null;
end $$;
revoke all on function blog.notify_new_post() from public,anon,authenticated;
create trigger notify_new_post after insert on blog.drafts for each row execute function blog.notify_new_post();

-- 지금까지의 글: 안 연 글은 안 읽음, 연 글은 연 때를 읽은 때로 옮긴다.
insert into account_inbox.notifications(recipient,actor,kind,source_id,event_key,created_at,read_at)
select o.key, w.key, 'post.created', d.id, d.id::text, d.created_at, v.viewed_at
  from blog.drafts d
  join public.account o on o.login_id = d.author_id
  left join public.account w on w.key = d.writer
  left join blog.inbox_views v on v.kind = 'post' and v.item_id = d.id::text
 where d.writer <> o.key and d.trashed_at is null
 order by d.created_at, d.id
on conflict (recipient,kind,event_key) do nothing;

-- 글을 열면(inbox_views에 줄이 생기면) 알림도 읽음, '수신함으로'(줄을 지움)면 다시 안 읽음.
create function blog.post_opened() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update account_inbox.notifications set read_at = new.viewed_at
   where kind = 'post.created' and source_id::text = new.item_id and read_at is null;
  return null;
end $$;
create function blog.post_returned() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update account_inbox.notifications set read_at = null
   where kind = 'post.created' and source_id::text = old.item_id and read_at is not null;
  return null;
end $$;
revoke all on function blog.post_opened(), blog.post_returned() from public,anon,authenticated;
create trigger post_opened after insert on blog.inbox_views
  for each row when (new.kind = 'post') execute function blog.post_opened();
create trigger post_returned after delete on blog.inbox_views
  for each row when (old.kind = 'post') execute function blog.post_returned();

-- 알림에서 읽음을 누른 것도 글을 연 기록에 남긴다.
create function account_inbox.record_post_view() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into blog.inbox_views(kind,item_id,viewed_at) values ('post', new.source_id::text, new.read_at)
  on conflict do nothing;
  return null;
end $$;
revoke all on function account_inbox.record_post_view() from public,anon,authenticated;
create trigger post_viewed after update of read_at on account_inbox.notifications
  for each row when (new.kind = 'post.created' and old.read_at is null and new.read_at is not null)
  execute function account_inbox.record_post_view();

create or replace function public.list_notifications(p_before bigint default null, p_limit integer default 50)
returns table(id text,kind text,actor text,source_id uuid,created_at timestamptz,read_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select n.id::text,n.kind,n.actor,n.source_id,n.created_at,n.read_at from account_inbox.notifications n
  where (p_before is null or n.id<p_before) and (n.kind<>'post.created' or n.read_at is null)
  order by n.id desc limit least(100,greatest(1,coalesce(p_limit,50)));
$$;
