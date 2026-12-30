alter table public.tracker_categories
  add column unit text check (unit is null or char_length(btrim(unit)) between 1 and 10),
  add column unit_price integer check (unit_price is null or unit_price between 1 and 100000000);
alter table public.tracker_entries
  add column amount integer check (amount is null or amount between 0 and 100000000);
grant insert (unit, unit_price), update (unit, unit_price) on public.tracker_categories to authenticated;
grant insert (amount) on public.tracker_entries to authenticated;
create or replace view public.tracker_entries_v2 with (security_invoker = true) as
 select e.id, e.user_id, coalesce(t.parent_tracker_id, t.id) as tracker_id,
    coalesce(e.category_id, case when t.parent_tracker_id is not null then t.id else null::uuid end) as category_id,
    e.record_date, e.created_at, e.source_id, e.source_event_id, e.occurred_at, e.amount
   from public.tracker_entries e
     join public.trackers t on t.user_id = e.user_id and t.id = e.tracker_id;
