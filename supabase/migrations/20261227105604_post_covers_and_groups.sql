-- 글 표지, 글묶음, 형광펜
-- 1. 표지: 글마다 이미지 하나. 비어 있으면 홈은 글 속 그림을, 그것도 없으면 제목만 보인다.
alter table public.blog_drafts add column cover_image_id uuid references public.images(id) on delete set null;
alter table public.blog_publications add column cover_image_id uuid references public.images(id) on delete set null;
comment on column public.blog_drafts.cover_image_id is '표지로 쓰는 이미지의 번호(images.id). 비어 있으면 표지를 정하지 않은 글';
comment on column public.blog_publications.cover_image_id is '공개한 순간의 표지 이미지 번호(images.id)';

-- 공개한 글의 표지도 방문자가 읽을 수 있게 글 속 이미지와 함께 적는다.
create or replace function public.blog_sync_publication_images() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  delete from public.blog_publication_images where draft_id = new.draft_id;
  insert into public.blog_publication_images (draft_id, image_id)
  select new.draft_id, i.id
  from (select m[1]::uuid as id from unnest(new.paragraphs) p
        cross join lateral regexp_matches(p, '^ {0,3}```image(?:[ \t][^\n]*)?\n\s*([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})\s*$', 'gn') m
        union select new.cover_image_id) used
  join public.images i on i.id = used.id
  join public.blog_drafts d on d.id = new.draft_id and d.author_id = i.user_id;
  return new;
end $$;
create or replace trigger blog_sync_publication_images after insert or update of paragraphs, cover_image_id on public.blog_publications
  for each row execute function public.blog_sync_publication_images();

-- 2. 형광펜(==글==)의 기호도 화면에 보이는 글자에서 뺀다. comment-logic.js의 plain과 같은 규칙.
create or replace function public.blog_plain(p_content text) returns text
language sql immutable set search_path to '' as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(p_content,
    '\[([^][]*)\]\([^()\s]*\)', '\1', 'g'), '==([^=`\s]|[^=`\s][^=`\n]*[^=`\s])==', '\1', 'g'), '(\*\*|~~|`)', '', 'g'),
    '\*(\S|\S[^*\n]*\S)\*', '\1', 'g'), '^(#{1,6}|>|[-*+]|\d+\.)\s+', '', 'gn')
$$;

-- 3. 공개할 때 표지도 함께 옮긴다. 나머지는 전과 같다.
create or replace function public.blog_set_public(p_draft uuid, p_revision integer, p_show text) returns void
language plpgsql security definer set search_path to 'public', 'extensions', 'pg_temp' as $$
declare d blog_drafts;
begin
  if (auth.jwt()->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  if p_show is null or p_show not in ('private', 'post', 'post_and_comments') then
    raise exception '모르는 값: %', p_show using errcode = '22023';
  end if;
  select * into d from blog_drafts where id = p_draft and author_id = auth.uid() and trashed_at is null for update;
  if not found then raise exception '글이 없어요.' using errcode = 'PT404'; end if;
  if p_show = 'private' then
    delete from blog_publications where draft_id = d.id;
    return;
  end if;
  if d.revision <> p_revision then raise exception '그 사이에 글이 바뀌었어요.' using errcode = 'PT409'; end if;

  insert into blog_publications as p (draft_id, title, category, description, paragraphs, writer, comments_public, revision, cover_image_id)
  select d.id, d.title, d.category,
    coalesce((select left(btrim(regexp_replace(blog_plain(g.content), '\s+', ' ', 'g')), 160) from blog_draft_paragraphs g
              where g.draft_id = d.id and g.position is not null and g.content !~ '^\s*(#{1,6}\s|```|~~~|\|)'
              order by g.position limit 1), ''),
    coalesce((select array_agg(g.content order by g.position) from blog_draft_paragraphs g
              where g.draft_id = d.id and g.position is not null), '{}'),
    d.writer, p_show = 'post_and_comments', d.revision, d.cover_image_id
  on conflict (draft_id) do update set title = excluded.title, category = excluded.category, description = excluded.description,
    paragraphs = excluded.paragraphs, writer = excluded.writer, comments_public = excluded.comments_public, revision = excluded.revision,
    cover_image_id = excluded.cover_image_id;

  delete from blog_publication_comments where draft_id = d.id;
  if p_show = 'post_and_comments' then
    -- 지워진 문단의 코멘트는 놓일 자리가 없어 빠진다. 지워진 문구는 싣지 않고 문단 전체에 붙인다.
    insert into blog_publication_comments (comment_id, draft_id, n, quote, before_text, after_text, content, created_at, writer)
    select c.id, d.id, row_number, case when f.found then c.quote end,
      case when f.found then c.before_text else '' end, case when f.found then c.after_text else '' end, c.content, c.created_at, c.writer
    from (select g.id, g.content, row_number() over (order by g.position) from blog_draft_paragraphs g
          where g.draft_id = d.id and g.position is not null) g
    join blog_comments c on c.paragraph_id = g.id
    cross join lateral (select coalesce(strpos(blog_plain(g.content), c.quote) > 0, false) as found) f;
  end if;
end $$;

-- 4. 글묶음
create table public.blog_post_groups (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('series', 'project')),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  name_writer text not null default public.blog_login_writer() references public.blog_writers(key) on update cascade,
  writer text not null default public.blog_login_writer() references public.blog_writers(key) on update cascade,
  created_at timestamptz not null default now(),
  trashed_at timestamptz
);
comment on table public.blog_post_groups is '글묶음. 한 줄 = 글묶음 하나(시리즈나 프로젝트)';
comment on column public.blog_post_groups.id is '글묶음 번호';
comment on column public.blog_post_groups.type is '종류. series(시리즈: 차례대로 읽는 글), project(프로젝트: 한 가지를 만들며 쓴 글)';
comment on column public.blog_post_groups.name is '묶음 이름';
comment on column public.blog_post_groups.name_writer is '지금 이름을 붙인 이(blog_writers.key). hojin이 붙인 이름은 에이전트가 바꾸지 않는다';
comment on column public.blog_post_groups.writer is '묶음을 만든 이(blog_writers.key)';
comment on column public.blog_post_groups.created_at is '만든 때';
comment on column public.blog_post_groups.trashed_at is '휴지통으로 옮긴 때. 비어 있으면 쓰는 묶음';

create table public.blog_post_group_decisions (
  group_id uuid not null references public.blog_post_groups(id) on delete cascade,
  draft_id uuid not null references public.blog_drafts(id) on delete cascade,
  writer text not null default public.blog_login_writer() references public.blog_writers(key) on update cascade,
  included boolean not null,
  decided_at timestamptz not null default now(),
  primary key (group_id, draft_id, writer)
);
create index blog_post_group_decisions_draft on public.blog_post_group_decisions (draft_id);
comment on table public.blog_post_group_decisions is '글을 묶음에 넣을지 정한 것. 한 줄 = 글 하나를 묶음 하나에 넣을지 한 사람이 정한 것 하나';
comment on column public.blog_post_group_decisions.group_id is '글묶음 번호(blog_post_groups.id)';
comment on column public.blog_post_group_decisions.draft_id is '글 번호(blog_drafts.id)';
comment on column public.blog_post_group_decisions.writer is '정한 이(blog_writers.key)';
comment on column public.blog_post_group_decisions.included is '넣으면 true, 빼면 false';
comment on column public.blog_post_group_decisions.decided_at is '정한 때';

create view public.blog_post_group_posts with (security_invoker = true) as
select group_id, draft_id from (
  select distinct on (d.group_id, d.draft_id) d.group_id, d.draft_id, d.included
  from public.blog_post_group_decisions d
  order by d.group_id, d.draft_id, (d.writer = 'hojin') desc, d.decided_at desc
) decided where included;
comment on view public.blog_post_group_posts is '묶음에 든 글. 한 줄 = 묶음 하나에 든 글 하나. hojin이 정한 것이 있으면 그것을, 없으면 에이전트가 가장 나중에 정한 것을 따른다';
comment on column public.blog_post_group_posts.group_id is '글묶음 번호';
comment on column public.blog_post_group_posts.draft_id is '글 번호';

alter table public.blog_post_groups enable row level security;
alter table public.blog_post_group_decisions enable row level security;
revoke all on public.blog_post_groups, public.blog_post_group_decisions, public.blog_post_group_posts from anon, authenticated;
grant select on public.blog_post_groups, public.blog_post_group_decisions, public.blog_post_group_posts to authenticated;
grant insert (type, name) on public.blog_post_groups to authenticated;
grant update (name, name_writer, trashed_at) on public.blog_post_groups to authenticated;
grant insert (group_id, draft_id, included, decided_at) on public.blog_post_group_decisions to authenticated;
grant update (group_id, draft_id, included, decided_at) on public.blog_post_group_decisions to authenticated;

create policy owner_admin_all on public.blog_post_groups to authenticated
  using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb and exists (select 1 from public.blog_writers w where w.key = blog_post_groups.writer and w.author_id = (select auth.uid())))
  with check ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb and exists (select 1 from public.blog_writers w where w.key = blog_post_groups.writer and w.author_id = (select auth.uid())));
create policy workspace_reader on public.blog_post_groups for select to authenticated
  using (exists (select 1 from public.blog_writers w where w.key = blog_post_groups.writer and w.author_id = (select public.readable_workspace('editor'))));
create policy owner_admin_all on public.blog_post_group_decisions to authenticated
  using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb and exists (select 1 from public.blog_drafts d where d.id = draft_id and d.author_id = (select auth.uid())))
  with check ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb and writer = (select public.blog_login_writer()) and exists (select 1 from public.blog_drafts d where d.id = draft_id and d.author_id = (select auth.uid())));
create policy workspace_reader on public.blog_post_group_decisions for select to authenticated
  using (exists (select 1 from public.blog_drafts d where d.id = draft_id and d.author_id = (select public.readable_workspace('editor'))));

-- 방문자가 보는 묶음: 지금 공개된 글만, 쓴 차례대로.
create function public.blog_public_groups() returns table (id uuid, type text, name text, posts uuid[])
language sql stable security definer set search_path to '' as $$
  select g.id, g.type, g.name, array_agg(d.id order by d.created_at, d.id)
  from public.blog_post_groups g
  join public.blog_post_group_posts m on m.group_id = g.id
  join public.blog_publications p on p.draft_id = m.draft_id
  join public.blog_drafts d on d.id = m.draft_id and d.trashed_at is null
  where g.trashed_at is null
  group by g.id
$$;
comment on function public.blog_public_groups() is '홈에 보이는 글묶음: 공개된 글이 하나라도 든 묶음과 그 글들(쓴 차례대로)';
revoke all on function public.blog_public_groups() from public;
grant execute on function public.blog_public_groups() to anon, authenticated;
