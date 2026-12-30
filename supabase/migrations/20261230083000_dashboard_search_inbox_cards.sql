-- '통합 검색'과 '수신함'이 배치 밖 맨 위에서 배치 카드로 옮겨 왔다.
-- 저장해 둔 배치에는 새 카드가 저절로 안 뜨므로 주인의 배치 맨 앞에 전과 같은 순서(검색, 수신함)로 더한다.
update public.workspace_dashboard_layouts l
set layout = jsonb_set(l.layout, '{items}', '["search","inbox"]'::jsonb || ((l.layout -> 'items') - 'search' - 'inbox'))
where l.user_id in (select u.id from auth.users u where u.raw_app_meta_data -> 'blog_admin' = 'true'::jsonb)
  and jsonb_typeof(l.layout -> 'items') = 'array'
  and not (l.layout -> 'items') ?& array['search', 'inbox']
  and jsonb_array_length(l.layout -> 'items') <= 22;
