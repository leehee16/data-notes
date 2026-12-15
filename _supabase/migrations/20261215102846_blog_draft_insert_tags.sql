-- Let an authenticated owner attach tags when first saving a draft.
-- Existing blog_drafts INSERT/SELECT row policies remain unchanged.
grant insert (topics) on public.blog_drafts to authenticated;

create function public.validate_blog_draft_insert_tags()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare tag text;
begin
  foreach tag in array new.topics loop
    if tag is null or pg_catalog.char_length(pg_catalog.btrim(tag)) not between 1 and 40 then
      raise exception 'Tags must be 1 to 40 characters' using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;
revoke execute on function public.validate_blog_draft_insert_tags() from public, anon, authenticated;
create trigger validate_blog_draft_insert_tags
before insert on public.blog_drafts
for each row execute function public.validate_blog_draft_insert_tags();
