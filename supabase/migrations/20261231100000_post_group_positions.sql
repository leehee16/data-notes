-- 묶음 안 글의 차례. 줄이 없는 글(새로 넣었거나 카테고리로 저절로 든 글)은 맨 뒤에 먼저 쓴 순서로 놓인다.
create table blog.post_group_positions (
  group_id uuid not null references blog.post_groups(id) on delete cascade,
  draft_id uuid not null references blog.drafts(id) on delete cascade,
  position integer not null check (position > 0),
  primary key (group_id, draft_id)
);
create index post_group_positions_draft_id on blog.post_group_positions (draft_id);
comment on table blog.post_group_positions is '묶음 안 글의 자리. 한 줄 = 묶음 하나에 든 글 하나의 자리';
comment on column blog.post_group_positions.group_id is '글묶음 번호(blog.post_groups.id)';
comment on column blog.post_group_positions.draft_id is '글 번호(blog.drafts.id)';
comment on column blog.post_group_positions.position is '묶음 안의 자리. 작은 것부터';

alter table blog.post_group_positions enable row level security;
revoke all on blog.post_group_positions from public, anon, authenticated;
grant all on blog.post_group_positions to service_role;
grant select on blog.post_group_positions to authenticated;
grant insert (group_id, draft_id, position) on blog.post_group_positions to authenticated;
grant update (group_id, draft_id, position) on blog.post_group_positions to authenticated;

create policy owner_admin_all on blog.post_group_positions to authenticated
  using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb and exists (select 1 from blog.post_groups g join public.account w on w.key = g.writer where g.id = group_id and w.author_id = (select auth.uid())))
  with check ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb and exists (select 1 from blog.post_groups g join public.account w on w.key = g.writer where g.id = group_id and w.author_id = (select auth.uid())) and exists (select 1 from blog.drafts d where d.id = draft_id and d.author_id = (select auth.uid())));
create policy workspace_reader on blog.post_group_positions for select to authenticated
  using (exists (select 1 from blog.post_groups g join public.account w on w.key = g.writer where g.id = group_id and w.author_id = (select public.readable_workspace('editor'))));

-- 홈의 묶음 팝업도 같은 차례를 따른다.
create or replace function blog.public_groups() returns table (id uuid, type text, name text, posts uuid[])
language sql stable security definer set search_path to '' as $$
  select g.id, g.type, g.name, array_agg(d.id order by o.position nulls last, d.created_at, d.id)
  from blog.post_groups g
  join blog.post_group_posts m on m.group_id = g.id
  join blog.publications p on p.draft_id = m.draft_id
  join blog.drafts d on d.id = m.draft_id and d.trashed_at is null
  left join blog.post_group_positions o on o.group_id = g.id and o.draft_id = d.id
  where g.trashed_at is null
  group by g.id
$$;
comment on function blog.public_groups() is '홈에 보이는 글묶음: 공개된 글이 하나라도 든 묶음과 그 글들(묶음에 정한 차례, 안 정한 글은 쓴 차례로 뒤에)';
