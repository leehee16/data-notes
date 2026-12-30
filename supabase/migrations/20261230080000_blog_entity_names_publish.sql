-- 본문의 엔티티 참조(#239). ((ref:번호))가 든 글을 다루는 두 가지.
-- 1. 화면에 보이는 글자(blog.plain)는 번호 대신 엔티티의 지금 이름이다. 그래야 그 문장에 남긴 코멘트가 글을 고쳐도 따라간다.
-- 2. 엔티티가 든 글은 아직 공개하지 않는다(docs/entity-references.md). 나만 보기로 돌리는 것은 된다.

-- 화면의 plain(comment-logic.js)과 같은 규칙: 글 링크는 제목, 참조는 이름만
create or replace function blog.plain(p_content text) returns text
language plpgsql stable set search_path = '' as $fn$
declare
  shown text;
  found record;
begin
  shown := regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    regexp_replace(p_content, '\[\[[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12} ([^][\n]+)\]\]', '\1', 'g'),
    '\[([^][]*)\]\([^()\s]*\)', '\1', 'g'), '==([^=`\s]|[^=`\s][^=`\n]*[^=`\s])==', '\1', 'g'), '(\*\*|~~|`)', '', 'g'),
    '\*(\S|\S[^*\n]*\S)\*', '\1', 'g'), '^(#{1,6}|>|[-*+]|\d+\.)\s+', '', 'gn');
  if strpos(p_content, '((ref:') > 0 then
    for found in
      select distinct m.entity_id as id, coalesce(e.name, '열 수 없는 참조') as name
      from blog.entity_mentions(p_content) m
      left join blog.entities e on e.id = m.entity_id and e.archived_at is null
    loop
      shown := replace(shown, '((ref:' || found.id || '))', found.name);
    end loop;
  end if;
  return shown;
end $fn$;

-- 지금 함수(20261228225410)에 참조 확인 한 곳을 더했다.
create or replace function blog.set_public(p_draft uuid, p_revision integer, p_show text) returns void
language plpgsql security definer set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare d blog.drafts;
begin
  if (auth.jwt()->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  if p_show is null or p_show not in ('private', 'post', 'post_and_comments') then
    raise exception '모르는 값: %', p_show using errcode = '22023';
  end if;
  select * into d from blog.drafts where id = p_draft and author_id = auth.uid() and trashed_at is null for update;
  if not found then raise exception '글이 없어요.' using errcode = 'PT404'; end if;
  if p_show = 'private' then
    delete from blog.publications where draft_id = d.id;
    return;
  end if;
  if d.revision <> p_revision then raise exception '그 사이에 글이 바뀌었어요.' using errcode = 'PT409'; end if;
  if exists (select from blog.entity_mentions(d.body)) then
    raise exception '엔티티가 든 글은 아직 공개할 수 없어요.' using errcode = 'PT422';
  end if;

  insert into blog.publications as p (draft_id, title, category_id, description, paragraphs, writer, comments_public, revision, cover_image_id)
  select d.id, d.title, d.category_id,
    coalesce((select left(btrim(regexp_replace(blog.plain(g.content), '\s+', ' ', 'g')), 160) from blog.draft_paragraphs g
              where g.draft_id = d.id and g.position is not null and g.content !~ '^\s*(#{1,6}\s|```|~~~|\|)'
              order by g.position limit 1), ''),
    coalesce((select array_agg(g.content order by g.position) from blog.draft_paragraphs g
              where g.draft_id = d.id and g.position is not null), '{}'),
    d.writer, p_show = 'post_and_comments', d.revision, d.cover_image_id
  on conflict (draft_id) do update set title = excluded.title, category_id = excluded.category_id, description = excluded.description,
    paragraphs = excluded.paragraphs, writer = excluded.writer, comments_public = excluded.comments_public, revision = excluded.revision,
    cover_image_id = excluded.cover_image_id;

  delete from blog.publication_comments where draft_id = d.id;
  if p_show = 'post_and_comments' then
    -- 지워진 문단의 코멘트는 놓일 자리가 없어 빠진다. 지워진 문구는 싣지 않고 문단 전체에 붙인다.
    insert into blog.publication_comments (comment_id, draft_id, n, quote, before_text, after_text, content, created_at, writer, reply_to)
    select c.id, d.id, row_number, case when f.found then c.quote end,
      case when f.found then c.before_text else '' end, case when f.found then c.after_text else '' end, c.content, c.created_at, c.writer, c.reply_to
    from (select g.id, g.content, row_number() over (order by g.position) from blog.draft_paragraphs g
          where g.draft_id = d.id and g.position is not null) g
    join blog.comments c on c.paragraph_id = g.id
    cross join lateral (select coalesce(strpos(blog.plain(g.content), c.quote) > 0, false) as found) f;
  end if;
end $function$;
