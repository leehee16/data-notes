-- 글 표 여덟 개를 blog 스키마로 옮긴다. 칸은 그대로다. 글쓴이(blog_writers)와 이미지(images)는 여러 기능이 같이 써서 public에 둔다.
-- 옛 이름은 public에 뷰와 함수로 남긴다. 새 이름을 읽는 사이트가 운영에 나간 뒤 지운다.
set local lock_timeout = '3s';

alter table public.blog_drafts set schema blog;
alter table blog.blog_drafts rename to drafts;
alter table public.blog_draft_paragraphs set schema blog;
alter table blog.blog_draft_paragraphs rename to draft_paragraphs;
alter table public.blog_comments set schema blog;
alter table blog.blog_comments rename to comments;
alter table public.blog_post_groups set schema blog;
alter table blog.blog_post_groups rename to post_groups;
alter table public.blog_post_group_decisions set schema blog;
alter table blog.blog_post_group_decisions rename to post_group_decisions;
alter table public.blog_publications set schema blog;
alter table blog.blog_publications rename to publications;
alter table public.blog_publication_comments set schema blog;
alter table blog.blog_publication_comments rename to publication_comments;
alter table public.blog_publication_images set schema blog;
alter table blog.blog_publication_images rename to publication_images;
alter view public.blog_post_group_posts set schema blog;
alter view blog.blog_post_group_posts rename to post_group_posts;
comment on table blog.drafts is '글 하나가 한 줄. trashed_at이 있으면 휴지통';
comment on table blog.draft_paragraphs is '글의 문단 하나가 한 줄. 트리거 sync_paragraphs가 채우므로 직접 고치지 않음';
comment on table blog.comments is '문단에 남긴 코멘트 하나가 한 줄';
comment on table blog.publications is '공개한 글. 공개한 순간의 제목과 문단을 담는다';
comment on table blog.publication_comments is '공개한 글에 같이 보이는 코멘트. n은 문단 순서';

-- 글 화면이 이름과 이미지를 이어 읽는 자리
create view blog.writers with (security_invoker = true) as select key, name from public.blog_writers;
create view blog.images with (security_invoker = true) as select id, file_path, small_path, file_type, width, height from public.images;
grant select on blog.writers, blog.images to anon, authenticated, service_role;
comment on view blog.writers is '글쓴이의 key와 이름. 표는 public.blog_writers';
comment on view blog.images is '글 화면이 이어 읽는 이미지. 표는 public.images';

-- 옛 이름. 부른 사람의 권한으로 읽고 쓴다
create view public.blog_drafts with (security_invoker = true) as select * from blog.drafts;
revoke all on public.blog_drafts from anon, authenticated, service_role;
grant all on public.blog_drafts to service_role;
grant select on public.blog_drafts to authenticated;
grant insert (id, title, category, body, topics) on public.blog_drafts to authenticated;
grant update (title, category, body, revision, topics, trashed_at) on public.blog_drafts to authenticated;
comment on view public.blog_drafts is 'blog.drafts의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

create view public.blog_draft_paragraphs with (security_invoker = true) as select * from blog.draft_paragraphs;
revoke all on public.blog_draft_paragraphs from anon, authenticated, service_role;
grant all on public.blog_draft_paragraphs to service_role;
grant select on public.blog_draft_paragraphs to authenticated;
comment on view public.blog_draft_paragraphs is 'blog.draft_paragraphs의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

create view public.blog_comments with (security_invoker = true) as select * from blog.comments;
revoke all on public.blog_comments from anon, authenticated, service_role;
grant all on public.blog_comments to service_role;
grant select on public.blog_comments to authenticated;
grant insert (paragraph_id, quote, before_text, after_text, content) on public.blog_comments to authenticated;
comment on view public.blog_comments is 'blog.comments의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

create view public.blog_post_groups with (security_invoker = true) as select * from blog.post_groups;
revoke all on public.blog_post_groups from anon, authenticated, service_role;
grant all on public.blog_post_groups to service_role;
grant select on public.blog_post_groups to authenticated;
grant insert (type, name) on public.blog_post_groups to authenticated;
grant update (name, name_writer, trashed_at) on public.blog_post_groups to authenticated;
comment on view public.blog_post_groups is 'blog.post_groups의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

create view public.blog_post_group_decisions with (security_invoker = true) as select * from blog.post_group_decisions;
revoke all on public.blog_post_group_decisions from anon, authenticated, service_role;
grant all on public.blog_post_group_decisions to service_role;
grant select on public.blog_post_group_decisions to authenticated;
grant insert (group_id, draft_id, included, decided_at) on public.blog_post_group_decisions to authenticated;
grant update (group_id, draft_id, included, decided_at) on public.blog_post_group_decisions to authenticated;
comment on view public.blog_post_group_decisions is 'blog.post_group_decisions의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

create view public.blog_publications with (security_invoker = true) as select * from blog.publications;
revoke all on public.blog_publications from anon, authenticated, service_role;
grant all on public.blog_publications to service_role;
grant select on public.blog_publications to anon;
grant select on public.blog_publications to authenticated;
comment on view public.blog_publications is 'blog.publications의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

create view public.blog_publication_comments with (security_invoker = true) as select * from blog.publication_comments;
revoke all on public.blog_publication_comments from anon, authenticated, service_role;
grant all on public.blog_publication_comments to service_role;
grant select on public.blog_publication_comments to anon;
grant select on public.blog_publication_comments to authenticated;
comment on view public.blog_publication_comments is 'blog.publication_comments의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

create view public.blog_publication_images with (security_invoker = true) as select * from blog.publication_images;
revoke all on public.blog_publication_images from anon, authenticated, service_role;
grant all on public.blog_publication_images to service_role;
grant select on public.blog_publication_images to authenticated;
grant select on public.blog_publication_images to anon;
comment on view public.blog_publication_images is 'blog.publication_images의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

create view public.blog_post_group_posts with (security_invoker = true) as select * from blog.post_group_posts;
revoke all on public.blog_post_group_posts from anon, authenticated, service_role;
grant all on public.blog_post_group_posts to service_role;
grant select on public.blog_post_group_posts to authenticated;
comment on view public.blog_post_group_posts is 'blog.post_group_posts의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';

-- 함수: blog로 옮긴다. 권한은 따라간다
alter function public.blog_set_public(uuid, integer, text) set schema blog;
alter function blog.blog_set_public(uuid, integer, text) rename to set_public;
alter function public.blog_public_groups() set schema blog;
alter function blog.blog_public_groups() rename to public_groups;
alter function public.blog_changed_publications() set schema blog;
alter function blog.blog_changed_publications() rename to changed_publications;
alter function public.blog_write_draft(text, text, text, text, text, text[], integer) set schema blog;
alter function blog.blog_write_draft(text, text, text, text, text, text[], integer) rename to write_draft;
alter function public.blog_add_image(text, text) set schema blog;
alter function blog.blog_add_image(text, text) rename to add_image;
alter function public.blog_plain(text) set schema blog;
alter function blog.blog_plain(text) rename to plain;
alter function public.blog_block_name(text) set schema blog;
alter function blog.blog_block_name(text) rename to block_name;
alter function public.blog_context_score(text, text, text) set schema blog;
alter function blog.blog_context_score(text, text, text) rename to context_score;
alter function public.blog_quote_position(text, text, text, text) set schema blog;
alter function blog.blog_quote_position(text, text, text, text) rename to quote_position;
alter function public.blog_split_paragraphs(text) set schema blog;
alter function blog.blog_split_paragraphs(text) rename to split_paragraphs;
alter function public.blog_draft_is_kept(uuid) set schema blog;
alter function blog.blog_draft_is_kept(uuid) rename to draft_is_kept;
alter function public.blog_login_writer() set schema blog;
alter function blog.blog_login_writer() rename to login_writer;
alter function public.blog_login_author() set schema blog;
alter function blog.blog_login_author() rename to login_author;
alter function public.blog_sync_paragraphs() set schema blog;
alter function blog.blog_sync_paragraphs() rename to sync_paragraphs;
alter function public.blog_sync_publication_images() set schema blog;
alter function blog.blog_sync_publication_images() rename to sync_publication_images;
alter function public.track_blog_draft_changes() set schema blog;
alter function blog.track_blog_draft_changes() rename to track_draft_changes;
alter function public.validate_blog_draft_insert_tags() set schema blog;
alter function blog.validate_blog_draft_insert_tags() rename to validate_draft_insert_tags;
-- 본문에 적힌 표와 함수 이름을 바꾼다
do $$ declare f regprocedure; d text; p text[]; begin
  foreach f in array array[
    'blog.set_public(uuid, integer, text)',
    'blog.public_groups()',
    'blog.changed_publications()',
    'blog.write_draft(text, text, text, text, text, text[], integer)',
    'blog.draft_is_kept(uuid)',
    'blog.sync_paragraphs()',
    'blog.sync_publication_images()']::regprocedure[] loop
    d := pg_get_functiondef(f);
    foreach p slice 1 in array array[
    ['blog_drafts','drafts'], ['blog_draft_paragraphs','draft_paragraphs'], ['blog_comments','comments'],
    ['blog_post_groups','post_groups'], ['blog_post_group_decisions','post_group_decisions'], ['blog_publications','publications'],
    ['blog_publication_comments','publication_comments'], ['blog_publication_images','publication_images'], ['blog_post_group_posts','post_group_posts'],
    ['blog_set_public','set_public'], ['blog_public_groups','public_groups'], ['blog_changed_publications','changed_publications'],
    ['blog_write_draft','write_draft'], ['blog_add_image','add_image'], ['blog_plain','plain'],
    ['blog_block_name','block_name'], ['blog_context_score','context_score'], ['blog_quote_position','quote_position'],
    ['blog_split_paragraphs','split_paragraphs'], ['blog_draft_is_kept','draft_is_kept'], ['blog_login_writer','login_writer'],
    ['blog_login_author','login_author'], ['blog_sync_paragraphs','sync_paragraphs'], ['blog_sync_publication_images','sync_publication_images'],
    ['track_blog_draft_changes','track_draft_changes'], ['validate_blog_draft_insert_tags','validate_draft_insert_tags']] loop
      d := regexp_replace(d, '(public\.)?\m' || p[1] || '\M', 'blog.' || p[2], 'g');
    end loop;
    execute d;
  end loop;
end $$;
-- 옛 이름은 새 함수를 부르기만 한다. 사이트와 에이전트가 부르는 여섯 개만 남긴다
create function public.blog_set_public(p_draft uuid, p_revision integer, p_show text)
 returns void language sql set search_path to '' as $$ select blog.set_public(p_draft, p_revision, p_show) $$;
revoke all on function public.blog_set_public(uuid, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.blog_set_public(uuid, integer, text) to authenticated, service_role;
create function public.blog_public_groups()
 returns TABLE(id uuid, type text, name text, posts uuid[]) language sql stable set search_path to '' as $$ select * from blog.public_groups() $$;
revoke all on function public.blog_public_groups() from public, anon, authenticated, service_role;
grant execute on function public.blog_public_groups() to anon, authenticated, service_role;
create function public.blog_changed_publications()
 returns TABLE(draft_id uuid) language sql stable set search_path to '' as $$ select * from blog.changed_publications() $$;
revoke all on function public.blog_changed_publications() from public, anon, authenticated, service_role;
grant execute on function public.blog_changed_publications() to authenticated, service_role;
create function public.blog_write_draft(p_writer text, p_key text, p_title text, p_category text, p_body text, p_topics text[] DEFAULT '{}'::text[], p_revision integer DEFAULT NULL::integer)
 returns TABLE(id uuid, revision integer) language sql set search_path to '' as $$ select * from blog.write_draft(p_writer, p_key, p_title, p_category, p_body, p_topics, p_revision) $$;
revoke all on function public.blog_write_draft(text, text, text, text, text, text[], integer) from public, anon, authenticated, service_role;
grant execute on function public.blog_write_draft(text, text, text, text, text, text[], integer) to service_role;
create function public.blog_add_image(p_writer text, p_source text)
 returns uuid language sql set search_path to '' as $$ select blog.add_image(p_writer, p_source) $$;
revoke all on function public.blog_add_image(text, text) from public, anon, authenticated, service_role;
grant execute on function public.blog_add_image(text, text) to service_role;
create function public.blog_plain(p_content text)
 returns text language sql set search_path to '' as $$ select blog.plain(p_content) $$;
revoke all on function public.blog_plain(text) from public, anon, authenticated, service_role;
grant execute on function public.blog_plain(text) to service_role;

notify pgrst, 'reload schema';
