alter table public.trackers add column description text not null default '' check (char_length(description)<=500);
grant update(name,description),insert(description) on public.trackers to authenticated;

create table public.tracker_categories (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid(),
 tracker_id uuid not null, name text not null check(char_length(btrim(name)) between 1 and 80),
 parent_category_id uuid, archived_at timestamptz,
 depth smallint generated always as(case when parent_category_id is null then 0 else 1 end) stored,
 parent_depth smallint generated always as(0) stored, root_depth smallint generated always as(0) stored,
 unique(user_id,tracker_id,id), unique(user_id,tracker_id,id,depth),
 foreign key(user_id,tracker_id,root_depth) references public.trackers(user_id,id,depth) on delete cascade,
 foreign key(user_id,tracker_id,parent_category_id,parent_depth) references public.tracker_categories(user_id,tracker_id,id,depth)
);
insert into public.tracker_categories (id,user_id,tracker_id,name)
 select id,user_id,parent_tracker_id,name from public.trackers where parent_tracker_id is not null;

-- The v1 preview still creates child trackers directly. Mirror only legacy child inserts.
create function public.mirror_legacy_tracker_category() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.tracker_categories(id,user_id,tracker_id,name)
  values(new.id,new.user_id,new.parent_tracker_id,new.name);
  return new;
end;
$$;
revoke all on function public.mirror_legacy_tracker_category() from public,anon,authenticated,service_role;
create trigger mirror_legacy_tracker_category after insert on public.trackers
 for each row when (new.parent_tracker_id is not null)
 execute function public.mirror_legacy_tracker_category();

create index tracker_categories_parent_idx on public.tracker_categories(user_id,tracker_id,parent_category_id);

create table public.tracker_sources (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 provider text not null check(provider in ('apple_health','home_assistant','custom')),
 name text not null check(char_length(btrim(name)) between 1 and 80),
 enabled boolean not null default true, unique(user_id,id)
);
create table public.tracker_source_rules (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid(),
 source_id uuid not null, event_type text not null check(char_length(btrim(event_type)) between 1 and 100),
 tracker_id uuid not null, category_id uuid, root_depth smallint generated always as(0) stored,
 unique(user_id,source_id,event_type,tracker_id),
 foreign key(user_id,source_id) references public.tracker_sources(user_id,id) on delete cascade,
 foreign key(user_id,tracker_id,root_depth) references public.trackers(user_id,id,depth) on delete cascade,
 foreign key(user_id,tracker_id,category_id) references public.tracker_categories(user_id,tracker_id,id)
);
create index tracker_source_rules_tracker_idx on public.tracker_source_rules(user_id,tracker_id);

alter table public.tracker_entries
 add column category_id uuid,
 add column source_id uuid,
 add column source_event_id text,
 add column occurred_at timestamptz,
 add constraint tracker_entries_category_fk foreign key(user_id,tracker_id,category_id) references public.tracker_categories(user_id,tracker_id,id),
 add constraint tracker_entries_source_fk foreign key(user_id,source_id) references public.tracker_sources(user_id,id),
 add constraint tracker_entries_provenance check ((source_id is null and source_event_id is null) or
   (source_id is not null and source_event_id is not null and char_length(btrim(source_event_id)) between 1 and 255 and occurred_at is not null));
create unique index tracker_entries_source_dedupe on public.tracker_entries(user_id,tracker_id,source_id,source_event_id) where source_id is not null;
grant insert(category_id) on public.tracker_entries to authenticated;

alter table public.tracker_categories enable row level security;
alter table public.tracker_sources enable row level security;
alter table public.tracker_source_rules enable row level security;
create policy tracker_category_account on public.tracker_categories for all to authenticated
 using (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb)
 with check (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);
create policy tracker_source_account on public.tracker_sources for all to authenticated
 using (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb)
 with check (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);
create policy tracker_source_rule_account on public.tracker_source_rules for all to authenticated
 using (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb)
 with check (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);
revoke all on public.tracker_categories,public.tracker_sources,public.tracker_source_rules from public,anon,authenticated;
grant select on public.tracker_categories,public.tracker_sources,public.tracker_source_rules to authenticated;
grant insert(tracker_id,name,parent_category_id),update(name,parent_category_id,archived_at) on public.tracker_categories to authenticated;
grant insert(provider,name),update(name,enabled) on public.tracker_sources to authenticated;
grant insert(source_id,event_type,tracker_id,category_id),update(category_id),delete on public.tracker_source_rules to authenticated;

create view public.tracker_entries_v2 with (security_invoker=true) as
 select e.id,e.user_id,coalesce(t.parent_tracker_id,t.id) as tracker_id,
   coalesce(e.category_id,case when t.parent_tracker_id is not null then t.id end) as category_id,
   e.record_date,e.created_at,e.source_id,e.source_event_id,e.occurred_at
 from public.tracker_entries e join public.trackers t on t.user_id=e.user_id and t.id=e.tracker_id;
revoke all on public.tracker_entries_v2 from public,anon,authenticated;
grant select on public.tracker_entries_v2 to authenticated;

create function public.tracker_v2_day_counts(p_tracker_id uuid,p_category_id uuid,p_from date,p_to date)
 returns table(record_date date,entry_count bigint) language sql stable security invoker set search_path='' as $$
 select e.record_date,count(*) from public.tracker_entries_v2 e
 left join public.tracker_categories c on c.user_id=e.user_id and c.tracker_id=e.tracker_id and c.id=e.category_id
 where e.user_id=(select auth.uid()) and e.tracker_id=p_tracker_id
 and (p_category_id is null or e.category_id=p_category_id or c.parent_category_id=p_category_id)
 and p_to-p_from between 0 and 83 and e.record_date between p_from and p_to
 group by e.record_date order by e.record_date;
$$;
revoke all on function public.tracker_v2_day_counts(uuid,uuid,date,date) from public,anon,authenticated,service_role;
grant execute on function public.tracker_v2_day_counts(uuid,uuid,date,date) to authenticated;
