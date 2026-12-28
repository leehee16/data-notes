-- 대시보드의 '수신함': 저절로 들어왔고 아직 열지 않은 것. 글만 적던 blog.draft_views를 종류를 가리지 않는 표로 바꾼다.
create table blog.inbox_views (
  kind text not null check (kind in ('post', 'order')),
  item_id text not null,
  viewed_at timestamptz not null default now(),
  primary key (kind, item_id)
);
comment on table blog.inbox_views is '작업공간 주인이 수신함의 것을 처음 연 때. 한 줄 = 글이나 주문 하나. 줄이 없으면 아직 안 연 것';
comment on column blog.inbox_views.kind is '종류. post(글), order(산 물건의 주문)';
comment on column blog.inbox_views.item_id is '번호. post는 blog.drafts.id, order는 hojin-dw의 silver.orders.order_id';
comment on column blog.inbox_views.viewed_at is '처음 연 때. 나중에 바뀌어도 그대로 둔다';

alter table blog.inbox_views enable row level security;
revoke all on blog.inbox_views from anon, authenticated;
grant all on blog.inbox_views to service_role;
grant select on blog.inbox_views to authenticated;
grant insert (kind, item_id) on blog.inbox_views to authenticated;

create policy owner_admin_read on blog.inbox_views for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);
create policy owner_admin_insert on blog.inbox_views for insert to authenticated
  with check ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);
create policy workspace_reader on blog.inbox_views for select to authenticated
  using (kind = 'post' and (select public.readable_workspace('editor')) is not null);

insert into blog.inbox_views (kind, item_id, viewed_at) select 'post', draft_id::text, viewed_at from blog.draft_views;

create view blog.inbox_posts with (security_invoker = true) as
  select d.id, d.author_id, d.title, d.created_at, w.name as writer_name
  from blog.drafts d left join blog.writers w on w.key = d.writer
  where d.writer <> 'hojin' and d.trashed_at is null
    and not exists (select 1 from blog.inbox_views v where v.kind = 'post' and v.item_id = d.id::text);
comment on view blog.inbox_posts is '수신함에 보일 글. 한 줄 = 호진이 쓰지 않았고 아직 열지 않은 글 하나';
revoke all on blog.inbox_posts from anon, authenticated;
grant select on blog.inbox_posts to authenticated, service_role;
