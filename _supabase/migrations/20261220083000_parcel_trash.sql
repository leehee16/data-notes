-- 택배 추적 휴지통: 지운 송장은 deleted_at으로 표시하고 조회 작업에서 뺀다.
alter table public.parcel_lookups add column if not exists deleted_at timestamptz;
grant select(deleted_at) on public.parcel_lookups to authenticated;

create or replace function public.parcel_trash(p_id uuid, p_trash boolean default true) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce((auth.jwt()->'app_metadata'->'blog_admin')='true'::jsonb,false) then
   raise exception 'Not authorized';
 end if;
 update public.parcel_lookups
 set deleted_at=case when p_trash then now() else null end,
     next_at=case when not p_trash and state in ('searching','tracking') then least(next_at,now()) else next_at end
 where id=p_id and user_id=auth.uid()
   and (case when p_trash then deleted_at is null else deleted_at is not null end);
 if not found then raise exception 'Parcel not available'; end if;
end $$;
revoke all on function public.parcel_trash(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.parcel_trash(uuid,boolean) to authenticated;

-- 휴지통 송장은 조회 대상이 아님
create or replace function public.parcel_claim() returns setof public.parcel_lookups
language sql security definer set search_path='' as $$
 with due as (select id from public.parcel_lookups where state in ('searching','tracking') and deleted_at is null and next_at<=now() and (lease_until is null or lease_until<=now()) order by next_at,id limit 1 for update skip locked)
 update public.parcel_lookups p set lease=gen_random_uuid(),lease_until=now()+interval '5 minutes' from due where p.id=due.id returning p.*;
$$;
revoke all on function public.parcel_claim() from public,anon,authenticated,service_role;
grant execute on function public.parcel_claim() to service_role;

drop index if exists public.parcel_jobs_due;
create index parcel_jobs_due on public.parcel_lookups(next_at) where state in ('searching','tracking') and deleted_at is null;

-- 매분 작업도 휴지통 송장만 남았으면 함수를 부르지 않음 (명령의 나머지는 그대로)
select cron.alter_job(jobid, command := replace(command,
  'and next_at <= now())', 'and next_at <= now() and deleted_at is null)'))
from cron.job where jobname='parcel-worker' and position('deleted_at is null' in command)=0;

-- 휴지통 송장은 다시 조회·추적 시작 안 됨 (되살린 뒤에 가능)
create or replace function public.parcel_retry(p_id uuid,p_carrier text default null) returns void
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
 where id=p_id and user_id=auth.uid() and deleted_at is null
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
 select * into strict j from public.parcel_lookups where id=p_id and user_id=auth.uid() and deleted_at is null for update;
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
revoke all on function public.parcel_choose(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.parcel_choose(uuid,text) to authenticated;
