create table public.trackers (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 name text not null check (char_length(btrim(name)) between 1 and 80 and octet_length(name) <= 320),
 parent_tracker_id uuid,
 depth smallint generated always as (case when parent_tracker_id is null then 0 else 1 end) stored,
 parent_depth smallint generated always as (0) stored,
 unique(user_id,id), unique(user_id,id,depth),
 foreign key (user_id,parent_tracker_id,parent_depth) references public.trackers(user_id,id,depth) on delete cascade
);
create index trackers_parent_idx on public.trackers(user_id,parent_tracker_id);
create table public.tracker_entries (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 tracker_id uuid not null,
 record_date date not null check(record_date between date '1900-01-01' and date '2200-01-01'),
 created_at timestamptz not null default now(),
 foreign key (user_id,tracker_id) references public.trackers(user_id,id) on delete cascade
);
create index tracker_entries_lookup_idx on public.tracker_entries(user_id,tracker_id,record_date,created_at,id);
alter table public.trackers enable row level security;
alter table public.tracker_entries enable row level security;
revoke all on public.trackers, public.tracker_entries from public, anon, authenticated;
grant select on public.trackers, public.tracker_entries to authenticated;
grant insert(name,parent_tracker_id) on public.trackers to authenticated;
grant insert(tracker_id,record_date), delete on public.tracker_entries to authenticated;
create policy tracker_account on public.trackers for all to authenticated
 using (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb)
 with check (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);
create policy tracker_entry_account on public.tracker_entries for all to authenticated
 using (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb)
 with check (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);
create function public.tracker_day_counts(p_tracker_id uuid,p_from date,p_to date)
returns table(record_date date,entry_count bigint) language sql stable security invoker set search_path='' as $$
 select e.record_date,count(*) from public.tracker_entries e
 where e.user_id=(select auth.uid()) and e.tracker_id=p_tracker_id
 and p_to-p_from between 0 and 83 and e.record_date between p_from and p_to
 group by e.record_date order by e.record_date;
$$;
revoke all on function public.tracker_day_counts(uuid,date,date) from public,anon,authenticated,service_role;
grant execute on function public.tracker_day_counts(uuid,date,date) to authenticated;
