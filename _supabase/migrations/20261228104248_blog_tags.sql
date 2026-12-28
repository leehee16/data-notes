-- 글의 태그를 표로. 이름은 blog.tags의 한 줄에, 어느 글에 붙었는지는 blog.draft_tags에 둔다.
-- 글은 지금처럼 이름 목록(drafts.topics)으로 저장하고, 저장할 때마다 두 표가 따라 바뀐다(한 번의 저장으로 글과 태그가 같이 들어가고 write_draft도 그대로 쓴다).
-- 태그는 글에 쓰면 생기고, 모든 글에서 빠지면 없어진다.

-- 대소문자와 전각 차이만 있으면 같은 태그다(admin/search.js의 normalizeSearch와 같은 셈)
create function blog.tag_key(p_name text) returns text language sql immutable strict set search_path to ''
as $$ select lower(btrim(normalize(p_name, nfkc))) $$;

-- ---- 표
create table blog.tags (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 40)
);
create unique index tags_name_key on blog.tags (blog.tag_key(name));
comment on table blog.tags is '글 태그. 한 줄 = 태그 하나. 글에 쓰면 생기고 모든 글에서 빠지면 없어진다';
comment on column blog.tags.name is '화면에 보이는 이름. 여기를 고치면 그 태그가 붙은 글이 모두 바뀐다. 대소문자만 다른 이름은 같은 태그다';

create table blog.draft_tags (
  draft_id uuid not null references blog.drafts(id) on delete cascade,
  tag_id uuid not null references blog.tags(id) on delete cascade,
  primary key (draft_id, tag_id)
);
create index draft_tags_tag_id on blog.draft_tags (tag_id);
comment on table blog.draft_tags is '글에 붙은 태그. 한 줄 = 글 하나에 붙은 태그 하나. drafts.topics를 저장하면 따라 바뀐다';
comment on column blog.draft_tags.draft_id is '글 번호(blog.drafts.id)';
comment on column blog.draft_tags.tag_id is '태그 번호(blog.tags.id)';
comment on column blog.drafts.topics is '글에 적은 태그 이름, 적은 순서대로. 저장하면 blog.tags와 blog.draft_tags가 따라 바뀐다';

-- ---- 글을 저장하면 태그도
create function blog.link_tags() returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  insert into blog.tags (name) select btrim(t) from unnest(new.topics) t on conflict do nothing;
  delete from blog.draft_tags x using blog.tags g
    where x.draft_id = new.id and g.id = x.tag_id and blog.tag_key(g.name) not in (select blog.tag_key(t) from unnest(new.topics) t);
  insert into blog.draft_tags (draft_id, tag_id)
    select new.id, g.id from blog.tags g where blog.tag_key(g.name) in (select blog.tag_key(t) from unnest(new.topics) t)
    on conflict do nothing;
  return null;
end $$;

create function blog.drop_left_tag() returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  delete from blog.tags g where g.id = old.tag_id and not exists (select 1 from blog.draft_tags x where x.tag_id = g.id);
  return null;
end $$;
create trigger drop_left_tag after delete on blog.draft_tags for each row execute function blog.drop_left_tag();

-- ---- 옮기기
insert into blog.tags (name)
  select distinct on (blog.tag_key(t)) btrim(t) from blog.drafts d, unnest(d.topics) t order by blog.tag_key(t), d.created_at;
insert into blog.draft_tags (draft_id, tag_id)
  select distinct d.id, g.id from blog.drafts d, unnest(d.topics) t join blog.tags g on blog.tag_key(g.name) = blog.tag_key(t);

create trigger link_tags after insert on blog.drafts for each row when (new.topics <> '{}') execute function blog.link_tags();
create trigger link_new_tags after update of topics on blog.drafts for each row when (new.topics is distinct from old.topics) execute function blog.link_tags();

-- ---- 화면에서 하는 일. 글을 고친 것이 아니라서 수정한 날과 판이 바뀌지 않고, 휴지통의 글도 바뀐다(track_draft_changes)
-- 태그가 붙은 글의 이름 목록에서 p_old를 p_new로 바꾼다. p_new가 비면 뺀다. 이미 p_new가 있던 글에는 한 번만 남는다
create function blog.replace_tag_name(p_tag uuid, p_old text, p_new text) returns void language plpgsql security definer set search_path to ''
as $$
begin
  perform set_config('blog.moving_category', 'on', true);
  update blog.drafts d set topics = array(
      select r.name from (
        select distinct on (blog.tag_key(m.name)) m.name, m.n
        from (select case when blog.tag_key(t) = blog.tag_key(p_old) then p_new else t end as name, n from unnest(d.topics) with ordinality u(t, n)) m
        where m.name is not null
        order by blog.tag_key(m.name), m.n) r
      order by r.n)
    where d.id in (select x.draft_id from blog.draft_tags x where x.tag_id = p_tag);
  perform set_config('blog.moving_category', '', true);
end $$;

create function blog.copy_tag_name() returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  perform blog.replace_tag_name(new.id, old.name, new.name);
  return null;
end $$;
create trigger copy_tag_name after update of name on blog.tags for each row
  when (old.name is distinct from new.name) execute function blog.copy_tag_name();

-- 지우기(p_into가 비면 글에서 태그만 빠진다)와 합치기(p_into로 바꾼다)
create function blog.remove_tag(p_id uuid, p_into uuid default null) returns void language plpgsql security definer set search_path to ''
as $$
declare v_name text; v_into text;
begin
  if (auth.jwt()->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  perform 1 from blog.tags where id in (p_id, p_into) for update;
  select name into v_name from blog.tags where id = p_id;
  select name into v_into from blog.tags where id = p_into;
  if v_name is null or p_id = p_into or p_into is not null and v_into is null then
    raise exception '태그가 없어요.' using errcode = 'PT404';
  end if;
  perform blog.replace_tag_name(p_id, v_name, v_into);
  delete from blog.tags where id = p_id;
end $$;

-- ---- 태그 이름만 옮길 때도 글을 고친 것으로 세지 않는다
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

  -- blog.moving_category: 카테고리·태그 관리 창에서 이름만 옮기는 중
  content_changed := (new.title, new.body) is distinct from (old.title, old.body)
    or (new.category_id, new.topics) is distinct from (old.category_id, old.topics) and coalesce(pg_catalog.current_setting('blog.moving_category', true), '') <> 'on';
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

-- ---- 권한
alter table blog.tags enable row level security;
alter table blog.draft_tags enable row level security;
revoke all on blog.tags, blog.draft_tags from public, anon, authenticated;
grant all on blog.tags, blog.draft_tags to service_role;
grant select on blog.tags, blog.draft_tags to authenticated;
grant update (name) on blog.tags to authenticated;
create policy owner_admin_read on blog.tags for select to authenticated using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);
create policy owner_admin_update on blog.tags for update to authenticated
  using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb) with check ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);
create policy workspace_reader on blog.tags for select to authenticated using ((select public.readable_workspace('editor')) is not null);
create policy owner_admin_read on blog.draft_tags for select to authenticated using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);
create policy workspace_reader on blog.draft_tags for select to authenticated using ((select public.readable_workspace('editor')) is not null);

revoke all on function blog.tag_key(text), blog.link_tags(), blog.drop_left_tag(), blog.replace_tag_name(uuid, text, text), blog.copy_tag_name(), blog.remove_tag(uuid, uuid) from public, anon, authenticated;
grant execute on function blog.tag_key(text) to authenticated, service_role;
grant execute on function blog.remove_tag(uuid, uuid) to authenticated;
notify pgrst, 'reload schema';
