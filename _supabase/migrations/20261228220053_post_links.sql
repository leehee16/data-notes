-- 글 링크: 본문의 [[글 번호 제목]]. 번호로 잇고, 안의 제목은 글자로 읽을 때 쓰는 것이다. 규칙은 화면의 post-link.js와 같다.
create view blog.draft_links with (security_invoker = true) as
select distinct d.id as from_draft_id, m[1]::uuid as to_draft_id
from blog.drafts d
cross join lateral regexp_matches(d.body, '\[\[([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}) [^][\n]+\]\]', 'g') m
where d.trashed_at is null and m[1]::uuid <> d.id;
comment on view blog.draft_links is '한 줄 = 한 글이 다른 글을 이은 것 하나. 본문에서 바로 읽으므로 따로 고치지 않는다';
comment on column blog.draft_links.from_draft_id is '이은 글';
comment on column blog.draft_links.to_draft_id is '이어진 글. 휴지통에 있을 수 있다';
revoke all on blog.draft_links from public, anon, authenticated, service_role;
grant select on blog.draft_links to authenticated, service_role;

-- 제목만 적은 [[제목]]에 글 번호를 채운다. 그 제목의 글이 딱 하나일 때만 채우고, 나머지는 적은 그대로 둔다.
create function blog.link_titles(p_body text) returns text
language plpgsql stable set search_path to '' as $$
declare v_name text; v_id uuid;
begin
  for v_name in select distinct m[1] from regexp_matches(p_body, '\[\[([^][\n]+)\]\]', 'g') m
                where m[1] !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12} ' loop
    select (array_agg(d.id))[1] into v_id from blog.drafts d
     where d.trashed_at is null and btrim(d.title) = btrim(v_name) having count(*) = 1;
    if v_id is not null then
      p_body := replace(p_body, '[[' || v_name || ']]', '[[' || v_id || ' ' || btrim(regexp_replace(v_name, '[|\s]+', ' ', 'g')) || ']]');
    end if;
  end loop;
  return p_body;
end $$;
comment on function blog.link_titles(text) is '본문의 [[제목]]을 글 링크 [[글 번호 제목]]으로 바꾼다. 같은 제목의 글이 딱 하나일 때만';
revoke all on function blog.link_titles(text) from public, anon;
grant execute on function blog.link_titles(text) to authenticated, service_role;

-- 화면에 보이는 글자: 글 링크는 제목만. 화면의 plain(comment-logic.js)과 같은 규칙
create or replace function blog.plain(p_content text) returns text
language sql immutable set search_path to '' as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    regexp_replace(p_content, '\[\[[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12} ([^][\n]+)\]\]', '\1', 'g'),
    '\[([^][]*)\]\([^()\s]*\)', '\1', 'g'), '==([^=`\s]|[^=`\s][^=`\n]*[^=`\s])==', '\1', 'g'), '(\*\*|~~|`)', '', 'g'),
    '\*(\S|\S[^*\n]*\S)\*', '\1', 'g'), '^(#{1,6}|>|[-*+]|\d+\.)\s+', '', 'gn')
$$;

-- 에이전트가 SQL로 쓰는 글도 제목만 적으면 이어진다
create or replace function blog.write_draft(p_writer text, p_key text, p_title text, p_category text, p_body text, p_topics text[] default '{}'::text[], p_revision integer default null::integer)
returns table(id uuid, revision integer)
language plpgsql set search_path to 'public', 'extensions' as $$
declare v uuid := uuid_generate_v5(uuid_ns_url(), 'hojinlee.com/notes/' || p_writer || '/' || p_key); d blog.drafts; v_category uuid := blog.category_by_name(p_category);
begin
  p_body := blog.link_titles(p_body);
  if p_revision is null then
    insert into blog.drafts(id, author_id, writer, title, category_id, body, topics)
      select v, w.author_id, w.key, p_title, v_category, p_body, p_topics from blog_writers w where w.key = p_writer
      on conflict do nothing;
    select * into d from blog.drafts x where x.id = v;
    if not found then raise exception '모르는 글쓴이: %', p_writer; end if;
    if (d.title, d.category_id, d.body, d.topics) is distinct from (p_title, v_category, p_body, p_topics) then
      raise exception '이미 있는 글이에요. 지금 revision(%)을 넣어 고쳐 주세요.', d.revision;
    end if;
  else
    update blog.drafts x set title = p_title, category_id = v_category, body = p_body, topics = p_topics
     where x.id = v and x.revision = p_revision;
    if not found then raise exception '그 사이에 글이 바뀌었어요. 다시 읽고 고쳐 주세요.'; end if;
  end if;
  return query select x.id, x.revision from blog.drafts x where x.id = v;
end $$;
