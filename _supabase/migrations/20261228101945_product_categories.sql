-- 프로덕트 카테고리의 이름과 순서를 표로. 지금까지는 화면 코드(purchases-model.js)에 고정돼 있었다.
-- 프로덕트에 적힌 값(key)은 그대로다. 규칙(hojin-dw의 rules.product_category)도 같은 key를 쓰므로 key는 화면에서 만들거나 지우지 않는다.
create table purchase.product_categories (
  key text primary key check (key ~ '^[a-z_]+$'),
  name text not null unique check (name = btrim(name) and name <> ''),
  position integer not null
);
comment on table purchase.product_categories is '프로덕트 카테고리. 한 줄 = 카테고리 하나';
comment on column purchase.product_categories.key is '프로덕트에 적는 값(purchase.product_category_pick.category, hojin-dw의 gold.product.category). 바꾸지 않는다';
comment on column purchase.product_categories.name is '화면에 보이는 이름. 여기만 고치면 모든 프로덕트에 바로 보인다';
comment on column purchase.product_categories.position is '고르는 목록에서의 순서. 작은 것이 먼저';
insert into purchase.product_categories (key, name, position) values
  ('appliance', '가전', 1), ('electronics', '전자기기', 2), ('computer', '컴퓨터·주변기기', 3), ('kitchen', '주방', 4), ('furniture', '가구·인테리어', 5),
  ('tool', '공구', 6), ('household', '생활용품', 7), ('cleaning', '청소·세탁', 8), ('bathroom', '욕실·위생', 9), ('stationery', '문구·사무', 10),
  ('food', '식품', 11), ('health', '건강·의약', 12), ('beauty', '뷰티', 13), ('clothing', '의류', 14), ('accessory', '신발·가방·잡화', 15),
  ('book', '도서·음반', 16), ('hobby', '취미·운동', 17), ('vehicle', '자동차·오토바이', 18), ('pet', '반려동물', 19), ('tobacco', '담배', 20);

alter table purchase.product_categories enable row level security;
revoke all on purchase.product_categories from public, anon, authenticated;
grant all on purchase.product_categories to service_role;
grant select, update (name, position) on purchase.product_categories to authenticated;
create policy product_categories_owner on purchase.product_categories to authenticated
  using ((select purchase.is_owner())) with check ((select purchase.is_owner()));

create function purchase.order_categories(p_keys text[]) returns void language sql set search_path to ''
as $$
  update purchase.product_categories c set position = o.n from unnest(p_keys) with ordinality o(key, n) where c.key = o.key;
$$;
revoke all on function purchase.order_categories(text[]) from public, anon, authenticated;
grant execute on function purchase.order_categories(text[]) to authenticated;
notify pgrst, 'reload schema';
