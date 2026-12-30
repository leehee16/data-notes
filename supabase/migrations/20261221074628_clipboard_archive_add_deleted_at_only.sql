set local lock_timeout = '4s';
alter table public.clipboard_archive add column deleted_at timestamptz;
