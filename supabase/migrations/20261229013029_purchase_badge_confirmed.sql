set local lock_timeout = '5s';
alter table purchase.change_log
  drop constraint input_change_log_field_check,
  add constraint input_change_log_field_check check (field in ('name', 'kind', 'parent_product_id', 'recognized', 'item_count', 'received', 'owned', 'remaining_count', 'answer', 'category', 'alias', 'tag', 'attribute', 'confirmed'));
comment on column purchase.change_log.field is '바뀐 칸. 적은 표의 칸 이름. confirmed 는 배지(order_item.recognized 가 true 인지)';
comment on column purchase.order_item.recognized is '호진 님이 내 구매로 보는지. true 는 배지를 붙인 줄(직접 보고 맞다고 정함), false 는 제외(예: 내가 산 것이 아님), 비어 있으면 검토 대기. false 인 줄은 silver 에 그대로 있고, 그 줄로는 프로덕트와 물건을 만들지 않음';
