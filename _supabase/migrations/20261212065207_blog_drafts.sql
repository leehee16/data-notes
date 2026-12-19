begin;
create table public.blog_drafts (
  id uuid primary key,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  category text not null default '',
  body text not null default '',
  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default now()
);
alter table public.blog_drafts enable row level security;
revoke all on public.blog_drafts from public, anon, authenticated;
grant select on public.blog_drafts to authenticated;
grant insert (id, title, category, body), update (title, category, body, revision)
  on public.blog_drafts to authenticated;
create policy owner_admin_read on public.blog_drafts for select to authenticated
using (author_id = (select auth.uid()) and (select auth.jwt())->'app_metadata'->'blog_admin' = 'true'::jsonb);
create policy owner_admin_insert on public.blog_drafts for insert to authenticated
with check (author_id = (select auth.uid()) and (select auth.jwt())->'app_metadata'->'blog_admin' = 'true'::jsonb);
create policy owner_admin_update on public.blog_drafts for update to authenticated
using (author_id = (select auth.uid()) and (select auth.jwt())->'app_metadata'->'blog_admin' = 'true'::jsonb)
with check (author_id = (select auth.uid()) and (select auth.jwt())->'app_metadata'->'blog_admin' = 'true'::jsonb);
commit;
