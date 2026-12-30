-- blog.inbox_views로 옮긴 옛 표를 지운다. 그사이 적힌 줄이 있으면 먼저 옮긴다.
insert into blog.inbox_views (kind, item_id, viewed_at) select 'post', draft_id::text, viewed_at from blog.draft_views on conflict do nothing;
drop table blog.draft_views;
