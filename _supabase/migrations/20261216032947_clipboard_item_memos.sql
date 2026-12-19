set local lock_timeout = '4s';
-- One human-authored memo shared by the original clipboard row and its archived snapshot.
-- Intentionally separate from clipboard_ai_results, which is per execution.
create table public.clipboard_item_memos (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  clipboard_item_id uuid not null,
  memo text not null check (octet_length(memo) <= 8192),
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, clipboard_item_id)
);

alter table public.clipboard_item_memos enable row level security;
revoke all on public.clipboard_item_memos from public, anon, authenticated;
grant select on public.clipboard_item_memos to authenticated;
grant insert (clipboard_item_id, memo), update (memo) on public.clipboard_item_memos to authenticated;

-- No FK to one particular parent: a snapshot can outlive the temporary row.
-- A memo can only be seen or written while an owned source or snapshot exists.
create policy clipboard_item_memos_owned on public.clipboard_item_memos
for all to authenticated
using (
  user_id = (select auth.uid())
  and (((select auth.jwt())->'app_metadata')->'blog_admin') = 'true'::jsonb
  and (
    exists (select 1 from public.clipboard_items i where i.id = clipboard_item_memos.clipboard_item_id
      and i.user_id = clipboard_item_memos.user_id)
    or exists (select 1 from public.clipboard_archive a where a.clipboard_item_id = clipboard_item_memos.clipboard_item_id
      and a.user_id = clipboard_item_memos.user_id)
  )
) with check (
  user_id = (select auth.uid())
  and (((select auth.jwt())->'app_metadata')->'blog_admin') = 'true'::jsonb
  and (
    exists (select 1 from public.clipboard_items i where i.id = clipboard_item_memos.clipboard_item_id
      and i.user_id = clipboard_item_memos.user_id)
    or exists (select 1 from public.clipboard_archive a where a.clipboard_item_id = clipboard_item_memos.clipboard_item_id
      and a.user_id = clipboard_item_memos.user_id)
  )
);

create function public.track_clipboard_item_memo()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
revoke all on function public.track_clipboard_item_memo() from public, anon, authenticated;
create trigger clipboard_item_memo_revision before update on public.clipboard_item_memos
for each row execute function public.track_clipboard_item_memo();
