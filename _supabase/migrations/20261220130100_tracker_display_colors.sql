alter table public.trackers
 add column color text check (color in ('green','blue','violet','pink','orange','teal','red','slate'));
alter table public.tracker_categories
 add column color text check (color in ('green','blue','violet','pink','orange','teal','red','slate'));
-- Keep the existing owner-only RLS policies and widen UPDATE only to this column.
grant update(color) on public.trackers, public.tracker_categories to authenticated;
