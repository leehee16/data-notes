-- Adds owner-only management fields. Existing dates and public articles are untouched.
alter table public.blog_drafts
  add column topics text[] not null default '{}'::text[],
  add column updated_at timestamptz,
  add column trashed_at timestamptz,
  add constraint blog_drafts_topics_limit check (cardinality(topics) <= 10);
alter table public.blog_drafts alter column updated_at set default now();

grant update (topics, trashed_at) on public.blog_drafts to authenticated;
create index blog_drafts_author_id_id_idx on public.blog_drafts (author_id, id);

create function public.track_blog_draft_changes()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  content_changed boolean;
  trash_changed boolean;
  topic text;
begin
  foreach topic in array new.topics loop
    if topic is null or pg_catalog.char_length(pg_catalog.btrim(topic)) not between 1 and 40 then
      raise exception 'Topics must be 1 to 40 characters' using errcode = '23514';
    end if;
  end loop;

  content_changed := (new.title, new.category, new.body, new.topics)
    is distinct from (old.title, old.category, old.body, old.topics);
  trash_changed := (new.trashed_at is null) <> (old.trashed_at is null);

  if content_changed and (old.trashed_at is not null or new.trashed_at is not null) then
    raise exception 'Restore the draft before editing it' using errcode = '23514';
  end if;

  new.updated_at := case when content_changed then pg_catalog.statement_timestamp() else old.updated_at end;
  new.trashed_at := case when new.trashed_at is null then null
                         when trash_changed then pg_catalog.statement_timestamp()
                         else old.trashed_at end;
  if content_changed or trash_changed then
    new.revision := old.revision + 1;
  end if;
  return new;
end;
$$;
revoke execute on function public.track_blog_draft_changes() from public, anon, authenticated;
create trigger track_blog_draft_changes
before update on public.blog_drafts
for each row execute function public.track_blog_draft_changes();
