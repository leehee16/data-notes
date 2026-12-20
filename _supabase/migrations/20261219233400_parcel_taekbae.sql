-- Extends the existing owner-scoped queue without changing base table grants or RLS.
alter table public.parcel_lookups drop constraint parcel_lookups_state_check;
alter table public.parcel_lookups add constraint parcel_lookups_state_check
 check(state in ('searching','choose','confirmed','tracking','delivered','closed','unresolved'));
alter table public.parcel_lookups add column carrier_hint text check(carrier_hint ~ '^[a-z][a-z0-9_-]{0,39}$');

create function public.parcel_retry(p_id uuid,p_carrier text default null) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not coalesce((auth.jwt()->'app_metadata'->'blog_admin')='true'::jsonb,false)
    or auth.uid() is null then raise exception 'Not authorized'; end if;
 if p_carrier is not null and p_carrier !~ '^[a-z][a-z0-9_-]{0,39}$' then
   raise exception 'Invalid carrier code';
 end if;
 update public.parcel_lookups
 set carrier_hint=p_carrier,state='searching',candidates='[]'::jsonb,selected_key=null,
     lease=null,lease_until=null,next_at=now(),attempts=0,last_error='awaiting_worker'
 where id=p_id and user_id=auth.uid()
   and (p_carrier is not null and p_carrier is distinct from carrier_hint
     or state='unresolved'
     or (state='searching' and p_carrier is distinct from carrier_hint))
   and (lease_until is null or lease_until<=now());
 if not found then raise exception 'Parcel not available for recheck'; end if;
end $$;
revoke all on function public.parcel_retry(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.parcel_retry(uuid,text) to authenticated;

create or replace function public.parcel_choose(p_id uuid,p_key text default null) returns text
language plpgsql security definer set search_path='' as $$
declare j public.parcel_lookups; chosen jsonb;
begin
 if not coalesce((auth.jwt()->'app_metadata'->'blog_admin')='true'::jsonb,false) then raise exception 'Not authorized'; end if;
 select * into strict j from public.parcel_lookups where id=p_id and user_id=auth.uid() for update;
 if j.state='choose' and exists(select 1 from jsonb_array_elements(j.candidates) c where c->>'key'=p_key) then
   select c into chosen from jsonb_array_elements(j.candidates) c where c->>'key'=p_key;
   update public.parcel_lookups set selected_key=p_key,state=case
     when chosen->>'status'='delivered' or chosen->>'delivered'='true' then 'delivered'
     when chosen->>'status' in ('returned','cancelled') then 'closed'
     when j.auto_track then 'tracking' else 'confirmed' end,next_at=now(),attempts=0 where id=j.id;
 elsif j.state='confirmed' and p_key is null then
   update public.parcel_lookups set state='tracking',next_at=now(),attempts=0 where id=j.id;
 else raise exception 'Invalid parcel transition'; end if;
 return 'ok';
end $$;

create or replace function public.parcel_finish(p_id uuid,p_lease uuid,p_kind text,p_matches jsonb default '[]')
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
 elsif p_kind='unsupported' and j.state='searching' then
   update public.parcel_lookups set state='unresolved',lease=null,lease_until=null,last_error='unsupported_number' where id=j.id;
   return true;
 elsif p_kind='round' and j.state='searching' then
   if n=0 then
     if j.attempts>=9 or j.created_at<now()-interval '7 days' then s:='unresolved'; end if;
   elsif n=1 then
     k:=p_matches->0->>'key'; s:=case
       when p_matches->0->>'status'='delivered' or p_matches->0->>'delivered'='true' then 'delivered'
       when p_matches->0->>'status' in ('returned','cancelled') then 'closed'
       when j.auto_track then 'tracking' else 'confirmed' end;
   else s:='choose'; end if;
 elsif p_kind in ('tracking_update','delivered','closed') and j.state='tracking' and n=1 and p_matches->0->>'key'=k then
   if p_kind='delivered' and p_matches->0->>'delivered'='true' then s:='delivered';
   elsif p_kind='closed' and p_matches->0->>'status' in ('returned','cancelled') then s:='closed';
   elsif p_kind<>'tracking_update' then raise exception 'Invalid terminal status'; end if;
 else raise exception 'Invalid worker transition'; end if;
 update public.parcel_lookups set state=s,selected_key=k,candidates=p_matches,
   attempts=case when s='searching' then j.attempts+1 else 0 end,last_error=null,
   lease=null,lease_until=null,next_at=now()+make_interval(mins=>delay) where id=j.id;
 return true;
end $$;
