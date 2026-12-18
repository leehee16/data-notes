create table public.workspace_dashboard_layouts (
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 layout jsonb not null check (
   jsonb_typeof(layout) = 'object'
   and layout @> '{"version":1,"items":[]}'::jsonb
   and octet_length(layout::text) <= 2048
   and (case when jsonb_typeof(layout->'items') = 'array' then jsonb_array_length(layout->'items') <= 24 else false end)
 )
);
alter table public.workspace_dashboard_layouts enable row level security;
revoke all on public.workspace_dashboard_layouts from public, anon, authenticated;
grant select, insert, update on public.workspace_dashboard_layouts to authenticated;
create policy workspace_dashboard_layout_owner on public.workspace_dashboard_layouts
 for all to authenticated
 using (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb)
 with check (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);
