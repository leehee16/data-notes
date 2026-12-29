-- hojin-apps: 카테고리마다 먼저 뜨는 상세정보의 키. 위 갈래에 적은 키는 아래 갈래에도 이어진다
create table purchase.category_attributes (
  category text not null check (category ~ '^([a-z]{2}(-[0-9]+)*)?$'),
  attribute_id bigint not null references purchase.attributes(attribute_id),
  position integer not null,
  primary key (category, attribute_id)
);
create index category_attributes_attribute_id on purchase.category_attributes (attribute_id);
comment on table purchase.category_attributes is '카테고리에서 먼저 뜨는 상세정보의 키. 한 줄 = 카테고리 하나의 키 하나. 아래 갈래에도 이어진다(el-17 의 키는 el-17-1 에도 뜸). 줄을 지워도 적은 값은 남는다';
comment on column purchase.category_attributes.category is '표준 분류의 값(hojin-dw 의 rules.product_category.category). 빈 글이면 모든 카테고리';
comment on column purchase.category_attributes.attribute_id is '어느 키인지';
comment on column purchase.category_attributes.position is '카테고리 안의 순서. 작은 것이 먼저';

alter table purchase.category_attributes enable row level security;
revoke all on purchase.category_attributes from public, anon, authenticated;
grant all on purchase.category_attributes to service_role;
grant select, insert, delete, update (position) on purchase.category_attributes to authenticated;
create policy category_attributes_owner on purchase.category_attributes for all to authenticated using ((select purchase.is_owner())) with check ((select purchase.is_owner()));

-- 카테고리에 키 하나를 맨 뒤에 더한다. 없던 키면 만든다. 이미 있으면 23505
create function purchase.add_category_attribute(p_category text, p_name text) returns bigint language plpgsql set search_path to '' as $function$
declare v_id bigint;
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  select x.attribute_id into v_id from purchase.attributes x
    where purchase.attribute_key(x.name) = purchase.attribute_key(p_name) or exists (select from unnest(x.other_names) o where purchase.attribute_key(o) = purchase.attribute_key(p_name))
    order by purchase.attribute_key(x.name) = purchase.attribute_key(p_name) desc limit 1;
  if v_id is null then insert into purchase.attributes (name) values (btrim(p_name)) returning attribute_id into v_id; end if;
  insert into purchase.category_attributes (category, attribute_id, position)
    values (p_category, v_id, (select coalesce(max(position), 0) + 1 from purchase.category_attributes where category = p_category));
  return v_id;
end $function$;
comment on function purchase.add_category_attribute(text, text) is '카테고리에 상세정보의 키 하나를 더함(없던 키면 만듦). 물건 화면의 키 관리 창이 부름';

create function purchase.order_category_attributes(p_category text, p_ids bigint[]) returns void language plpgsql set search_path to '' as $function$
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  update purchase.category_attributes c set position = o.n from unnest(p_ids) with ordinality o(id, n) where c.category = p_category and c.attribute_id = o.id;
end $function$;
comment on function purchase.order_category_attributes(text, bigint[]) is '카테고리의 키 순서를 받은 차례대로 바꿈. 물건 화면의 키 관리 창이 부름';

create or replace function purchase.attribute_rows() returns jsonb language plpgsql stable set search_path to '' as $function$
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return jsonb_build_object(
    'attributes', (select coalesce(jsonb_agg(x), '[]') from purchase.attributes x),
    'categories', (select coalesce(jsonb_agg(x order by x.category, x.position), '[]') from purchase.category_attributes x),
    'products', (select coalesce(jsonb_agg(x), '[]') from purchase.product_attribute_values x),
    'things', (select coalesce(jsonb_agg(x), '[]') from purchase.thing_attribute_values x),
    'writers', (select coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'name', x.name, 'badge', x.badge)), '[]') from public.account x));
end $function$;

revoke all on function purchase.add_category_attribute(text, text), purchase.order_category_attributes(text, bigint[]) from public, anon;
grant execute on function purchase.add_category_attribute(text, text), purchase.order_category_attributes(text, bigint[]) to authenticated, service_role;
notify pgrst, 'reload schema';
