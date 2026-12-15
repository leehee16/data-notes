-- The table is the durable source. Send only a wake-up signal; never send clipboard text.
create policy clipboard_owner_read_broadcast
on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and private
  and (select realtime.topic()) = ('clipboard:' || (select auth.uid())::text)
  and (((select auth.jwt()) -> 'app_metadata') -> 'blog_admin') = 'true'::jsonb
);

create function public.signal_clipboard_item_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send('{}'::jsonb, 'changed',
    'clipboard:' || (case when TG_OP = 'DELETE' then old.user_id else new.user_id end)::text, true);
  return null;
end;
$$;

revoke execute on function public.signal_clipboard_item_change() from public, anon, authenticated;
create trigger clipboard_item_change
after insert or delete on public.clipboard_items
for each row execute function public.signal_clipboard_item_change();
