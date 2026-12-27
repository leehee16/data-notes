-- 클립보드 표 네 개를 clipboard 스키마로 옮긴다. 칸은 그대로다. 보관함(archive)은 다음 단계에서 items에 합친다.
-- 옛 이름은 public에 뷰와 함수로 남긴다. 새 이름을 읽는 사이트가 운영에 나간 뒤 지운다.
set local lock_timeout = '3s';

alter table public.clipboard_items set schema clipboard;
alter table clipboard.clipboard_items rename to items;
alter table public.clipboard_item_insights set schema clipboard;
alter table clipboard.clipboard_item_insights rename to item_insights;
alter table public.clipboard_categories set schema clipboard;
alter table clipboard.clipboard_categories rename to categories;
alter table public.clipboard_archive set schema clipboard;
alter table clipboard.clipboard_archive rename to archive;
comment on table clipboard.items is '클립보드에 담은 글이나 파일 하나가 한 줄. deleted_at이 있으면 휴지통';
comment on table clipboard.item_insights is '글 하나를 분류한 것. 제목, 분류, 요약. source는 누가 골랐는지(manual은 직접)';
comment on table clipboard.categories is '클립보드 분류. item_insights.category가 key를 적는다';
comment on table clipboard.archive is '보관함. 글을 통째로 복사해 둔다. items에 합칠 표';

-- 옛 이름. 부른 사람의 권한으로 읽고 쓴다
create view public.clipboard_items with (security_invoker = true) as select * from clipboard.items;
revoke all on public.clipboard_items from anon, authenticated, service_role;
grant select, delete on public.clipboard_items to authenticated;
grant insert, select on public.clipboard_items to service_role;
grant insert (content, source, browser, os, file_path, file_type, file_size) on public.clipboard_items to authenticated;
grant update (content, deleted_at) on public.clipboard_items to authenticated;
grant select (file_path, file_type, file_size) on public.clipboard_items to authenticated;
comment on view public.clipboard_items is 'clipboard.items의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

create view public.clipboard_item_insights with (security_invoker = true) as select * from clipboard.item_insights;
revoke all on public.clipboard_item_insights from anon, authenticated, service_role;
grant all on public.clipboard_item_insights to service_role;
grant select on public.clipboard_item_insights to authenticated;
comment on view public.clipboard_item_insights is 'clipboard.item_insights의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

create view public.clipboard_categories with (security_invoker = true) as select * from clipboard.categories;
revoke all on public.clipboard_categories from anon, authenticated, service_role;
grant all on public.clipboard_categories to service_role;
grant select, delete on public.clipboard_categories to authenticated;
grant insert (name) on public.clipboard_categories to authenticated;
grant update (name, position) on public.clipboard_categories to authenticated;
comment on view public.clipboard_categories is 'clipboard.categories의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

create view public.clipboard_archive with (security_invoker = true) as select * from clipboard.archive;
revoke all on public.clipboard_archive from anon, authenticated, service_role;
grant all on public.clipboard_archive to service_role;
grant select on public.clipboard_archive to authenticated;
grant insert (clipboard_item_id, content, created_at, source, browser, os) on public.clipboard_archive to authenticated;
grant select (file_path, file_type, file_size) on public.clipboard_archive to authenticated;
comment on view public.clipboard_archive is 'clipboard.archive의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

-- 트리거 함수: 번호로 이어져 있어 따라간다
alter function public.signal_clipboard_item_change() set schema clipboard;
alter function clipboard.signal_clipboard_item_change() rename to signal_item_change;
alter function public.stamp_clipboard_item_update() set schema clipboard;
alter function clipboard.stamp_clipboard_item_update() rename to stamp_item_update;

-- 함수: clipboard로 옮긴다. 권한은 따라간다
alter function public.save_clipboard_item(uuid, text, text, text, timestamp with time zone) set schema clipboard;
alter function clipboard.save_clipboard_item(uuid, text, text, text, timestamp with time zone) rename to save_item;
alter function public.search_clipboard_items(text, text, integer, integer) set schema clipboard;
alter function clipboard.search_clipboard_items(text, text, integer, integer) rename to search_items;
alter function public.order_clipboard_categories(uuid[]) set schema clipboard;
alter function clipboard.order_clipboard_categories(uuid[]) rename to order_categories;
alter function public.clipboard_orphan_files() set schema clipboard;
alter function clipboard.clipboard_orphan_files() rename to orphan_files;
alter function public.archive_clipboard_item(uuid) set schema clipboard;
alter function clipboard.archive_clipboard_item(uuid) rename to archive_item;
alter function public.clipboard_archive_set_trashed(uuid, boolean) set schema clipboard;
alter function clipboard.clipboard_archive_set_trashed(uuid, boolean) rename to archive_set_trashed;
alter function public.clipboard_archive_states(uuid[], uuid[]) set schema clipboard;
alter function clipboard.clipboard_archive_states(uuid[], uuid[]) rename to archive_states;
alter function public.clipboard_archive_trash_page(integer, integer, text) set schema clipboard;
alter function clipboard.clipboard_archive_trash_page(integer, integer, text) rename to archive_trash_page;
-- 본문에 적힌 표 이름을 바꾼다. 자동 분류와 청소는 이름과 자리가 그대로다
do $$ declare f regprocedure; begin
  foreach f in array array[
    'clipboard.save_item(uuid, text, text, text, timestamp with time zone)',
    'clipboard.search_items(text, text, integer, integer)',
    'clipboard.order_categories(uuid[])',
    'clipboard.orphan_files()',
    'clipboard.archive_item(uuid)',
    'clipboard.archive_set_trashed(uuid, boolean)',
    'clipboard.archive_states(uuid[], uuid[])',
    'clipboard.archive_trash_page(integer, integer, text)',
    'clipboard_private.claim_clipboard_insights(integer, text)',
    'clipboard_private.save_clipboard_insights(text, jsonb)',
    'clipboard_private.clipboard_housekeeping(integer)']::regprocedure[] loop
    execute replace(replace(replace(replace(pg_get_functiondef(f),
      'public.clipboard_item_insights', 'clipboard.item_insights'),
      'public.clipboard_items', 'clipboard.items'),
      'public.clipboard_archive', 'clipboard.archive'),
      'public.clipboard_categories', 'clipboard.categories');
  end loop;
end $$;
-- 옛 이름은 새 함수를 부르기만 한다
create function public.save_clipboard_item(p_item_id uuid, p_title text, p_category text, p_content text, p_updated_at timestamp with time zone)
 returns boolean language sql set search_path to '' as $$ select clipboard.save_item(p_item_id, p_title, p_category, p_content, p_updated_at) $$;
revoke all on function public.save_clipboard_item(uuid, text, text, text, timestamp with time zone) from public, anon, authenticated, service_role;
grant execute on function public.save_clipboard_item(uuid, text, text, text, timestamp with time zone) to authenticated, service_role;
create function public.search_clipboard_items(p_view text, p_term text, p_offset integer, p_limit integer)
 returns TABLE(item jsonb) language sql stable set search_path to '' as $$ select * from clipboard.search_items(p_view, p_term, p_offset, p_limit) $$;
revoke all on function public.search_clipboard_items(text, text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.search_clipboard_items(text, text, integer, integer) to authenticated;
create function public.order_clipboard_categories(p_ids uuid[])
 returns void language sql set search_path to '' as $$ select clipboard.order_categories(p_ids) $$;
revoke all on function public.order_clipboard_categories(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.order_clipboard_categories(uuid[]) to authenticated, service_role;
create function public.clipboard_orphan_files()
 returns SETOF text language sql stable set search_path to '' as $$ select * from clipboard.orphan_files() $$;
revoke all on function public.clipboard_orphan_files() from public, anon, authenticated, service_role;
grant execute on function public.clipboard_orphan_files() to service_role;
create function public.archive_clipboard_item(item_id uuid)
 returns boolean language sql set search_path to '' as $$ select clipboard.archive_item(item_id) $$;
revoke all on function public.archive_clipboard_item(uuid) from public, anon, authenticated, service_role;
grant execute on function public.archive_clipboard_item(uuid) to service_role, authenticated;
create function public.clipboard_archive_set_trashed(p_archive_id uuid, p_trashed boolean)
 returns boolean language sql set search_path to '' as $$ select clipboard.archive_set_trashed(p_archive_id, p_trashed) $$;
revoke all on function public.clipboard_archive_set_trashed(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.clipboard_archive_set_trashed(uuid, boolean) to service_role, authenticated;
create function public.clipboard_archive_states(source_ids uuid[], archive_ids uuid[])
 returns TABLE(archive_id uuid, clipboard_item_id uuid) language sql stable set search_path to '' as $$ select * from clipboard.archive_states(source_ids, archive_ids) $$;
revoke all on function public.clipboard_archive_states(uuid[], uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.clipboard_archive_states(uuid[], uuid[]) to authenticated, service_role;
create function public.clipboard_archive_trash_page(p_offset integer, p_limit integer, p_term text DEFAULT ''::text)
 returns TABLE(item jsonb) language sql stable set search_path to '' as $$ select * from clipboard.archive_trash_page(p_offset, p_limit, p_term) $$;
revoke all on function public.clipboard_archive_trash_page(integer, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.clipboard_archive_trash_page(integer, integer, text) to service_role, authenticated;

notify pgrst, 'reload schema';
