-- 직접 쓴 이름, 상자 기록이 없는 것의 받음, 바꾼 기록
alter table public.input_product drop constraint input_product_name_only_registered_check,
  add constraint input_product_registered_has_name_check check (name is not null or not starts_with(product_id, 'input-'));
comment on column public.input_product.name is '직접 쓴 이름. 비어 있으면 규칙이 만든 이름을 따름. 직접 등록한 프로덕트(input-번호)는 늘 있음';

alter table public.input_order_item add column received boolean constraint input_order_item_received_check check (received),
  drop constraint input_order_item_not_empty_check,
  add constraint input_order_item_not_empty_check check (coalesce(recognized::text, item_count::text, received::text) is not null);
comment on column public.input_order_item.received is '상자 기록이 없는 산 기록을 받았으면 true, 아니면 비움. 상자 기록이 있으면 여기가 아니라 input_shipment 에 적음. 나중에 상자 기록이 들어와도 이것이 먼저임';

create table public.input_change_log (
  change_id bigint generated always as identity primary key,
  changed_at timestamptz not null default now(),
  target_table text not null constraint input_change_log_target_table_check check (target_table in ('order_item', 'product', 'same_product', 'thing', 'shipment')),
  target_id text not null,
  field text not null constraint input_change_log_field_check check (field in ('name', 'kind', 'parent_product_id', 'recognized', 'item_count', 'received', 'owned', 'remaining_count', 'answer')),
  before_value text,
  after_value text,
  compared_number text,
  constraint input_change_log_changed_check check (before_value is distinct from after_value),
  constraint input_change_log_compared_number_check check ((compared_number is not null) = (target_table = 'same_product'))
);
comment on table public.input_change_log is '호진 님이 적어서 보이는 값이 바뀔 때마다 칸 하나에 한 줄. input_ 표를 적는 것과 같은 트랜잭션에서 input_write() 가 넣음. 고치거나 지우지 않음';
comment on column public.input_change_log.changed_at is '바꾼 때. 한 번에 여러 칸을 바꿨으면 모두 같은 시각';
comment on column public.input_change_log.target_table is '적은 표. input_ 을 뺀 이름';
comment on column public.input_change_log.target_id is '바뀐 것의 번호. 프로덕트 번호, 산 기록 번호(order_id-line_no), 물건 번호, 상자 번호';
comment on column public.input_change_log.field is '바뀐 칸. input_ 표의 칸 이름';
comment on column public.input_change_log.before_value is '바꾸기 전에 보이던 값. 규칙이 정한 값도 적음. 비어 있으면 정해지지 않았던 것';
comment on column public.input_change_log.after_value is '바꾼 값. 비어 있으면 적은 것을 지워서 규칙을 따르게 한 것';
comment on column public.input_change_log.compared_number is '같은 상품인지 답했을 때만, 견준 프로덕트의 번호';
alter table public.input_change_log enable row level security;
revoke all on public.input_change_log from anon, authenticated;
grant select, insert on public.input_change_log to authenticated;
create policy input_change_log_owner on public.input_change_log for all to authenticated using ((select public.is_input_owner())) with check ((select public.is_input_owner()));

drop function public.input_write(jsonb, jsonb);
create function public.input_write(p_before jsonb, p_after jsonb, p_log jsonb default '[]') returns void language plpgsql set search_path to '' as $$
-- p_before 의 줄을 지우고 p_after 의 줄을 넣은 뒤 p_log 를 바꾼 기록에 넣는다. p_before 가 지금 줄과 다르면 하나도 안 바꾼다
declare t text; n integer;
begin
  foreach t in array array['order_item', 'product', 'same_product', 'thing', 'shipment'] loop
    execute format('delete from public.%1$I x using jsonb_populate_recordset(null::public.%1$I, $1) b where to_jsonb(x) = to_jsonb(b)', 'input_' || t) using coalesce(p_before -> t, '[]');
    get diagnostics n = row_count;
    if n <> jsonb_array_length(coalesce(p_before -> t, '[]')) then raise exception 'input_% changed', t using errcode = 'PT409'; end if;
    execute format('insert into public.%1$I select * from jsonb_populate_recordset(null::public.%1$I, $1)', 'input_' || t) using coalesce(p_after -> t, '[]');
  end loop;
  insert into public.input_change_log (target_table, target_id, field, before_value, after_value, compared_number)
    select r.target_table, r.target_id, r.field, r.before_value, r.after_value, r.compared_number
    from jsonb_array_elements(p_log) with ordinality e(v, nth) cross join lateral jsonb_populate_record(null::public.input_change_log, e.v) r order by e.nth;
end $$;
comment on function public.input_write(jsonb, jsonb, jsonb) is '직접 적은 것을 표 다섯에 한 번에 적고 바꾼 기록을 남김. 하나라도 안 되면 모두 그대로. hojin-dw 의 data-fill 이 부름';
revoke all on function public.input_write(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.input_write(jsonb, jsonb, jsonb) to authenticated;
