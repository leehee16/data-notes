-- Apply only to the separate preview project after the draft migration.
begin;
create table public.blog_publications (
  draft_id uuid primary key,
  title text not null,
  category text not null,
  body text not null,
  description text not null,
  revision integer not null,
  published_at timestamptz not null default now()
);
alter table public.blog_publications enable row level security;
revoke all on public.blog_publications from public,anon,authenticated;
grant select on public.blog_publications to anon,authenticated;
create policy published_read on public.blog_publications for select using (true);

create function public.publish_blog_draft(draft uuid, expected_revision integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare source public.blog_drafts%rowtype;
begin
  if (auth.jwt()->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    raise exception 'Admin required' using errcode='42501';
  end if;
  select * into strict source from public.blog_drafts
    where id=draft and author_id=auth.uid() and revision=expected_revision for update;
  insert into public.blog_publications(draft_id,title,category,body,description,revision)
    values(source.id,source.title,source.category,source.body,left(source.body,160),source.revision)
    on conflict(draft_id) do update set title=excluded.title,category=excluded.category,
      body=excluded.body,description=excluded.description,revision=excluded.revision;
  return source.id;
end;
$$;
revoke all on function public.publish_blog_draft(uuid,integer) from public,anon;
grant execute on function public.publish_blog_draft(uuid,integer) to authenticated;
commit;
