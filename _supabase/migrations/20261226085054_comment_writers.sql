-- 코멘트와 답에도 작성자를 남긴다. 이름은 글과 같은 blog_writers에서 읽는다.
-- 로그인한 화면은 writer를 적을 수 없어서 늘 'hojin'이 되고, 에이전트는 SQL로 제 key를 적는다.
alter table public.blog_comments add column writer text not null default 'hojin' references public.blog_writers(key);
alter table public.blog_publication_comments add column writer text not null references public.blog_writers(key);
comment on column public.blog_comments.writer is '코멘트를 쓴 사람이나 에이전트. blog_writers의 key';
comment on column public.blog_publication_comments.writer is '공개할 때 blog_comments에서 옮긴 작성자. blog_writers의 key';

-- 방문자는 공개된 글과 공개된 코멘트의 작성자 이름만 읽는다.
alter policy published_read on public.blog_writers
using (exists (select 1 from public.blog_publications p where p.writer = blog_writers.key)
  or exists (select 1 from public.blog_publication_comments c where c.writer = blog_writers.key));

-- 공개할 때 작성자도 옮긴다. 나머지는 앞과 같다.
create or replace function public.blog_set_public(p_draft uuid, p_revision integer, p_show text) returns void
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
    insert into blog_publication_comments (comment_id, draft_id, n, quote, before_text, after_text, content, created_at, writer)
    select c.id, d.id, row_number, case when f.found then c.quote end,
      case when f.found then c.before_text else '' end, case when f.found then c.after_text else '' end, c.content, c.created_at, c.writer
    from (select g.id, g.content, row_number() over (order by g.position) from blog_draft_paragraphs g
          where g.draft_id = d.id and g.position is not null) g
    join blog_comments c on c.paragraph_id = g.id
    cross join lateral (select coalesce(strpos(blog_plain(g.content), c.quote) > 0, false) as found) f;
  end if;
end $$;
