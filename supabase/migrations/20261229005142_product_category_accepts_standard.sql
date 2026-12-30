-- 프로덕트 카테고리가 표준 분류의 값(el-7-9-12-8)도 받게 한다. 있는 줄은 하나도 안 바뀐다.
alter table purchase.product_category_pick
  drop constraint product_category_pick_category_check,
  add constraint product_category_pick_category_check check (category ~ '^([a-z_]+|[a-z]{2}(-[0-9]+)+)$');
alter table purchase.product_categories
  drop constraint product_categories_key_check,
  add constraint product_categories_key_check check (key ~ '^([a-z_]+|[a-z]{2}(-[0-9]+)+)$'),
  drop constraint product_categories_name_key,
  alter column position drop not null;
grant insert (key, name) on purchase.product_categories to authenticated;
comment on table purchase.product_categories is '프로덕트 카테고리의 이름을 직접 정한 것. 한 줄 = 카테고리 하나. 줄이 없으면 hojin-dw 의 rules.product_category 에 있는 이름을 보인다';
comment on column purchase.product_categories.position is '처음에 직접 만든 카테고리의 순서. 작은 것이 먼저. 표준 분류의 카테고리는 비워 두고 분류의 차례를 따른다';
