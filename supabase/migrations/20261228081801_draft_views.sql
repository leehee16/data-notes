-- 대시보드의 '새로 온 것': 호진이 쓰지 않았고 아직 열지 않은 글. 열었는지를 여기에 적는다.
create table blog.draft_views (
  draft_id uuid primary key references blog.drafts(id) on delete cascade,
  viewed_at timestamptz not null default now()
);
comment on table blog.draft_views is '작업공간 주인이 글을 처음 연 때. 한 줄 = 글 하나. 줄이 없으면 아직 안 연 글';
comment on column blog.draft_views.draft_id is '글 번호(blog.drafts.id)';
comment on column blog.draft_views.viewed_at is '처음 연 때. 글이 나중에 바뀌어도 그대로 둔다';

alter table blog.draft_views enable row level security;
revoke all on blog.draft_views from anon, authenticated;
grant all on blog.draft_views to service_role;
grant select on blog.draft_views to authenticated;
grant insert (draft_id) on blog.draft_views to authenticated;

create policy owner_admin_read on blog.draft_views for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb and exists (select 1 from blog.drafts d where d.id = draft_id and d.author_id = (select auth.uid())));
create policy owner_admin_insert on blog.draft_views for insert to authenticated
  with check ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb and exists (select 1 from blog.drafts d where d.id = draft_id and d.author_id = (select auth.uid())));
create policy workspace_reader on blog.draft_views for select to authenticated
  using (exists (select 1 from blog.drafts d where d.id = draft_id and d.author_id = (select public.readable_workspace('editor'))));

-- 이 표가 생기기 전 날까지 들어온 글은 본 것으로 두고 시작한다.
insert into blog.draft_views (draft_id)
select id from blog.drafts where writer <> 'hojin' and created_at < '2026-12-28 00:00+09';
