set local lock_timeout = '5s';
alter table purchase.order_item
  add column memo text constraint input_order_item_memo_check check (btrim(memo) <> ''),
  drop constraint input_order_item_not_empty_check,
  add constraint input_order_item_not_empty_check check (coalesce(recognized::text, item_count::text, received::text, memo) is not null);
comment on column purchase.order_item.memo is '호진 님이 산 상품에 적은 메모. 비어 있으면 없음';
alter table purchase.change_log
  drop constraint input_change_log_field_check,
  add constraint input_change_log_field_check check (field in ('name', 'kind', 'parent_product_id', 'recognized', 'item_count', 'received', 'owned', 'remaining_count', 'answer', 'category', 'alias', 'tag', 'attribute', 'confirmed', 'memo'));
