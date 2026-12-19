create table public.clipboard_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  content text not null constraint clipboard_items_content_size check (octet_length(content) between 1 and 32768),
  created_at timestamptz not null default now()
);
comment on table public.clipboard_items is 'Private Data Notes clipboard. Each row is a manually saved text snippet; links are plain text.';
create index clipboard_items_owner_recent_idx on public.clipboard_items (user_id, created_at desc, id desc);
alter table public.clipboard_items enable row level security;
revoke all on table public.clipboard_items from public, anon, authenticated, service_role, quota_ingest;
grant select, delete on table public.clipboard_items to authenticated;
grant insert (content) on table public.clipboard_items to authenticated;
create policy clipboard_owner_admin_select on public.clipboard_items for select to authenticated using (user_id = (select auth.uid()) and (((select auth.jwt())->'app_metadata')->'blog_admin') = 'true'::jsonb);
create policy clipboard_owner_admin_insert on public.clipboard_items for insert to authenticated with check (user_id = (select auth.uid()) and (((select auth.jwt())->'app_metadata')->'blog_admin') = 'true'::jsonb);
create policy clipboard_owner_admin_delete on public.clipboard_items for delete to authenticated using (user_id = (select auth.uid()) and (((select auth.jwt())->'app_metadata')->'blog_admin') = 'true'::jsonb);