create table public.iphone_notification_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  event_key uuid not null,
  app_name text not null check (length(btrim(app_name)) between 1 and 120),
  title text check (length(title) <= 500),
  body text check (octet_length(body) <= 8192),
  received_at timestamptz not null,
  ingested_at timestamptz not null default now(),
  constraint iphone_notification_events_unique_event unique (user_id, event_key)
);

comment on table public.iphone_notification_events is 'Private inbox for selected events sent by iPhone Shortcuts. Event keys are generated once by the sender and reused for retries. Filter sensitive notifications before sending.';

create index iphone_notification_events_user_received_idx
  on public.iphone_notification_events (user_id, received_at desc, id desc);

alter table public.iphone_notification_events enable row level security;
revoke all on public.iphone_notification_events from public, anon, authenticated, service_role;
grant select, delete on public.iphone_notification_events to authenticated;
grant insert (event_key, app_name, title, body, received_at) on public.iphone_notification_events to authenticated;

create policy iphone_notification_events_read_own
on public.iphone_notification_events for select to authenticated
using (
  user_id = (select auth.uid())
  and (select auth.jwt()->'app_metadata'->>'blog_admin') = 'true'
  and (select auth.jwt()->>'is_anonymous') is distinct from 'true'
);

create policy iphone_notification_events_insert_own
on public.iphone_notification_events for insert to authenticated
with check (
  user_id = (select auth.uid())
  and (select auth.jwt()->'app_metadata'->>'blog_admin') = 'true'
  and (select auth.jwt()->>'is_anonymous') is distinct from 'true'
);

create policy iphone_notification_events_delete_own
on public.iphone_notification_events for delete to authenticated
using (
  user_id = (select auth.uid())
  and (select auth.jwt()->'app_metadata'->>'blog_admin') = 'true'
  and (select auth.jwt()->>'is_anonymous') is distinct from 'true'
);
