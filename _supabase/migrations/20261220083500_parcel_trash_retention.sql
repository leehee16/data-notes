-- 택배 휴지통 30일 보관: 휴지통에 넣은 지 30일 지난 송장만 실제로 지운다 (호진 2026-12-20 "휴지통 30일 뒤 삭제만").
-- 배송 완료 송장을 자동으로 휴지통에 보내지는 않는다.
create or replace function public.parcel_purge_trash(p_days integer default 30) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if p_days is null or p_days < 1 then raise exception 'Invalid retention'; end if;
 delete from public.parcel_lookups
 where deleted_at is not null and deleted_at < now() - make_interval(days => p_days)
   and (lease_until is null or lease_until <= now());
 get diagnostics n = row_count;
 return n;
end $$;
revoke all on function public.parcel_purge_trash(integer) from public,anon,authenticated,service_role;

select cron.schedule('parcel-trash-purge', '23 * * * *', $$ select public.parcel_purge_trash(30) $$);
