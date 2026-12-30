create table purchase.product_category_pick (
  product_number text,
  picked_by text constraint product_category_pick_picked_by_fkey references public.blog_writers,
  category text not null constraint product_category_pick_category_check check (category ~ '^[a-z_]+$'),
  picked_at timestamptz not null default now(),
  constraint product_category_pick_pkey primary key (product_number, picked_by)
);
comment on table purchase.product_category_pick is '프로덕트 하나의 카테고리를 한 사람이나 에이전트가 고른 것 한 줄. 고른 것을 지우면 줄을 지움. 호진 님의 것이 먼저이고, 없으면 에이전트의 것 가운데 마지막에 고른 것을 따름. 여기가 원본이고 hojin-dw 의 bronze.apps_input_product_category_pick 은 복사본';
comment on column purchase.product_category_pick.product_number is '고를 때의 프로덕트 번호. 산 기록이 있으면 산 기록 번호(order_id-line_no), 직접 등록했으면 input-번호. 묶음이 바뀌면 이 번호가 든 프로덕트를 따라감';
comment on column purchase.product_category_pick.picked_by is '고른 사람이나 에이전트. public.blog_writers 의 key';
comment on column purchase.product_category_pick.category is '카테고리. 쓰는 값과 뜻은 hojin-dw 의 rules.product_category 에 있음. 구분이 service 인 동안에는 보이지 않고 줄은 남음';
comment on column purchase.product_category_pick.picked_at is '마지막으로 고른 때';
-- 호진 님 로그인만 읽고 적는다
alter table purchase.product_category_pick enable row level security;
grant select, insert, update, delete on purchase.product_category_pick to authenticated;
grant all on purchase.product_category_pick to service_role;
create policy product_category_pick_owner on purchase.product_category_pick for all to authenticated using ((select purchase.is_owner())) with check ((select purchase.is_owner()));

alter table purchase.change_log drop constraint input_change_log_target_table_check, add constraint input_change_log_target_table_check check (target_table in ('order_item', 'product', 'same_product', 'thing', 'shipment', 'product_category_pick')),
  drop constraint input_change_log_field_check, add constraint input_change_log_field_check check (field in ('name', 'kind', 'parent_product_id', 'recognized', 'item_count', 'received', 'owned', 'remaining_count', 'answer', 'category'));
comment on column purchase.change_log.before_value is '바꾸기 전에 보이던 값. 규칙이나 에이전트가 정한 값도 적음. 비어 있으면 정해지지 않았던 것';
create or replace function purchase.rows() returns jsonb language plpgsql stable set search_path to '' as $$
begin
  -- 볼 수 없는 로그인에 빈 표를 주면 복사본이 비워질 수 있어서 거절한다
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return jsonb_build_object(
    'order_item', (select coalesce(jsonb_agg(x), '[]') from purchase.order_item x),
    'product', (select coalesce(jsonb_agg(x), '[]') from purchase.product x),
    'same_product', (select coalesce(jsonb_agg(x), '[]') from purchase.same_product x),
    'thing', (select coalesce(jsonb_agg(x), '[]') from purchase.thing x),
    'shipment', (select coalesce(jsonb_agg(x), '[]') from purchase.shipment x),
    'product_category_pick', (select coalesce(jsonb_agg(x), '[]') from purchase.product_category_pick x));
end $$;
create or replace function purchase.write(p_before jsonb, p_after jsonb, p_log jsonb default '[]') returns void language plpgsql set search_path to '' as $$
-- p_before 의 줄을 지우고 p_after 의 줄을 넣은 뒤 p_log 를 바꾼 기록에 넣는다. p_before 가 지금 줄과 다르면 하나도 안 바꾼다
declare t text; n integer;
begin
  foreach t in array array['order_item', 'product', 'same_product', 'thing', 'shipment', 'product_category_pick'] loop
    execute format('delete from purchase.%1$I x using jsonb_populate_recordset(null::purchase.%1$I, $1) b where to_jsonb(x) = to_jsonb(b)', t) using coalesce(p_before -> t, '[]');
    get diagnostics n = row_count;
    if n <> jsonb_array_length(coalesce(p_before -> t, '[]')) then raise exception 'input_% changed', t using errcode = 'PT409'; end if;
    execute format('insert into purchase.%1$I select * from jsonb_populate_recordset(null::purchase.%1$I, $1)', t) using coalesce(p_after -> t, '[]');
  end loop;
  insert into purchase.change_log (target_table, target_id, field, before_value, after_value, compared_number)
    select r.target_table, r.target_id, r.field, r.before_value, r.after_value, r.compared_number
    from jsonb_array_elements(p_log) with ordinality e(v, nth) cross join lateral jsonb_populate_record(null::purchase.change_log, e.v) r order by e.nth;
end $$;
comment on function purchase.write(jsonb, jsonb, jsonb) is '직접 적은 것을 표 여섯에 한 번에 적고 바꾼 기록을 남김. 하나라도 안 되면 모두 그대로. hojin-dw 의 data-fill 이 부름';
