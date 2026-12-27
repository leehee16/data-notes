-- 기록 잔디 표 세 개를 tracker 스키마로 옮긴다. 칸은 그대로다.
-- 옛 이름은 public에 뷰와 함수로 남긴다. 새 이름을 읽는 사이트가 운영에 나간 뒤 지운다.
set local lock_timeout = '3s';

alter table public.trackers set schema tracker;
alter table public.tracker_categories set schema tracker;
alter table tracker.tracker_categories rename to categories;
alter table public.tracker_entries set schema tracker;
alter table tracker.tracker_entries rename to entries;
comment on table tracker.trackers is '기록 잔디의 묶음(트래커)';
comment on table tracker.categories is '트래커 안에서 기록하는 항목. 단위와 한 번 누를 때 더하는 규모(unit_price)를 가진다';
comment on table tracker.entries is '언제 무엇을 했는지 한 번에 한 줄';

-- 옛 이름. 부른 사람의 권한으로 읽고 쓴다
create view public.trackers with (security_invoker = true) as select * from tracker.trackers;
revoke all on public.trackers from anon, authenticated, service_role;
grant all on public.trackers to service_role;
grant select on public.trackers to authenticated;
grant insert (name, parent_tracker_id, description) on public.trackers to authenticated;
grant update (name, description, color) on public.trackers to authenticated;
comment on view public.trackers is 'tracker.trackers의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

create view public.tracker_categories with (security_invoker = true) as select * from tracker.categories;
revoke all on public.tracker_categories from anon, authenticated, service_role;
grant all on public.tracker_categories to service_role;
grant select on public.tracker_categories to authenticated;
grant insert (tracker_id, name, parent_category_id, unit, unit_price, size_unit) on public.tracker_categories to authenticated;
grant update (name, parent_category_id, archived_at, color, unit, unit_price, size_unit) on public.tracker_categories to authenticated;
comment on view public.tracker_categories is 'tracker.categories의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

create view public.tracker_entries with (security_invoker = true) as select * from tracker.entries;
revoke all on public.tracker_entries from anon, authenticated, service_role;
grant all on public.tracker_entries to service_role;
grant select, delete on public.tracker_entries to authenticated;
grant insert (tracker_id, record_date, category_id, amount) on public.tracker_entries to authenticated;
comment on view public.tracker_entries is 'tracker.entries의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

-- 함수: 본문에 적힌 표 이름을 바꾸고, 날짜별 개수는 tracker로 옮긴다
CREATE OR REPLACE FUNCTION tracker.day_counts(p_tracker_id uuid, p_category_id uuid, p_from date, p_to date)
 RETURNS TABLE(record_date date, entry_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select e.record_date,count(*) from tracker.entries e
 left join tracker.categories c on c.user_id=e.user_id and c.tracker_id=e.tracker_id and c.id=e.category_id
 where e.user_id=coalesce(public.readable_workspace('tracker'), (select auth.uid())) and e.tracker_id=p_tracker_id
 and (p_category_id is null or e.category_id=p_category_id or c.parent_category_id=p_category_id)
 and p_to-p_from between 0 and 83 and e.record_date between p_from and p_to
 group by e.record_date order by e.record_date;
$function$;
revoke all on function tracker.day_counts(uuid, uuid, date, date) from public, anon, authenticated, service_role;
grant execute on function tracker.day_counts(uuid, uuid, date, date) to authenticated;

CREATE OR REPLACE FUNCTION public.tracker_v2_day_counts(p_tracker_id uuid, p_category_id uuid, p_from date, p_to date)
 RETURNS TABLE(record_date date, entry_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select * from tracker.day_counts(p_tracker_id, p_category_id, p_from, p_to);
$function$;

CREATE OR REPLACE FUNCTION public.tracker_day_counts(p_tracker_id uuid, p_from date, p_to date)
 RETURNS TABLE(record_date date, entry_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select e.record_date,count(*) from tracker.entries e
 where e.user_id=(select auth.uid()) and e.tracker_id=p_tracker_id
 and p_to-p_from between 0 and 83 and e.record_date between p_from and p_to
 group by e.record_date order by e.record_date;
$function$;

CREATE OR REPLACE FUNCTION public.mirror_legacy_tracker_category()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into tracker.categories(id,user_id,tracker_id,name)
  values(new.id,new.user_id,new.parent_tracker_id,new.name);
  return new;
end;
$function$;

notify pgrst, 'reload schema';
