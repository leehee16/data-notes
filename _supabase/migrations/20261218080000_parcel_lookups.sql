create table public.parcel_lookups (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 number text not null check(number ~ '^[A-Z0-9]{6,36}$' and number !~ '^P[0-9]+$'),
 state text not null default 'searching' check(state in ('searching','choose','confirmed','tracking','delivered','unresolved')),
 auto_track boolean not null default false,
 candidates jsonb not null default '[]', selected_key text,
 attempts integer not null default 0, next_at timestamptz not null default now(),
 lease uuid, lease_until timestamptz, last_error text default 'awaiting_worker',
 created_at timestamptz not null default now(),
 unique(user_id,number)
);
create index parcel_jobs_due on public.parcel_lookups(next_at) where state in ('searching','tracking');
alter table public.parcel_lookups enable row level security;
create policy parcel_self on public.parcel_lookups for all to authenticated
 using (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true')
 with check (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true');
revoke all on public.parcel_lookups from public,anon,authenticated;
grant select(id,number,state,candidates,selected_key,last_error,created_at),insert(number,auto_track) on public.parcel_lookups to authenticated;
create function public.parcel_choose(p_id uuid,p_key text default null) returns text
language plpgsql security definer set search_path='' as $$
declare j public.parcel_lookups;
begin
 if not coalesce((auth.jwt()->'app_metadata'->'blog_admin')='true'::jsonb,false) then raise exception 'Not authorized'; end if;
 select * into strict j from public.parcel_lookups where id=p_id and user_id=auth.uid() for update;
 if j.state='choose' and exists(select 1 from jsonb_array_elements(j.candidates) c where c->>'key'=p_key) then
   update public.parcel_lookups set selected_key=p_key,state=case when j.auto_track then 'tracking' else 'confirmed' end,next_at=now(),attempts=0 where id=j.id;
 elsif j.state='confirmed' and p_key is null then
   update public.parcel_lookups set state='tracking',next_at=now(),attempts=0 where id=j.id;
 else raise exception 'Invalid parcel transition'; end if;
 return 'ok';
end $$;
create function public.parcel_claim() returns setof public.parcel_lookups
language sql security definer set search_path='' as $$
 with due as (select id from public.parcel_lookups where state in ('searching','tracking') and next_at<=now() and (lease_until is null or lease_until<=now()) order by next_at,id limit 1 for update skip locked)
 update public.parcel_lookups p set lease=gen_random_uuid(),lease_until=now()+interval '5 minutes' from due where p.id=due.id returning p.*;
$$;
create function public.parcel_finish(p_id uuid,p_lease uuid,p_kind text,p_matches jsonb default '[]')
returns boolean language plpgsql security definer set search_path='' as $$
declare j public.parcel_lookups; n integer; k text; s text; delay integer;
begin
 select * into j from public.parcel_lookups where id=p_id and lease=p_lease and lease_until>now() for update;
 if not found then return false; end if;
 if jsonb_typeof(p_matches) is distinct from 'array' or octet_length(p_matches::text)>48000 then raise exception 'Invalid candidates'; end if;
 n:=jsonb_array_length(p_matches);
 if exists(select 1 from jsonb_array_elements(p_matches) c where coalesce(length(c->>'key'),0) not between 1 and 160 or coalesce(length(c->>'label'),0) not between 1 and 120)
    or n<>(select count(distinct c->>'key') from jsonb_array_elements(p_matches) c) then raise exception 'Invalid candidate identity'; end if;
 s:=j.state; k:=j.selected_key;
 delay:=case when j.state='tracking' then 60 else least(360,15*(2^least(j.attempts,5))::integer) end;
 if p_kind='incomplete' then
   update public.parcel_lookups set lease=null,lease_until=null,last_error='provider_incomplete',next_at=now()+make_interval(mins=>delay),state=case when state='searching' and created_at<now()-interval '7 days' then 'unresolved' else state end where id=j.id;
   return true;
 elsif p_kind='round' and j.state='searching' then
   if n=0 then
     if j.attempts>=9 or j.created_at<now()-interval '7 days' then s:='unresolved'; end if;
   elsif n=1 then
     k:=p_matches->0->>'key'; s:=case when j.auto_track then 'tracking' else 'confirmed' end;
   else s:='choose'; end if;
 elsif p_kind in ('tracking_update','delivered') and j.state='tracking' and n=1 and p_matches->0->>'key'=k then
   if p_kind='delivered' then s:='delivered'; end if;
 else raise exception 'Invalid worker transition'; end if;
 update public.parcel_lookups set state=s,selected_key=k,candidates=p_matches,
   attempts=case when s='searching' then j.attempts+1 else 0 end,last_error=null,
   lease=null,lease_until=null,next_at=now()+make_interval(mins=>delay) where id=j.id;
 return true;
end $$;
revoke all on function public.parcel_choose(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.parcel_choose(uuid,text) to authenticated;
revoke all on function public.parcel_claim(),public.parcel_finish(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.parcel_claim(),public.parcel_finish(uuid,uuid,text,jsonb) to service_role;
