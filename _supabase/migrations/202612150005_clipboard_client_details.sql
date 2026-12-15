-- Store only coarse sender labels, never a user-agent string or device identifier.
set local lock_timeout = '3s';
alter table public.clipboard_items
  add column browser text,
  add column os text,
  add constraint clipboard_items_browser_check
    check (browser in ('Chrome', 'Safari', 'Edge', 'Firefox', 'Samsung Internet', 'Opera', 'Chromium', 'Brave')),
  add constraint clipboard_items_os_check
    check (os in ('Windows', 'macOS', 'iOS', 'iPadOS', 'Android', 'Linux', 'ChromeOS'));
grant insert (browser, os) on public.clipboard_items to authenticated;
