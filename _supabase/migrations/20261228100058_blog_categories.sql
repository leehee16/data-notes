-- 글의 카테고리를 표 하나로. 이름은 blog.categories의 한 줄에만 두고, 글·공개본·묶음은 번호(category_id)로 가리킨다.
-- 옛 글자 칸(category)은 남긴다. 옛 화면이 아직 읽고 쓰므로 어느 쪽을 고쳐도 두 칸이 같이 바뀐다. 옛 칸을 지울 때 match_category와 drop_left_category도 함께 지운다.

-- ---- 표
create table blog.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name = btrim(name) and name <> ''),
  position integer not null
);
comment on table blog.categories is '글 카테고리. 한 줄 = 카테고리 하나';
comment on column blog.categories.name is '화면에 보이는 이름. 여기만 고치면 모든 글과 공개된 글에 바로 보인다';
comment on column blog.categories.position is '필터와 고르는 목록에서의 순서. 작은 것이 먼저';

create function blog.next_category_position() returns integer language sql stable set search_path to ''
as $$ select coalesce(max(position), 0) + 1 from blog.categories $$;
alter table blog.categories alter column position set default blog.next_category_position();

alter table blog.drafts add column category_id uuid references blog.categories(id);
alter table blog.publications add column category_id uuid references blog.categories(id);
alter table blog.post_group_categories add column category_id uuid references blog.categories(id);
comment on column blog.drafts.category_id is '카테고리 번호(blog.categories.id). 비면 카테고리 없음';
comment on column blog.publications.category_id is '공개한 때의 카테고리 번호(blog.categories.id)';
comment on column blog.post_group_categories.category_id is '카테고리 번호(blog.categories.id). 글의 category_id와 같으면 그 글이 묶음에 든다';
create index drafts_category_id on blog.drafts (category_id);
create index publications_category_id on blog.publications (category_id);
create index post_group_categories_category_id on blog.post_group_categories (category_id);

-- ---- 옮기기: 지금 글이 많은 것부터 순서를 매긴다
insert into blog.categories (name, position)
select name, row_number() over (order by sum(live) desc, name)
from (select category as name, (trashed_at is null)::int as live from blog.drafts
      union all select category, 0 from blog.publications
      union all select category, 0 from blog.post_group_categories) used
where name <> '' group by name;
update blog.drafts d set category_id = c.id from blog.categories c where c.name = d.category;
update blog.publications p set category_id = c.id from blog.categories c where c.name = p.category;
update blog.post_group_categories g set category_id = c.id from blog.categories c where c.name = g.category;
alter table blog.post_group_categories alter column category_id set not null,
  add constraint post_group_categories_group_id_category_id_key unique (group_id, category_id);

-- ---- 이름으로 찾기. 없으면 맨 뒤에 만든다. 에이전트의 write_draft와 옛 화면이 쓴다
create function blog.category_by_name(p_name text) returns uuid language plpgsql security definer set search_path to ''
as $$
declare v_name text := btrim(p_name); v_id uuid;
begin
  if coalesce(v_name, '') = '' then return null; end if;
  insert into blog.categories (name) values (v_name) on conflict (name) do nothing;
  select id into v_id from blog.categories where name = v_name;
  return v_id;
end $$;

-- ---- 옛 칸과 맞추기
create function blog.match_category() returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  -- 글자만 적거나 고쳤으면 옛 화면에서 온 것이라 번호를 찾아 채운다
  if tg_op = 'INSERT' and new.category_id is null
    or tg_op = 'UPDATE' and new.category_id is not distinct from old.category_id and new.category is distinct from old.category then
    new.category_id := blog.category_by_name(new.category);
  end if;
  new.category := coalesce((select c.name from blog.categories c where c.id = new.category_id), '');
  return new;
end $$;
create trigger match_category before insert or update of category, category_id on blog.drafts for each row execute function blog.match_category();
create trigger match_category before insert or update of category, category_id on blog.publications for each row execute function blog.match_category();
create trigger match_category before insert or update of category, category_id on blog.post_group_categories for each row execute function blog.match_category();

-- 옛 화면은 이름을 쓰는 도중에도 저장해 '데이터', '데이터베'가 남을 수 있다. 옛 칸만 고친 저장에서 아무도 안 쓰게 된 이름은 지운다.
create function blog.drop_left_category() returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  delete from blog.categories c where c.id = old.category_id
    and not exists (select 1 from blog.drafts d where d.category_id = c.id)
    and not exists (select 1 from blog.publications p where p.category_id = c.id)
    and not exists (select 1 from blog.post_group_categories g where g.category_id = c.id);
  return null;
end $$;
-- update of category: 고친 칸 목록에 옛 칸이 있을 때만. 새 화면과 write_draft는 category_id만 고친다
create trigger drop_left_category after update of category on blog.drafts for each row
  when (old.category_id is distinct from new.category_id) execute function blog.drop_left_category();

create function blog.copy_category_name() returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  update blog.drafts set category = new.name where category_id = new.id;
  update blog.publications set category = new.name where category_id = new.id;
  update blog.post_group_categories set category = new.name where category_id = new.id;
  return null;
end $$;
create trigger copy_category_name after update of name on blog.categories for each row
  when (old.name is distinct from new.name) execute function blog.copy_category_name();

-- ---- 화면에서 하는 일
create function blog.order_categories(p_ids uuid[]) returns void language sql set search_path to ''
as $$
  update blog.categories c set position = o.n from unnest(p_ids) with ordinality o(id, n) where c.id = o.id;
$$;

-- 지우기(p_into가 비면 글은 카테고리 없음이 된다)와 합치기(p_into로 글과 묶음을 옮긴다)
create function blog.remove_category(p_id uuid, p_into uuid default null) returns void language plpgsql security definer set search_path to ''
as $$
begin
  if (auth.jwt()->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  perform 1 from blog.categories where id in (p_id, p_into) for update;
  if not exists (select 1 from blog.categories where id = p_id) or p_id = p_into
    or p_into is not null and not exists (select 1 from blog.categories where id = p_into) then
    raise exception '카테고리가 없어요.' using errcode = 'PT404';
  end if;
  -- 글을 고친 것이 아니라서 수정한 날이 바뀌지 않고, 휴지통의 글도 옮긴다(track_draft_changes)
  perform set_config('blog.moving_category', 'on', true);
  update blog.drafts set category_id = p_into where category_id = p_id;
  perform set_config('blog.moving_category', '', true);
  update blog.publications set category_id = p_into where category_id = p_id;
  delete from blog.post_group_categories g where g.category_id = p_id
    and (p_into is null or exists (select 1 from blog.post_group_categories x where x.group_id = g.group_id and x.category_id = p_into));
  update blog.post_group_categories set category_id = p_into where category_id = p_id;
  delete from blog.categories where id = p_id;
end $$;

-- ---- 있던 함수와 뷰를 번호로
create or replace function blog.track_draft_changes() returns trigger language plpgsql set search_path to ''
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

  content_changed := (new.title, new.body, new.topics) is distinct from (old.title, old.body, old.topics)
    or new.category_id is distinct from old.category_id and coalesce(pg_catalog.current_setting('blog.moving_category', true), '') <> 'on';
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

create or replace function blog.changed_publications() returns table(draft_id uuid) language sql stable set search_path to 'public', 'pg_temp'
as $$
  select p.draft_id
  from blog.publications p
  join blog.drafts d on d.id = p.draft_id
  where (p.title, p.category_id, p.cover_image_id) is distinct from (d.title, d.category_id, d.cover_image_id)
    or p.paragraphs is distinct from coalesce((
      select array_agg(g.content order by g.position) from blog.draft_paragraphs g
      where g.draft_id = d.id and g.position is not null), '{}')
    -- 지금 글에 없는 문단의 코멘트는 나갈 자리가 없어 세지 않는다.
    or p.comments_public and (
      select array_agg(c.id order by c.id) from blog.comments c join blog.draft_paragraphs g on g.id = c.paragraph_id
      where g.draft_id = d.id and g.position is not null
    ) is distinct from (
      select array_agg(o.comment_id order by o.comment_id) from blog.publication_comments o where o.draft_id = p.draft_id)
$$;

create or replace function blog.write_draft(p_writer text, p_key text, p_title text, p_category text, p_body text, p_topics text[] default '{}', p_revision integer default null)
returns table(id uuid, revision integer) language plpgsql set search_path to 'public', 'extensions'
as $$
declare v uuid := uuid_generate_v5(uuid_ns_url(), 'hojinlee.com/notes/' || p_writer || '/' || p_key); d blog.drafts; v_category uuid := blog.category_by_name(p_category);
begin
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

create or replace function blog.set_public(p_draft uuid, p_revision integer, p_show text) returns void
language plpgsql security definer set search_path to 'public', 'extensions', 'pg_temp'
as $$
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
    insert into blog.publication_comments (comment_id, draft_id, n, quote, before_text, after_text, content, created_at, writer)
    select c.id, d.id, row_number, case when f.found then c.quote end,
      case when f.found then c.before_text else '' end, case when f.found then c.after_text else '' end, c.content, c.created_at, c.writer
    from (select g.id, g.content, row_number() over (order by g.position) from blog.draft_paragraphs g
          where g.draft_id = d.id and g.position is not null) g
    join blog.comments c on c.paragraph_id = g.id
    cross join lateral (select coalesce(strpos(blog.plain(g.content), c.quote) > 0, false) as found) f;
  end if;
end $$;

create or replace view blog.post_group_posts with (security_invoker = true) as
select group_id, draft_id from (
  select distinct on (d.group_id, d.draft_id) d.group_id, d.draft_id, d.included
  from blog.post_group_decisions d
  order by d.group_id, d.draft_id, (d.writer = 'hojin') desc, d.decided_at desc
) decided where included
union all
select c.group_id, d.id
from blog.post_group_categories c
join blog.post_groups g on g.id = c.group_id
join public.blog_writers w on w.key = g.writer
join blog.drafts d on d.category_id = c.category_id and d.author_id = w.author_id
where not exists (select 1 from blog.post_group_decisions x where x.group_id = c.group_id and x.draft_id = d.id);

-- ---- 권한
alter table blog.categories enable row level security;
revoke all on blog.categories from public, anon, authenticated;
grant all on blog.categories to service_role;
grant select on blog.categories to anon, authenticated;
grant insert (name), update (name, position) on blog.categories to authenticated;
grant insert (category_id), update (category_id) on blog.drafts to authenticated;
grant insert (category_id) on blog.post_group_categories to authenticated;
create policy owner_admin_all on blog.categories to authenticated
  using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb) with check ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);
create policy workspace_reader on blog.categories for select to authenticated using ((select public.readable_workspace('editor')) is not null);
create policy published_read on blog.categories for select to anon, authenticated using (exists (select 1 from blog.publications p where p.category_id = categories.id));

revoke all on function blog.next_category_position(), blog.category_by_name(text), blog.match_category(), blog.drop_left_category(), blog.copy_category_name(), blog.order_categories(uuid[]), blog.remove_category(uuid, uuid) from public, anon, authenticated;
grant execute on function blog.next_category_position(), blog.category_by_name(text) to service_role;
grant execute on function blog.next_category_position(), blog.order_categories(uuid[]), blog.remove_category(uuid, uuid) to authenticated;
notify pgrst, 'reload schema';
