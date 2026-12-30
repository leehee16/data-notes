-- hojin-apps. 표 하나를 새로 만들고, 함수 둘이 그 표도 읽고 적게 한다. 있던 줄은 안 바꾼다
create table purchase.manual_order (
  manual_order_id bigint primary key,
  store text constraint manual_order_store_check check (btrim(store) <> ''),
  ordered_on date not null,
  product_name text not null constraint manual_order_product_name_check check (btrim(product_name) <> ''),
  option_name text constraint manual_order_option_name_check check (btrim(option_name) <> ''),
  quantity integer not null default 1 constraint manual_order_quantity_check check (quantity >= 1),
  amount integer constraint manual_order_amount_check check (amount >= 0),
  entered_at timestamptz not null default now()
);
comment on table purchase.manual_order is '호진 님이 직접 입력한 주문. 한 줄 = 주문 하나이고 상품도 하나. 메일이나 파일로 들어오지 않는 산 기록(예: 매장에서 산 것)을 적음. 여기가 원본이고 hojin-dw 의 bronze.apps_input_manual_order 는 복사본. hojin-dw 에서는 주문 번호 manual-번호, 줄 1이 됨';
comment on column purchase.manual_order.manual_order_id is 'purchase.next_number() 가 준 번호. 직접 등록한 프로덕트, 물건과 같은 차례로 세고, 지운 번호는 다시 안 씀';
comment on column purchase.manual_order.store is '산 곳. 적은 글자 그대로(예: 다이소). 안 적었으면 비움';
comment on column purchase.manual_order.ordered_on is '산 날(한국 날짜)';
comment on column purchase.manual_order.product_name is '상품 이름';
comment on column purchase.manual_order.option_name is '고른 옵션. 없으면 비움';
comment on column purchase.manual_order.quantity is '산 수량';
comment on column purchase.manual_order.amount is '낸 돈 전체(원). 수량을 곱한 값. 안 적었으면 비움';
comment on column purchase.manual_order.entered_at is '입력한 때';
-- 호진 님 로그인만 읽고 적는다
alter table purchase.manual_order enable row level security;
revoke all on purchase.manual_order from public, anon, authenticated;
grant select, insert, update, delete on purchase.manual_order to authenticated;
grant all on purchase.manual_order to service_role;
create policy manual_order_owner on purchase.manual_order for all to authenticated using ((select purchase.is_owner())) with check ((select purchase.is_owner()));
do $do$
declare r record; v text;
begin
  for r in select * from (values
    ('purchase.rows()', $a$    'order_item', (select$a$, $a$    'manual_order', (select coalesce(jsonb_agg(x), '[]') from purchase.manual_order x),
    'order_item', (select$a$),
    ('purchase.write(jsonb,jsonb,jsonb)', $a$array['order_item',$a$, $a$array['manual_order', 'order_item',$a$)) x(name, a, b) loop
    v := pg_get_functiondef(r.name::regprocedure);
    if (length(v) - length(replace(v, r.a, ''))) / length(r.a) <> 1 then raise exception '% 에서 찾는 글이 다름: %', r.name, r.a; end if;
    execute replace(v, r.a, r.b);
  end loop;
end $do$;
comment on function purchase.write(jsonb, jsonb, jsonb) is '직접 적은 것을 표 일곱에 한 번에 적고 바꾼 기록을 남김. 하나라도 안 되면 모두 그대로. hojin-dw 의 data-fill 이 부름';
