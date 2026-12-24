-- 글마다 공개를 고른다: 나만 보기(기본) / 글만 / 글과 코멘트.
--   blog_publications: 공개된 글. 고른 순간의 글을 그대로 담아서, 그 뒤에 고친 글은 다시 골라 저장해야 나간다.
--   blog_publication_comments: 함께 나간 코멘트와 답.
--   blog_set_public: 글 관리의 '공개'가 부르는 함수. 로그인한 주인만 부를 수 있어서 에이전트는 스스로 공개하지 못한다.
create table public.blog_publications (
  draft_id uuid primary key references public.blog_drafts(id) on delete cascade,
  title text not null,
  category text not null,
  description text not null,             -- 목록에 보일 첫 문단
  paragraphs text[] not null,            -- 글 전체. 코멘트의 n이 이 순서를 가리킨다
  writer text not null references public.blog_writers(key),
  comments_public boolean not null,
  revision integer not null,             -- 어느 때의 글을 공개했는지
  published_at timestamptz not null default now()  -- 처음 공개한 때. 새로 내보내도 바뀌지 않는다
);
create index blog_publications_published_idx on public.blog_publications (published_at desc, draft_id);

create table public.blog_publication_comments (
  comment_id uuid primary key references public.blog_comments(id) on delete cascade,
  draft_id uuid not null references public.blog_publications(draft_id) on delete cascade,
  n integer not null,                    -- 공개된 글에서 몇 번째 문단
  quote text,
  before_text text not null,
  after_text text not null,
  content text not null,
  created_at timestamptz not null
);
create index blog_publication_comments_draft_idx on public.blog_publication_comments (draft_id, n);

-- 휴지통에 있는 동안에는 공개된 글도 보이지 않고, 되살리면 다시 보인다.
create function public.blog_draft_is_kept(p_draft uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blog_drafts d where d.id = p_draft and d.trashed_at is null)
$$;
revoke execute on function public.blog_draft_is_kept(uuid) from public;
grant execute on function public.blog_draft_is_kept(uuid) to anon, authenticated;

alter table public.blog_publications enable row level security;
alter table public.blog_publication_comments enable row level security;
revoke all on public.blog_publications, public.blog_publication_comments from public, anon, authenticated;
grant select on public.blog_publications, public.blog_publication_comments to anon, authenticated;
create policy published_read on public.blog_publications for select to anon, authenticated
using (public.blog_draft_is_kept(draft_id));
create policy published_read on public.blog_publication_comments for select to anon, authenticated
using (exists (select 1 from public.blog_publications p where p.draft_id = blog_publication_comments.draft_id));

-- 공개된 글 위에 글쓴이 이름을 보인다. 방문자는 공개된 글의 글쓴이 이름만 읽는다.
grant select (key, name) on public.blog_writers to anon;
create policy published_read on public.blog_writers for select to anon
using (exists (select 1 from public.blog_publications p where p.writer = blog_writers.key));

create function public.blog_set_public(p_draft uuid, p_revision integer, p_show text) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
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

  insert into blog_publications as p (draft_id, title, category, description, paragraphs, writer, comments_public, revision)
  select d.id, d.title, d.category,
    coalesce((select left(btrim(regexp_replace(blog_plain(g.content), '\s+', ' ', 'g')), 160) from blog_draft_paragraphs g
              where g.draft_id = d.id and g.position is not null and g.content !~ '^\s*(#{1,6}\s|```|~~~|\|)'
              order by g.position limit 1), ''),
    coalesce((select array_agg(g.content order by g.position) from blog_draft_paragraphs g
              where g.draft_id = d.id and g.position is not null), '{}'),
    d.writer, p_show = 'post_and_comments', d.revision
  on conflict (draft_id) do update set title = excluded.title, category = excluded.category, description = excluded.description,
    paragraphs = excluded.paragraphs, writer = excluded.writer, comments_public = excluded.comments_public, revision = excluded.revision;

  delete from blog_publication_comments where draft_id = d.id;
  if p_show = 'post_and_comments' then
    -- 지워진 문단의 코멘트는 놓일 자리가 없어 빠진다. 지워진 문구는 싣지 않고 문단 전체에 붙인다.
    insert into blog_publication_comments (comment_id, draft_id, n, quote, before_text, after_text, content, created_at)
    select c.id, d.id, row_number, case when f.found then c.quote end,
      case when f.found then c.before_text else '' end, case when f.found then c.after_text else '' end, c.content, c.created_at
    from (select g.id, g.content, row_number() over (order by g.position) from blog_draft_paragraphs g
          where g.draft_id = d.id and g.position is not null) g
    join blog_comments c on c.paragraph_id = g.id
    cross join lateral (select coalesce(strpos(blog_plain(g.content), c.quote) > 0, false) as found) f;
  end if;
end $$;
revoke execute on function public.blog_set_public(uuid, integer, text) from public, anon;
grant execute on function public.blog_set_public(uuid, integer, text) to authenticated;