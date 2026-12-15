-- An optional, sender-reported surface label. Existing rows remain unknown.
set local lock_timeout = '3s';
alter table public.clipboard_items
  add column source text,
  add constraint clipboard_items_source_check
    check (source in ('desktop_web', 'mobile_web'));
grant insert (source) on public.clipboard_items to authenticated;
