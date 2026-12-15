-- An explicit, durable snapshot; no foreign key to the short-lived clipboard row.
create table public.clipboard_archive (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  clipboard_item_id uuid not null,
  content text not null check (octet_length(content) between 1 and 32768),
  created_at timestamptz not null,
  archived_at timestamptz not null default now(),
  source text,
  browser text,
  os text,
  kind text generated always as (
    case when btrim(content) ~* '^https?://[^/[:space:]<>"]+[^[:space:]<>"]*$' then 'link'
      when char_length(content) >= 280 or btrim(content) ~ E'\\n.*\\n' then 'long_text'
      else 'text'
    end
  ) stored,
  ai_state text not null default 'pending' check (ai_state in ('pending','processing','complete','failed')),
  ai_result jsonb check (ai_result is null or jsonb_typeof(ai_result) = 'object'),
  unique (user_id, clipboard_item_id)
);

create index clipboard_archive_owner_recent_idx
on public.clipboard_archive (user_id, archived_at desc, id desc);

alter table public.clipboard_archive enable row level security;
revoke all on table public.clipboard_archive from public, anon, authenticated;
grant select on table public.clipboard_archive to authenticated;
grant insert (clipboard_item_id,content,created_at,source,browser,os)
on public.clipboard_archive to authenticated;

create policy clipboard_archive_select_owner on public.clipboard_archive
for select to authenticated
using (user_id = (select auth.uid())
  and (((select auth.jwt()) -> 'app_metadata') -> 'blog_admin') = 'true'::jsonb);

create policy clipboard_archive_insert_owner on public.clipboard_archive
for insert to authenticated
with check (user_id = (select auth.uid())
  and (((select auth.jwt()) -> 'app_metadata') -> 'blog_admin') = 'true'::jsonb);

create function public.archive_clipboard_item(item_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.clipboard_archive (clipboard_item_id,content,created_at,source,browser,os)
  select c.id,c.content,c.created_at,c.source,c.browser,c.os
  from public.clipboard_items c where c.id = item_id and c.user_id = (select auth.uid())
  on conflict (user_id,clipboard_item_id) do nothing;
  return exists (select 1 from public.clipboard_archive a
    where a.clipboard_item_id = item_id and a.user_id = (select auth.uid()));
end;
$$;
revoke all on function public.archive_clipboard_item(uuid) from public,anon,authenticated;
grant execute on function public.archive_clipboard_item(uuid) to authenticated;

-- Reuse the empty private wake-up signal; never broadcast any original text.
create trigger clipboard_archive_change
after insert on public.clipboard_archive
for each row execute function public.signal_clipboard_item_change();
