set local lock_timeout = '4s';
-- Temporary clipboard only: archive snapshots and AI execution history stay untouched.
alter table public.clipboard_items
  add column updated_at timestamptz not null default now(),
  add column deleted_at timestamptz;

grant update (content, deleted_at) on public.clipboard_items to authenticated;
create policy clipboard_owner_admin_update ON public.clipboard_items
for update to authenticated
using (user_id = (select auth.uid())
  and (((select auth.jwt()) -> 'app_metadata') -> 'blog_admin') = 'true'::jsonb)
with check (user_id = (select auth.uid())
  and (((select auth.jwt()) -> 'app_metadata') -> 'blog_admin') = 'true'::jsonb);

create function public.stamp_clipboard_item_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.content is distinct from old.content then
    if old.deleted_at is not null or new.deleted_at is not null then
      raise exception 'Restore a clipboard item before editing it' using errcode = '23514';
    end if;
    if new.content !~ '[^[:space:]]' or octet_length(new.content) > 32768 then
      raise exception 'Clipboard content must be non-blank and at most 32 KiB' using errcode = '23514';
    end if;
  end if;
  -- Use database time, not the phone or desktop clock.
  new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  if new.deleted_at is not null then
    new.deleted_at := coalesce(old.deleted_at, new.updated_at);
  end if;
  return new;
end;
$$;
revoke all on function public.stamp_clipboard_item_update() from public,anon,authenticated;

create trigger clipboard_item_stamp_update
before update of content, deleted_at on public.clipboard_items
for each row execute function public.stamp_clipboard_item_update();

-- Reuse the existing private event. It contains no text or other row data.
create or replace trigger clipboard_item_change
after insert or update or delete on public.clipboard_items
for each row execute function public.signal_clipboard_item_change();

create index clipboard_items_owner_trash_idx on public.clipboard_items (user_id, deleted_at desc, id desc)
where deleted_at is not null;

create or replace function public.archive_clipboard_item(item_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  original public.clipboard_items%rowtype;
begin
  select c.* into original
  from public.clipboard_items c
  where c.id = item_id and c.user_id = (select auth.uid()) and c.deleted_at is null
  for share;
  if not found then return false; end if;

  insert into public.clipboard_archive (clipboard_item_id,content,created_at,source,browser,os)
  values (original.id,original.content,original.created_at,original.source,original.browser,original.os)
  on conflict (user_id,clipboard_item_id) do nothing;
  return true;
end;
$$;
