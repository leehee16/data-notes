-- 호진 님이 직접 적은 것의 원본 (hojin-dw 의 schema input 에서 옮김)
create sequence public.input_registered_number;
comment on sequence public.input_registered_number is '직접 등록한 프로덕트와 물건의 번호. input-1, input-2 처럼 붙음. public.input_next_number() 로만 꺼냄';

create table public.input_order_item (
  order_id text,
  line_no integer,
  recognized boolean,
  item_count integer constraint input_order_item_item_count_check check (item_count >= 1),
  primary key (order_id, line_no),
  constraint input_order_item_not_empty_check check (coalesce(recognized::text, item_count::text) is not null)
);
comment on table public.input_order_item is '산 상품 한 줄에 호진 님이 적은 것 한 줄. 아무것도 안 적은 줄은 없음. 주문 전체를 인식 안 하면 그 주문의 줄마다 한 줄씩. 여기가 원본이고 hojin-dw 의 bronze.apps_input_order_item 은 복사본';
comment on column public.input_order_item.order_id is 'hojin-dw silver.order_item 의 주문';
comment on column public.input_order_item.line_no is 'hojin-dw silver.order_item 의 줄';
comment on column public.input_order_item.recognized is '내 구매로 인식하는지. 아니면 false(예: 내가 산 것이 아님). 비어 있으면 인식함. false 인 줄은 silver 에 그대로 있고, 그 줄로는 프로덕트와 물건을 만들지 않음';
comment on column public.input_order_item.item_count is '상품 하나에 든 물건 수. 규칙(gold.item_count)이 센 개수를 고칠 때만 적음. 물건 수는 여기에 주문 수량을 곱한 것. 비어 있으면 규칙을 따름';

create table public.input_product (
  product_id text primary key,
  name text constraint input_product_name_not_blank_check check (btrim(name) <> ''),
  kind text constraint input_product_kind_check check (kind in ('durable', 'consumable', 'service')),
  parent_product_id text,
  member_numbers text[] not null,
  written_at timestamptz not null default now(),
  constraint input_product_name_only_registered_check check ((name is not null) = starts_with(product_id, 'input-')),
  constraint input_product_covers_itself_check check (product_id = any (member_numbers)),
  constraint input_product_parent_not_itself_check check (parent_product_id <> product_id)
);
comment on table public.input_product is '프로덕트 하나에 호진 님이 적은 것 한 줄. 산 적이 없는 프로덕트는 이 줄이 곧 그 프로덕트임. 아무것도 안 적은 프로덕트는 줄이 없음. 비웠는데 같은 번호를 적은 옛 줄이 따로 있으면, 옛 값이 되살아나지 않게 빈 줄로 남음. 여기가 원본이고 hojin-dw 의 bronze.apps_input_product 는 복사본';
comment on column public.input_product.product_id is '적을 때의 프로덕트 번호. 산 기록이 있으면 산 기록 번호(order_id-line_no), 직접 등록했으면 input-번호';
comment on column public.input_product.name is '직접 등록한 프로덕트의 이름. 산 기록이 있으면 이름을 규칙이 만들므로 비움';
comment on column public.input_product.kind is 'durable = 남는 물건(내구재), consumable = 소모품, service = 구독, 예약 등 손에 잡히지 않는 것. 비어 있으면 규칙이 정한 값을 따름';
comment on column public.input_product.parent_product_id is '상위 프로덕트 하나. 적을 때의 프로덕트 번호. 비어 있으면 상위가 없음';
comment on column public.input_product.member_numbers is '적을 때 이 프로덕트에 들어 있던 번호 모두. 묶는 규칙이 바뀌어 나뉘거나 합쳐져도 적은 것이 따라가게 함. 화면이 저절로 채움';
comment on column public.input_product.written_at is '마지막으로 적은 때. 한 프로덕트에 걸리는 줄이 여럿이면 나중에 적은 줄을 따름';

create table public.input_same_product (
  product_number text,
  compared_number text,
  answer text not null constraint input_same_product_answer_check check (answer in ('same', 'different')),
  answered_at timestamptz not null default now(),
  primary key (product_number, compared_number),
  constraint input_same_product_pair_order_check check (product_number collate "C" < compared_number collate "C")
);
comment on table public.input_same_product is '두 프로덕트가 같은 상품인지 호진 님이 답한 것 한 줄. 답을 지우면 줄을 지움. 여기가 원본이고 hojin-dw 의 bronze.apps_input_same_product 는 복사본';
comment on column public.input_same_product.product_number is '답할 때의 프로덕트 번호. 글자 순서로 앞서는 쪽';
comment on column public.input_same_product.compared_number is '견준 쪽의 프로덕트 번호';
comment on column public.input_same_product.answer is 'same = 같은 상품, different = 다른 상품';
comment on column public.input_same_product.answered_at is '마지막으로 답한 때';

create table public.input_thing (
  thing_id text primary key,
  product_id text,
  owned boolean,
  owned_marked_at timestamptz,
  remaining_count integer constraint input_thing_remaining_count_check check (remaining_count >= 0),
  counted_on date,
  constraint input_thing_product_only_registered_check check ((product_id is not null) = starts_with(thing_id, 'input-')),
  constraint input_thing_owned_marked_at_check check ((owned is null) = (owned_marked_at is null)),
  constraint input_thing_counted_on_check check ((remaining_count is null) = (counted_on is null)),
  constraint input_thing_not_empty_check check (coalesce(product_id, owned::text, remaining_count::text) is not null)
);
comment on table public.input_thing is '물건 하나에 호진 님이 적은 것 한 줄. 산 기록이 없는 물건(선물 등)은 이 줄이 곧 그 물건이고, 줄을 지우면 물건도 없어짐. 아무것도 안 적은 물건은 줄이 없음. 여기가 원본이고 hojin-dw 의 bronze.apps_input_thing 은 복사본';
comment on column public.input_thing.thing_id is '산 기록이 있으면 hojin-dw gold.thing 의 번호(order_id-line_no#몇 번째), 직접 등록했으면 input-번호. 등록한 것의 산 기록이 나중에 들어오면 적은 것을 산 기록의 줄로 옮기고 이 줄은 지움';
comment on column public.input_thing.product_id is '직접 등록한 물건이 어떤 프로덕트인지. 산 기록이 있으면 산 기록이 정하므로 비움';
comment on column public.input_thing.owned is '지금 가지고 있는지. true = 있음, false = 없음. 비어 있으면 규칙을 따름';
comment on column public.input_thing.owned_marked_at is '소유를 마지막으로 적은 때';
comment on column public.input_thing.remaining_count is '묶음에서 직접 센 남은 개수. 안 셌으면 비움';
comment on column public.input_thing.counted_on is '남은 개수를 센 날';

create table public.input_shipment (
  shipment_id text primary key,
  received boolean not null,
  marked_at timestamptz not null default now()
);
comment on table public.input_shipment is '택배 상자 하나를 받았는지 호진 님이 체크한 것 한 줄. 체크 안 한 상자는 줄이 없음. 여기가 원본이고 hojin-dw 의 bronze.apps_input_shipment 는 복사본';
comment on column public.input_shipment.shipment_id is 'hojin-dw silver.shipment 의 상자';
comment on column public.input_shipment.received is '받았는지. true = 받음, false = 아직. 택배 조회보다 먼저임. 줄을 지우면 택배 조회를 따름';
comment on column public.input_shipment.marked_at is '마지막으로 체크한 때. 도착한 때가 아님';

-- 호진 님 로그인만 읽고 적는다. 표에 user_id 가 없어서 다른 표의 "user_id = 나" 자리에 호진 님 번호를 둔다
create function public.is_input_owner() returns boolean language sql stable set search_path to '' as $$
  select coalesce(auth.uid() = '5b797113-584b-42dd-9347-f527b4a45589'::uuid and (auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb, false) $$;
comment on function public.is_input_owner() is '지금 로그인이 input_ 표를 읽고 적어도 되는 호진 님 로그인인지. 표의 접근 규칙과 아래 함수들이 씀';
do $$ declare t text; begin
  foreach t in array array['input_order_item', 'input_product', 'input_same_product', 'input_thing', 'input_shipment'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select public.is_input_owner())) with check ((select public.is_input_owner()))', t || '_owner', t);
  end loop;
end $$;
revoke all on sequence public.input_registered_number from anon, authenticated;

create function public.input_rows() returns jsonb language plpgsql stable set search_path to '' as $$
begin
  -- 볼 수 없는 로그인에 빈 표를 주면 복사본이 비워질 수 있어서 거절한다
  if not public.is_input_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return jsonb_build_object(
    'order_item', (select coalesce(jsonb_agg(x), '[]') from public.input_order_item x),
    'product', (select coalesce(jsonb_agg(x), '[]') from public.input_product x),
    'same_product', (select coalesce(jsonb_agg(x), '[]') from public.input_same_product x),
    'thing', (select coalesce(jsonb_agg(x), '[]') from public.input_thing x),
    'shipment', (select coalesce(jsonb_agg(x), '[]') from public.input_shipment x));
end $$;
comment on function public.input_rows() is '직접 적은 것 전부를 한 번에 읽음. hojin-dw 의 data-fill 이 적기 전에 복사본을 맞출 때 부름';

create function public.input_write(p_before jsonb, p_after jsonb) returns void language plpgsql set search_path to '' as $$
-- p_before 의 줄을 지우고 p_after 의 줄을 넣는다. p_before 가 지금 줄과 다르면 하나도 안 바꾼다
declare t text; n integer;
begin
  foreach t in array array['order_item', 'product', 'same_product', 'thing', 'shipment'] loop
    execute format('delete from public.%1$I x using jsonb_populate_recordset(null::public.%1$I, $1) b where to_jsonb(x) = to_jsonb(b)', 'input_' || t) using coalesce(p_before -> t, '[]');
    get diagnostics n = row_count;
    if n <> jsonb_array_length(coalesce(p_before -> t, '[]')) then raise exception 'input_% changed', t using errcode = 'PT409'; end if;
    execute format('insert into public.%1$I select * from jsonb_populate_recordset(null::public.%1$I, $1)', 'input_' || t) using coalesce(p_after -> t, '[]');
  end loop;
end $$;
comment on function public.input_write(jsonb, jsonb) is '직접 적은 것을 표 다섯에 한 번에 적음. 하나라도 안 되면 모두 그대로. hojin-dw 의 data-fill 이 부름';

create function public.input_next_number() returns text language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_input_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return 'input-' || nextval('public.input_registered_number');
end $$;
comment on function public.input_next_number() is '직접 등록할 프로덕트나 물건의 새 번호. 한 번 꺼낸 번호는 다시 안 씀';

revoke all on function public.is_input_owner(), public.input_rows(), public.input_write(jsonb, jsonb), public.input_next_number() from public, anon;
grant execute on function public.is_input_owner(), public.input_rows(), public.input_write(jsonb, jsonb), public.input_next_number() to authenticated;
