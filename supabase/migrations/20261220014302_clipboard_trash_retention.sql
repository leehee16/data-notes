alter table public.clipboard_item_insights
  add column if not exists auto_trashed_at timestamptz;

create or replace function clipboard_private.clipboard_housekeeping(p_trash_days int default 30)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trashed int := 0;
  v_purged int := 0;
begin
  with picked as (
    select i.clipboard_item_id
    from public.clipboard_item_insights i
    join public.clipboard_items c on c.id = i.clipboard_item_id
    where i.status = 'done' and i.keep = 'discard'
      and i.auto_trashed_at is null and c.deleted_at is null
      and not exists (select 1 from public.clipboard_archive a where a.clipboard_item_id = c.id)
  ), moved as (
    update public.clipboard_items c set deleted_at = now()
    from picked p where c.id = p.clipboard_item_id
    returning c.id
  ), marked as (
    update public.clipboard_item_insights i set auto_trashed_at = now()
    from moved m where i.clipboard_item_id = m.id
    returning 1
  )
  select count(*) into v_trashed from marked;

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

  return jsonb_build_object('trashed', v_trashed, 'purged', v_purged);
end;
$$;

revoke all on function clipboard_private.clipboard_housekeeping(int) from public, anon, authenticated;

select cron.schedule('clipboard-housekeeping', '17 * * * *',
  $cron$ select clipboard_private.clipboard_housekeeping(30) $cron$);
