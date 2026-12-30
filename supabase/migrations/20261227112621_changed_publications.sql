-- 공개한 뒤에 초안이 달라진 글. 글 목록과 읽기 화면의 '바뀜', 공개 팝업이 같이 쓴다.
create function public.blog_changed_publications() returns table (draft_id uuid)
language sql stable security invoker set search_path to 'public', 'pg_temp' as $$
  select p.draft_id
  from blog_publications p
  join blog_drafts d on d.id = p.draft_id
  where (p.title, p.category, p.cover_image_id) is distinct from (d.title, d.category, d.cover_image_id)
    or p.paragraphs is distinct from coalesce((
      select array_agg(g.content order by g.position) from blog_draft_paragraphs g
      where g.draft_id = d.id and g.position is not null), '{}')
    -- 지금 글에 없는 문단의 코멘트는 나갈 자리가 없어 세지 않는다.
    or p.comments_public and (
      select array_agg(c.id order by c.id) from blog_comments c join blog_draft_paragraphs g on g.id = c.paragraph_id
      where g.draft_id = d.id and g.position is not null
    ) is distinct from (
      select array_agg(o.comment_id order by o.comment_id) from blog_publication_comments o where o.draft_id = p.draft_id)
$$;
comment on function public.blog_changed_publications() is '공개한 뒤에 제목, 주제, 표지, 본문이나 같이 공개한 코멘트가 달라진 글의 번호. 한 줄 = 글 하나';
revoke all on function public.blog_changed_publications() from public, anon;
grant execute on function public.blog_changed_publications() to authenticated;
