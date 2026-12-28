-- 묶음이 저절로 받는 주제. 글의 주제(blog.drafts.category)가 같으면 그 묶음에 들고, 직접 넣거나 뺀 것이 늘 앞선다.
create table blog.post_group_categories (
  group_id uuid not null references blog.post_groups(id) on delete cascade,
  category text not null check (category = btrim(category) and category <> ''),
  writer text not null default blog.login_writer() references public.blog_writers(key) on update cascade,
  primary key (group_id, category)
);
create index post_group_categories_category on blog.post_group_categories (category);
comment on table blog.post_group_categories is '묶음이 저절로 받는 주제. 한 줄 = 묶음 하나가 저절로 받는 주제 하나';
comment on column blog.post_group_categories.group_id is '글묶음 번호(blog.post_groups.id)';
comment on column blog.post_group_categories.category is '주제. 글의 주제(blog.drafts.category)와 글자까지 같으면 그 글이 묶음에 든다';
comment on column blog.post_group_categories.writer is '이 주제를 고른 이(blog_writers.key)';

alter table blog.post_group_categories enable row level security;
revoke all on blog.post_group_categories from anon, authenticated;
grant all on blog.post_group_categories to service_role;
grant select, delete on blog.post_group_categories to authenticated;
grant insert (group_id, category) on blog.post_group_categories to authenticated;

create policy owner_admin_all on blog.post_group_categories to authenticated
  using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb and exists (select 1 from blog.post_groups g join public.blog_writers w on w.key = g.writer where g.id = group_id and w.author_id = (select auth.uid())))
  with check ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb and writer = (select blog.login_writer()) and exists (select 1 from blog.post_groups g join public.blog_writers w on w.key = g.writer where g.id = group_id and w.author_id = (select auth.uid())));
create policy workspace_reader on blog.post_group_categories for select to authenticated
  using (exists (select 1 from blog.post_groups g join public.blog_writers w on w.key = g.writer where g.id = group_id and w.author_id = (select public.readable_workspace('editor'))));

-- 직접 정한 줄이 하나라도 있는 글은 그 줄을 따르고, 없는 글만 주제로 든다. 주제를 고르지 않은 묶음은 전과 같다.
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
join blog.drafts d on d.category = c.category and d.author_id = w.author_id
where not exists (select 1 from blog.post_group_decisions x where x.group_id = c.group_id and x.draft_id = d.id);
comment on view blog.post_group_posts is '묶음에 든 글. 한 줄 = 묶음 하나에 든 글 하나. hojin이 정한 것 > 에이전트가 가장 나중에 정한 것 > 묶음이 받는 주제(post_group_categories) 순서로 따른다';
