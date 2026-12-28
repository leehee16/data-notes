-- 수신함의 '보관됨': 열었던 것을 다시 보고 수신함으로 되돌린다. 되돌리면 inbox_views의 줄을 지운다.
grant delete on blog.inbox_views to authenticated;
create policy owner_admin_delete on blog.inbox_views for delete to authenticated
  using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);

create view blog.inbox_archived_posts with (security_invoker = true) as
  select d.id, d.author_id, d.title, d.created_at, w.name as writer_name, w.badge as writer_badge, v.viewed_at
  from blog.inbox_views v join blog.drafts d on d.id::text = v.item_id left join blog.writers w on w.key = d.writer
  where v.kind = 'post' and d.writer <> 'hojin' and d.trashed_at is null;
comment on view blog.inbox_archived_posts is '수신함의 보관됨에 보일 글. 한 줄 = 호진이 쓰지 않았고 이미 연 글 하나';
revoke all on blog.inbox_archived_posts from anon, authenticated;
grant select on blog.inbox_archived_posts to authenticated, service_role;
