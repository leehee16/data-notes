-- Install only in the isolated preview publication project with the matching UI deployed.
begin;

alter table public.blog_publications
  add column publication_kind text check (publication_kind in ('data','note','essay','memo')),
  add column data_as_of date,
  add column sources text[];
-- A null publication_kind is possible only for historical publications.

create function public.blog_publication_check_version()
returns integer language sql stable security invoker set search_path = '' as $$ select 1 $$;
revoke all on function public.blog_publication_check_version() from public,anon;
grant execute on function public.blog_publication_check_version() to authenticated;

create function public.publish_blog_draft_checked(
  draft uuid, expected_revision integer, post_kind text, post_data_as_of text, post_sources text[]
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  source public.blog_drafts%rowtype;
  historical boolean;
  checked_date date;
  kind text := case when pg_catalog.lower(pg_catalog.btrim(post_kind)) in ('note','essay','memo')
    then pg_catalog.lower(pg_catalog.btrim(post_kind)) else 'data' end;
  whitespace text := U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
  checked_sources text[];
  errors text[] := array[]::text[];
begin
  if auth.uid() is null or (auth.jwt()->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    raise exception 'Admin required' using errcode='42501';
  end if;
  select * into strict source from public.blog_drafts
    where id=draft and author_id=auth.uid() and revision=expected_revision and trashed_at is null
    for update;
  select exists(select 1 from public.blog_publications where draft_id=source.id and publication_kind is null)
    into historical;

  if kind = 'data' then
    if post_data_as_of is null or post_data_as_of = '' then
      errors := pg_catalog.array_append(errors,'data_as_of_required');
    else
      if post_data_as_of ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and left(post_data_as_of,4) <> '0000' then
        begin
          checked_date := post_data_as_of::date;
          if pg_catalog.to_char(checked_date,'YYYY-MM-DD') <> post_data_as_of then
            checked_date := null;
          end if;
        exception when invalid_datetime_format or datetime_field_overflow then checked_date := null;
        end;
      end if;
      if checked_date is null then errors := pg_catalog.array_append(errors,'data_as_of_invalid'); end if;
    end if;
    select coalesce(pg_catalog.array_agg(pg_catalog.btrim(entry,whitespace) order by ord),array[]::text[])
      into checked_sources
      from pg_catalog.unnest(post_sources) with ordinality as s(entry,ord)
      where pg_catalog.btrim(entry,whitespace) <> '';
    if pg_catalog.cardinality(checked_sources)=0 then errors := pg_catalog.array_append(errors,'sources_required'); end if;
  end if;

  if pg_catalog.cardinality(errors)>0 then
    if not historical then
      raise exception 'publication_validation' using errcode='22023', detail=pg_catalog.array_to_json(errors)::text;
    end if;
    -- Keep the original grandfathered state, rather than saving incomplete metadata.
    kind := null; checked_date := null; checked_sources := null;
  end if;

  insert into public.blog_publications(draft_id,title,category,body,description,revision,publication_kind,data_as_of,sources)
    values(source.id,source.title,source.category,source.body,pg_catalog.left(source.body,160),source.revision,kind,checked_date,checked_sources)
    on conflict(draft_id) do update set title=excluded.title,category=excluded.category,
      body=excluded.body,description=excluded.description,revision=excluded.revision,
      publication_kind=excluded.publication_kind,data_as_of=excluded.data_as_of,sources=excluded.sources;
  return source.id;
end;
$$;
revoke all on function public.publish_blog_draft_checked(uuid,integer,text,text,text[]) from public,anon;
grant execute on function public.publish_blog_draft_checked(uuid,integer,text,text,text[]) to authenticated;
revoke execute on function public.publish_blog_draft(uuid,integer) from public,anon,authenticated;
commit;
