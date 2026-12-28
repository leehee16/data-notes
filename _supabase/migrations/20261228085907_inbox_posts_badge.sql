-- 수신함의 글에도 쓴 사람의 배지를 보인다.
create or replace view blog.inbox_posts with (security_invoker = true) as
  select d.id, d.author_id, d.title, d.created_at, w.name as writer_name, w.badge as writer_badge
  from blog.drafts d left join blog.writers w on w.key = d.writer
  where d.writer <> 'hojin' and d.trashed_at is null
    and not exists (select 1 from blog.inbox_views v where v.kind = 'post' and v.item_id = d.id::text);
