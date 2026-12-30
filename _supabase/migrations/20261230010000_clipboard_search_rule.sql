-- 클립보드 내용 검색을 화면 검색과 같은 규칙으로 (#187): 대소문자·전각·띄어쓰기 차이는 무시한다.
-- clipboard.search_items와 archive_trash_page에서 견주는 글자만 바꾼다. 표와 권한은 그대로다.

create function clipboard.search_text(p_text text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(lower(normalize(coalesce(p_text, ''), NFKC)), '\s+', '', 'g')
$$;
comment on function clipboard.search_text(text) is '검색에서 견주는 글자. 전각은 반각으로, 소문자로, 공백은 뺀다';
grant execute on function clipboard.search_text(text) to authenticated;

create or replace function clipboard.archive_trash_page(p_offset integer, p_limit integer, p_term text default ''::text)
returns table(item jsonb)
language plpgsql stable security definer set search_path to ''
as $function$
declare caller_id uuid := coalesce(public.readable_workspace('clipboard'), (select auth.uid()));
begin
  if caller_id is null or (public.readable_workspace('clipboard') is null and ((select auth.jwt())->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb) then
    return;
  end if;
  if p_offset is null or p_offset < 0 or p_limit is null or p_limit not between 1 and 101
    or p_term is null or char_length(p_term) > 200 then
    raise exception 'Invalid clipboard archive trash range' using errcode='22023';
  end if;
  return query
    select jsonb_build_object('id',a.id,'clipboard_item_id',a.clipboard_item_id,
      'content',a.content,'created_at',a.created_at,'archived_at',a.archived_at,
      'deleted_at',a.deleted_at,'source',a.source,'browser',a.browser,'os',a.os,'kind',a.kind,'file_path',a.file_path,'file_type',a.file_type,'file_size',a.file_size)
    from clipboard.archive a
    where a.user_id = caller_id and a.deleted_at is not null
      and (p_term = '' or strpos(clipboard.search_text(a.content), clipboard.search_text(p_term)) > 0)
    order by a.deleted_at desc,a.id desc offset p_offset limit p_limit;
end;
$function$;

create or replace function clipboard.search_items(p_view text, p_term text, p_offset integer, p_limit integer)
returns table(item jsonb)
language plpgsql stable set search_path to ''
as $function$
declare
  caller_id uuid := coalesce(public.readable_workspace('clipboard'), (select auth.uid()));
  needle text := clipboard.search_text(p_term);
begin
  if p_view is null or p_view not in ('all', 'archive', 'trash')
     or p_term is null or char_length(p_term) not between 1 and 200 or needle = ''
     or p_offset is null or p_offset < 0
     or p_limit is null or p_limit not between 1 and 101 then
    raise exception 'Invalid clipboard search parameters' using errcode = '22023';
  end if;

  if p_view = 'archive' then
    return query
      select jsonb_build_object(
        'id', a.id, 'clipboard_item_id', a.clipboard_item_id, 'content', a.content,
        'created_at', a.created_at, 'archived_at', a.archived_at, 'source', a.source,
        'browser', a.browser, 'os', a.os, 'kind', a.kind, 'file_path', a.file_path, 'file_type', a.file_type, 'file_size', a.file_size,
        'insight', (select to_jsonb(s) - 'raw' - 'user_id' - 'error' - 'attempts' - 'claimed_at' from clipboard.item_insights s where s.clipboard_item_id = a.clipboard_item_id and s.status = 'done')
      )
      from clipboard.archive as a
      where a.user_id = caller_id and (
        strpos(clipboard.search_text(a.content), needle) > 0
        or exists (
          select 1 from clipboard.item_insights as s
          where s.user_id = caller_id and s.clipboard_item_id = a.clipboard_item_id and s.status = 'done'
            and strpos(clipboard.search_text(concat_ws(' ', s.title, s.category, s.project, s.summary, s.action_text,
                   array_to_string(s.tags, ' '), array_to_string(s.commands, ' '), array_to_string(s.hosts, ' '))), needle) > 0
        )
      )
      order by a.archived_at desc, a.id desc
      offset p_offset limit p_limit;
  else
    return query
      select jsonb_build_object(
        'id', c.id, 'content', c.content, 'created_at', c.created_at,
        'source', c.source, 'browser', c.browser, 'os', c.os, 'file_path', c.file_path, 'file_type', c.file_type, 'file_size', c.file_size,
        'updated_at', c.updated_at, 'deleted_at', c.deleted_at,
        'insight', (select to_jsonb(s) - 'raw' - 'user_id' - 'error' - 'attempts' - 'claimed_at' from clipboard.item_insights s where s.clipboard_item_id = c.id and s.status = 'done')
      )
      from clipboard.items as c
      where c.user_id = caller_id and ((p_view = 'trash') = (c.deleted_at is not null)) and (
        strpos(clipboard.search_text(c.content), needle) > 0
        or exists (
          select 1 from clipboard.item_insights as s
          where s.user_id = caller_id and s.clipboard_item_id = c.id and s.status = 'done'
            and strpos(clipboard.search_text(concat_ws(' ', s.title, s.category, s.project, s.summary, s.action_text,
                   array_to_string(s.tags, ' '), array_to_string(s.commands, ' '), array_to_string(s.hosts, ' '))), needle) > 0
        )
      )
      order by case when p_view = 'trash' then c.deleted_at else c.created_at end desc, c.id desc
      offset p_offset limit p_limit;
  end if;
end;
$function$;
