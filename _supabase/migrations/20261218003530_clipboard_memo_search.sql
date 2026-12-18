-- Search raw text and personal notes before paging. Preserve the native table
-- policies and do not expose memo bodies (or AI data) in list responses.
create or replace function public.search_clipboard_items(
  p_view text,
  p_term text,
  p_offset integer,
  p_limit integer
)
returns table(item jsonb)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  needle text := lower(p_term);
begin
  if p_view is null or p_view not in ('all', 'archive', 'trash')
     or needle is null or char_length(needle) not between 1 and 200
     or p_offset is null or p_offset < 0
     or p_limit is null or p_limit not between 1 and 101 then
    raise exception 'Invalid clipboard search parameters' using errcode = '22023';
  end if;

  if p_view = 'archive' then
    return query
      select jsonb_build_object(
        'id', a.id, 'clipboard_item_id', a.clipboard_item_id, 'content', a.content,
        'created_at', a.created_at, 'archived_at', a.archived_at, 'source', a.source,
        'browser', a.browser, 'os', a.os, 'kind', a.kind
      )
      from public.clipboard_archive as a
      where a.user_id = caller_id and (
        strpos(lower(a.content), needle) > 0
        or exists (
          select 1 from public.clipboard_item_memos as m
          where m.user_id = caller_id and m.clipboard_item_id = a.clipboard_item_id
            and strpos(lower(m.memo), needle) > 0
        )
      )
      order by a.archived_at desc, a.id desc
      offset p_offset limit p_limit;
  else
    return query
      select jsonb_build_object(
        'id', c.id, 'content', c.content, 'created_at', c.created_at,
        'source', c.source, 'browser', c.browser, 'os', c.os,
        'updated_at', c.updated_at, 'deleted_at', c.deleted_at
      )
      from public.clipboard_items as c
      where c.user_id = caller_id and ((p_view = 'trash') = (c.deleted_at is not null)) and (
        strpos(lower(c.content), needle) > 0
        or exists (
          select 1 from public.clipboard_item_memos as m
          where m.user_id = caller_id and m.clipboard_item_id = c.id
            and strpos(lower(m.memo), needle) > 0
        )
      )
      order by case when p_view = 'trash' then c.deleted_at else c.created_at end desc, c.id desc
      offset p_offset limit p_limit;
  end if;
end;
$$;

revoke all on function public.search_clipboard_items(text, text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.search_clipboard_items(text, text, integer, integer) to authenticated;
