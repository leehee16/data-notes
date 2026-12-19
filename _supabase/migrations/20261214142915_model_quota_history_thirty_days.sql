create table public.model_quota_history (
 provider text not null check (provider in ('openai','anthropic')),
 window_minutes integer not null check (window_minutes in (300,10080)),
 remaining_pct numeric(5,2) not null check (remaining_pct between 0 and 100),
 resets_at timestamptz,
 checked_at timestamptz not null,
 primary key(provider,window_minutes,checked_at)
);
create index model_quota_history_checked_at_idx on public.model_quota_history (checked_at);
alter table public.model_quota_history enable row level security;
revoke all on public.model_quota_history from public, anon, authenticated;
grant select on public.model_quota_history to authenticated;
do $$
declare owner_id uuid;
begin
 select id into strict owner_id from auth.users where lower(email)='hojlgg4@gmail.com';
 execute format('create policy owner_read_quota_history on public.model_quota_history for select to authenticated using ((select auth.uid()) = %L::uuid)', owner_id);
end $$;
grant select, insert, delete on public.model_quota_history to quota_ingest;
create policy quota_ingest_check_history on public.model_quota_history for select to quota_ingest using (true);
create policy quota_ingest_append_history on public.model_quota_history for insert to quota_ingest with check (checked_at >= now() - interval '30 days');
create policy quota_ingest_prune_history on public.model_quota_history for delete to quota_ingest using (checked_at < now() - interval '30 days');