-- 대시보드 카드 '아이폰 알림': 눌러서 지운 알림을 수신함의 '본 것' 표에 kind 'iphone'으로 적는다.
-- 알림은 hojin-dw의 bronze.iphone_notification에 그대로 두고, 카드는 최근 24시간만 보인다.
alter table blog.inbox_views drop constraint inbox_views_kind_check;
alter table blog.inbox_views add constraint inbox_views_kind_check check (kind in ('post', 'order', 'iphone'));
comment on column blog.inbox_views.kind is '종류. post(글), order(산 물건의 주문), iphone(아이폰 알림)';
comment on column blog.inbox_views.item_id is '번호. post는 blog.drafts.id, order는 hojin-dw의 silver.orders.order_id, iphone은 hojin-dw의 bronze.iphone_notification.message_id';

-- 누른 지 하루가 지난 알림은 받은 지도 하루가 지나 카드에 안 뜨므로, 줄을 비워도 다시 나타나지 않는다.
select cron.schedule('inbox-iphone-cleanup', '29 * * * *',
  $$ delete from blog.inbox_views where kind = 'iphone' and viewed_at < now() - interval '1 day' $$);

-- 저장해 둔 대시보드 배치에는 새 카드가 저절로 안 뜨므로 주인의 배치 맨 뒤에 더한다.
update public.workspace_dashboard_layouts l
set layout = jsonb_set(l.layout, '{items}', (l.layout -> 'items') || '"iphone"'::jsonb)
where l.user_id in (select u.id from auth.users u where u.raw_app_meta_data -> 'blog_admin' = 'true'::jsonb)
  and jsonb_typeof(l.layout -> 'items') = 'array'
  and not (l.layout -> 'items') ? 'iphone';
