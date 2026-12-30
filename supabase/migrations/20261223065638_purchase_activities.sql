create table if not exists public.purchase_activities (
  order_key text not null check (length(order_key) between 3 and 200),
  entry_id uuid not null references public.tracker_entries(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (order_key, entry_id)
);
alter table public.purchase_activities enable row level security;
create policy purchase_activity_account on public.purchase_activities for all to authenticated
  using (user_id = (select auth.uid()) and ((select auth.jwt()) -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb)
  with check (user_id = (select auth.uid()) and ((select auth.jwt()) -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);
revoke all on public.purchase_activities from anon, authenticated;
grant select, insert, delete on public.purchase_activities to authenticated;
