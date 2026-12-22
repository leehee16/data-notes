create table public.home_pins (
 tile_key text primary key check (tile_key ~ '^[a-z][a-z-]{0,39}$'),
 pinned_at timestamptz not null default now()
);
alter table public.home_pins enable row level security;
revoke all on public.home_pins from public, anon, authenticated;
grant select on public.home_pins to anon, authenticated;
grant insert(tile_key), delete on public.home_pins to authenticated;
create policy home_pins_read on public.home_pins for select to anon, authenticated using (true);
create policy home_pins_admin_insert on public.home_pins for insert to authenticated
 with check (((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);
create policy home_pins_admin_delete on public.home_pins for delete to authenticated
 using (((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);
