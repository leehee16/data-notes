alter table public.tracker_categories
  add column size_unit text check (size_unit is null or char_length(btrim(size_unit)) between 1 and 10);
grant insert (size_unit), update (size_unit) on public.tracker_categories to authenticated;
