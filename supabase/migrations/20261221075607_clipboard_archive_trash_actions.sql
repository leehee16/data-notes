set local lock_timeout = '4s';
-- Archive snapshots are independent of original clipboard items.
alter table public.clipboard_archive add column if not exists deleted_at timestamptz;
create index clipboard_archive_trash_owner_idx
  on public.clipboard_archive (user_id, deleted_at desc, id desc)
  where deleted_at is not null;

-- Current archive readers, search and status RPCs see only active snapshots.
alter policy clipboard_archive_select_owner on public.clipboard_archive
using (user_id = (select auth.uid()) and deleted_at is null
  and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb);

create function public.clipboard_archive_set_trashed(p_archive_id uuid, p_trashed boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := (select auth.uid());
begin
  if caller_id is null or p_trashed is null
    or ((select auth.jwt())->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    return false;
  end if;
  update public.clipboard_archive
  set deleted_at = case when p_trashed then now() else null end
  where id = p_archive_id and user_id = caller_id and (deleted_at is not null) <> p_trashed;
  return found;
end;
$$;
revoke all on function public.clipboard_archive_set_trashed(uuid,boolean) from public,anon,authenticated;
grant execute on function public.clipboard_archive_set_trashed(uuid,boolean) to authenticated;

create function public.clipboard_archive_trash_page(p_offset integer, p_limit integer, p_term text default '')
returns table(item jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare caller_id uuid := (select auth.uid());
begin
  if caller_id is null or ((select auth.jwt())->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    return;
  end if;
  if p_offset is null or p_offset < 0 or p_limit is null or p_limit not between 1 and 101
    or p_term is null or char_length(p_term) > 200 then
    raise exception 'Invalid clipboard archive trash range' using errcode='22023';
  end if;
  return query
    select jsonb_build_object('id',a.id,'clipboard_item_id',a.clipboard_item_id,
      'content',a.content,'created_at',a.created_at,'archived_at',a.archived_at,
      'deleted_at',a.deleted_at,'source',a.source,'browser',a.browser,'os',a.os,'kind',a.kind)
    from public.clipboard_archive a
    where a.user_id = caller_id and a.deleted_at is not null
      and (p_term = '' or strpos(lower(a.content),lower(p_term)) > 0)
    order by a.deleted_at desc,a.id desc offset p_offset limit p_limit;
end;
$$;
revoke all on function public.clipboard_archive_trash_page(integer,integer,text) from public,anon,authenticated;
grant execute on function public.clipboard_archive_trash_page(integer,integer,text) to authenticated;

-- A repeat save revives the existing snapshot rather than duplicating or replacing it.
create or replace function public.archive_clipboard_item(item_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := (select auth.uid());
  original public.clipboard_items%rowtype;
begin
  if caller_id is null or ((select auth.jwt())->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    return false;
  end if;
  select c.* into original from public.clipboard_items c
  where c.id = item_id and c.user_id = caller_id and c.deleted_at is null for share;
  if not found then return false; end if;

  insert into public.clipboard_archive as a
    (user_id,clipboard_item_id,content,created_at,source,browser,os)
  values (caller_id,original.id,original.content,original.created_at,original.source,original.browser,original.os)
  on conflict (user_id,clipboard_item_id)
  do update set deleted_at = null where a.deleted_at is not null;
  return true;
end;
$$;
revoke all on function public.archive_clipboard_item(uuid) from public,anon,authenticated;
grant execute on function public.archive_clipboard_item(uuid) to authenticated;

create trigger clipboard_archive_trash_change after update of deleted_at on public.clipboard_archive
for each row when (old.deleted_at is distinct from new.deleted_at)
execute function public.signal_clipboard_item_change();
