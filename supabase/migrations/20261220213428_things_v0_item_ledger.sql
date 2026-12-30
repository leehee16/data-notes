-- 물건 대장 v0 (hojin-apps). 2026-12-21 적용.
-- 세 층: item_sources(출처 줄, 가져온 사본) → item_products(제품, 일반 정보) → items(내 물건, 특수 정보)
-- 카디널리티: 출처 줄 여러 개 → 물건 하나(item_source_links), 물건 여러 개 → 제품 하나.

create table public.item_products (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 product_key text not null check (length(product_key) between 3 and 300),   -- coupang:<상품번호> / name:<정규화 이름>
 key_basis text not null check (key_basis in ('platform_ref','name_match','manual')),
 name text not null check (length(name) between 1 and 300),
 brand text, spec text,
 default_warranty_months integer check (default_warranty_months between 0 and 240),
 created_at timestamptz not null default now(),
 unique (user_id, product_key)
);
comment on table public.item_products is '제품 = 무엇인지(일반 정보). 같은 상품을 여러 번 사도 한 줄.
layer=app; kind=curated; source=item_sources; writer=item_accept(); pii=low; status=active';

create table public.item_sources (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 source_key text not null check (length(source_key) between 3 and 200),    -- dw:<order_key>#<line_no>
 source text not null check (source in ('coupang_api','naverpay_order','taobao','mail_order','manual')),
 platform text, order_key text, line_no integer,
 ordered_at timestamptz, product_name text, product_detail text,
 qty numeric, line_amount numeric, currency text, seller text, order_channel text,
 status_hint text, delivered_at timestamptz, parcels jsonb,
 product_key text, product_key_basis text, times_bought integer,
 review text not null default 'pending' check (review in ('pending','accepted','ignored','cancelled')),
 imported_at timestamptz not null default now(),
 unique (user_id, source_key)
);
comment on table public.item_sources is '출처 줄 = hojin-dw 구매 줄의 사본 한 줄. 고치지 않고 review만 바뀜.
layer=app; kind=raw; source=hojin-dw timeline_silver.order_items; writer=가져오기(수동); pii=medium; status=active';

create table public.items (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 product_id uuid references public.item_products on delete set null,
 name text not null check (length(name) between 1 and 300),
 kind text not null default 'durable' check (kind in ('durable','consumable','digital','service','food','other')),
 qty numeric not null default 1 check (qty > 0), unit text,
 state text not null default 'received' check (state in ('ordered','shipping','received','in_use','stored','used_up','sold','given','discarded','returned')),
 location text, serial text,
 acquired_at timestamptz, paid_amount numeric, currency text,
 warranty_until date, reorder_every_days integer check (reorder_every_days between 1 and 3650),
 note text, ended_at date, end_note text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
comment on table public.items is '내 물건 = 내가 가진(가졌던) 것 하나(특수 정보). 사람이 고침.
layer=app; kind=curated; source=item_sources+사람 입력; writer=item_accept()+작업공간; pii=medium; status=active';

create table public.item_source_links (
 item_id uuid not null references public.items on delete cascade,
 source_id uuid not null references public.item_sources on delete cascade,
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 primary key (item_id, source_id),
 unique (source_id)                       -- 출처 줄 하나는 물건 하나에만
);
create index items_product on public.items(product_id);
create index item_sources_review on public.item_sources(user_id, review);

do $$ declare t text; begin
 foreach t in array array['item_products','item_sources','items','item_source_links'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format($p$create policy %I on public.%I for all to authenticated
    using (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true')
    with check (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true')$p$, t||'_self', t);
  execute format('revoke all on public.%I from public, anon, authenticated', t);
 end loop; end $$;

grant select on public.item_products, public.item_sources, public.items, public.item_source_links to authenticated;
grant update (name, brand, spec, default_warranty_months) on public.item_products to authenticated;
grant update (name, kind, qty, unit, state, location, serial, warranty_until, reorder_every_days, note, ended_at, end_note) on public.items to authenticated;
grant insert (name, kind, qty, unit, state, location, serial, acquired_at, paid_amount, currency, warranty_until, note) on public.items to authenticated;

create function public.items_touch() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at := now(); return new; end $$;
create trigger items_touch before update on public.items for each row execute function public.items_touch();

-- 후보 확인: 출처 줄들을 물건 하나로 받기. p_item_id가 있으면 기존 물건에 붙이기(카디널리티 줄이기).
create function public.item_accept(p_source_ids uuid[], p_item_id uuid default null, p_name text default null, p_kind text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid(); s public.item_sources; pid uuid; iid uuid; n integer;
begin
 if not coalesce((auth.jwt()->'app_metadata'->'blog_admin')='true'::jsonb, false) then raise exception 'Not authorized'; end if;
 if coalesce(array_length(p_source_ids,1),0) not between 1 and 200 then raise exception 'Pick 1-200 source rows'; end if;
 select count(*) into n from public.item_sources where id = any(p_source_ids) and user_id = uid and review = 'pending';
 if n <> array_length(p_source_ids,1) then raise exception 'Source rows must be yours and pending'; end if;
 if p_kind is not null and p_kind not in ('durable','consumable','digital','service','food','other') then raise exception 'Invalid kind'; end if;
 if p_item_id is not null then
   select id into iid from public.items where id = p_item_id and user_id = uid for update;
   if iid is null then raise exception 'Item not found'; end if;
 else
   select * into s from public.item_sources where id = any(p_source_ids) order by ordered_at nulls last, id limit 1;
   insert into public.item_products(user_id, product_key, key_basis, name)
     values (uid, coalesce(s.product_key, 'manual:'||s.id), coalesce(s.product_key_basis, 'manual'), coalesce(nullif(s.product_name,''), '이름 없음'))
     on conflict (user_id, product_key) do update set product_key = excluded.product_key
     returning id into pid;
   insert into public.items(user_id, product_id, name, kind, qty, state, acquired_at, paid_amount, currency)
     select uid, pid, coalesce(nullif(p_name,''), s.product_name, '이름 없음'), coalesce(p_kind, 'durable'),
            coalesce((select sum(qty) from public.item_sources where id = any(p_source_ids)), 1),
            case when (select bool_and(delivered_at is not null) from public.item_sources where id = any(p_source_ids)) then 'received' else 'ordered' end,
            (select min(ordered_at) from public.item_sources where id = any(p_source_ids)),
            (select sum(line_amount) from public.item_sources where id = any(p_source_ids)), s.currency
     returning id into iid;
 end if;
 insert into public.item_source_links(item_id, source_id, user_id) select iid, unnest(p_source_ids), uid;
 update public.item_sources set review = 'accepted' where id = any(p_source_ids);
 return iid;
end $$;

-- 후보 무시 / 되돌리기
create function public.item_set_review(p_source_ids uuid[], p_review text) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not coalesce((auth.jwt()->'app_metadata'->'blog_admin')='true'::jsonb, false) then raise exception 'Not authorized'; end if;
 if p_review not in ('pending','ignored') then raise exception 'Invalid review'; end if;
 update public.item_sources s set review = p_review
  where s.id = any(p_source_ids) and s.user_id = auth.uid() and s.review in ('pending','ignored','cancelled')
    and not exists (select 1 from public.item_source_links l where l.source_id = s.id);
 get diagnostics n = row_count; return n;
end $$;

revoke all on function public.item_accept(uuid[],uuid,text,text), public.item_set_review(uuid[],text) from public, anon, authenticated, service_role;
grant execute on function public.item_accept(uuid[],uuid,text,text), public.item_set_review(uuid[],text) to authenticated;

-- 물건마다 구매 기록 모아 보기(붙인 출처 줄 기준). 저장값이 아니라 계산.
create view public.item_purchase_summary with (security_invoker = true) as
select i.id as item_id, count(s.id) as purchases, sum(s.line_amount) as total_paid,
       min(s.ordered_at) as first_bought, max(s.ordered_at) as last_bought, max(s.delivered_at) as last_delivered
from public.items i
left join public.item_source_links l on l.item_id = i.id
left join public.item_sources s on s.id = l.source_id
group by i.id;
revoke all on public.item_purchase_summary from public, anon, authenticated;
grant select on public.item_purchase_summary to authenticated;
