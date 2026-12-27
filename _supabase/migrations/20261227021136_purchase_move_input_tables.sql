-- 구매 묶음 옮기기
-- 표 7개를 모양 그대로 purchase로 옮긴다. 외래키, 정책, 권한, 순번은 따라간다.
-- data-fill이 부르는 public.input_rows, input_next_number, input_write와 옛 표 이름은 그대로 돌아간다.
set local lock_timeout = '3s';

alter table public.input_order_item set schema purchase;
alter table purchase.input_order_item rename to order_item;
alter table public.input_product set schema purchase;
alter table purchase.input_product rename to product;
alter table public.input_same_product set schema purchase;
alter table purchase.input_same_product rename to same_product;
alter table public.input_thing set schema purchase;
alter table purchase.input_thing rename to thing;
alter table public.input_shipment set schema purchase;
alter table purchase.input_shipment rename to shipment;
alter table public.input_change_log set schema purchase;
alter table purchase.input_change_log rename to change_log;
alter table public.thing_images set schema purchase;
alter sequence public.input_registered_number set schema purchase;
alter sequence purchase.input_registered_number rename to registered_number;

-- 표 설명에 적힌 옛 이름 고치기
comment on table purchase.change_log is '호진 님이 적어서 보이는 값이 바뀔 때마다 칸 하나에 한 줄. purchase의 표를 적는 것과 같은 트랜잭션에서 purchase.write()가 넣음. 고치거나 지우지 않음';
comment on column purchase.change_log.target_table is '적은 표. purchase 안의 이름';
comment on column purchase.change_log.field is '바뀐 칸. 적은 표의 칸 이름';
comment on column purchase.order_item.received is '상자 기록이 없는 산 기록을 받았으면 true, 아니면 비움. 상자 기록이 있으면 여기가 아니라 purchase.shipment 에 적음. 나중에 상자 기록이 들어와도 이것이 먼저임';
comment on sequence purchase.registered_number is '직접 등록한 프로덕트와 물건의 번호. input-1, input-2 처럼 붙음. purchase.next_number() 로만 꺼냄';

-- 함수를 옮기고 본문의 이름을 바꾼다. 정책은 번호로 이어져 있어 따라간다
alter function public.is_input_owner() set schema purchase;
alter function purchase.is_input_owner() rename to is_owner;
comment on function purchase.is_owner() is '지금 로그인이 purchase 의 표를 읽고 적어도 되는 호진 님 로그인인지. 표의 접근 규칙과 아래 함수들이 씀';
alter function public.input_rows() set schema purchase;
alter function purchase.input_rows() rename to rows;
alter function public.input_next_number() set schema purchase;
alter function purchase.input_next_number() rename to next_number;
alter function public.input_write(jsonb, jsonb, jsonb) set schema purchase;
alter function purchase.input_write(jsonb, jsonb, jsonb) rename to write;

do $$
declare f regprocedure; d text;
begin
  foreach f in array array['purchase.rows()', 'purchase.next_number()', 'purchase.write(jsonb, jsonb, jsonb)']::regprocedure[] loop
    d := pg_get_functiondef(f);
    d := replace(d, 'public.is_input_owner', 'purchase.is_owner');
    d := replace(d, 'public.input_registered_number', 'purchase.registered_number');
    d := replace(d, 'public.%1$I', 'purchase.%1$I');
    d := replace(d, $q$'input_' || t)$q$, 't)');
    d := replace(d, 'public.input_', 'purchase.');
    if d ~ 'public\.' then raise exception '% 에 옛 이름이 남음', f; end if;
    execute d;
  end loop;
end $$;

-- 옛 이름의 얇은 함수. data-fill이 새 이름을 부르게 되면 지운다
create function public.input_rows() returns jsonb language sql stable set search_path to '' as $$ select purchase.rows() $$;
create function public.input_next_number() returns text language sql set search_path to '' as $$ select purchase.next_number() $$;
create function public.input_write(p_before jsonb, p_after jsonb, p_log jsonb default '[]') returns void language sql set search_path to '' as $$ select purchase.write(p_before, p_after, p_log) $$;
revoke all on function public.input_rows(), public.input_next_number(), public.input_write(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.input_rows(), public.input_next_number(), public.input_write(jsonb, jsonb, jsonb) to authenticated, service_role;

-- 옛 표 이름. 부른 사람의 권한으로 읽고 쓴다
create view public.input_order_item with (security_invoker = true) as select * from purchase.order_item;
create view public.input_product with (security_invoker = true) as select * from purchase.product;
create view public.input_same_product with (security_invoker = true) as select * from purchase.same_product;
create view public.input_thing with (security_invoker = true) as select * from purchase.thing;
create view public.input_shipment with (security_invoker = true) as select * from purchase.shipment;
create view public.input_change_log with (security_invoker = true) as select * from purchase.change_log;
create view public.thing_images with (security_invoker = true) as select * from purchase.thing_images;
revoke all on public.input_order_item, public.input_product, public.input_same_product, public.input_thing, public.input_shipment, public.input_change_log, public.thing_images from anon, authenticated;
grant select, insert, update, delete on public.input_order_item, public.input_product, public.input_same_product, public.input_thing, public.input_shipment to authenticated;
grant select, insert on public.input_change_log to authenticated;
grant select, insert, delete on public.thing_images to authenticated;
grant update (thing_id) on public.thing_images to authenticated;
grant all on public.input_order_item, public.input_product, public.input_same_product, public.input_thing, public.input_shipment, public.input_change_log, public.thing_images to service_role;
