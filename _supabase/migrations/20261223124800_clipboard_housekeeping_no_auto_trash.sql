-- 클립보드 자동 휴지통 끔. 휴지통 30일 뒤 삭제는 그대로.
create or replace function clipboard_private.clipboard_housekeeping(p_trash_days integer default 30)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_purged int := 0;
begin
  delete from public.clipboard_item_memos m
  using public.clipboard_items c
  where m.clipboard_item_id = c.id
    and c.deleted_at < now() - make_interval(days => p_trash_days);

  with gone as (
    delete from public.clipboard_items c
    where c.deleted_at < now() - make_interval(days => p_trash_days)
    returning 1
  )
  select count(*) into v_purged from gone;

  return jsonb_build_object('trashed', 0, 'purged', v_purged);
end;
$function$;