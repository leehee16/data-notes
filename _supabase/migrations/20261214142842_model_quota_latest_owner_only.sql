create table public.model_quota_latest (
 provider text not null check (provider in ('openai','anthropic')),
 window_minutes integer not null check (window_minutes in (300,10080)),
 remaining_pct numeric(5,2) not null check (remaining_pct between 0 and 100),
 resets_at timestamptz,
 checked_at timestamptz not null,
 primary key(provider,window_minutes)
);
alter table public.model_quota_latest enable row level security;
revoke all on public.model_quota_latest from public, anon, authenticated;
grant select on public.model_quota_latest to authenticated;
do $$
declare owner_id uuid;
begin
 select id into strict owner_id from auth.users where lower(email)='hojlgg4@gmail.com';
 execute format('create policy owner_read_quota on public.model_quota_latest for select to authenticated using ((select auth.uid()) = %L::uuid)', owner_id);
end $$;
create role quota_ingest nologin noinherit;
grant usage on schema public to quota_ingest;
grant select, insert, update on public.model_quota_latest to quota_ingest;
create policy quota_ingest_read on public.model_quota_latest for select to quota_ingest using (true);
create policy quota_ingest_insert on public.model_quota_latest for insert to quota_ingest with check (true);
create policy quota_ingest_update on public.model_quota_latest for update to quota_ingest using (true) with check (true);