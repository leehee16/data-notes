-- 물건 대장 v1: 제품 보강(짧은 이름·별칭·분류·태그·설명) + 내 물건 태그 (hojin-apps)
-- 보강 값은 Claude가 제안(enrich_status=suggested)하고, 호진이 작업공간에서 받거나 고치면 confirmed.

alter table public.item_products
 add column short_name text check (short_name is null or length(short_name) between 1 and 80),
 add column aliases text[] not null default '{}' check (cardinality(aliases) <= 12),
 add column category text check (category is null or category in (
   '공구','전자기기','컴퓨터·주변기기','가전','주방','생활용품','청소·세탁','욕실·위생','가구·인테리어',
   '의류','신발·가방·잡화','식품','건강·의약','뷰티','문구·사무','취미·운동','자동차','반려동물',
   '디지털 콘텐츠','서비스','기타')),
 add column subcategory text check (subcategory is null or length(subcategory) between 1 and 40),
 add column tags text[] not null default '{}' check (cardinality(tags) <= 12),
 add column description text check (description is null or length(description) between 1 and 300),
 add column model text check (model is null or length(model) between 1 and 120),
 add column kind_hint text check (kind_hint is null or kind_hint in ('durable','consumable','digital','service','food','other')),
 add column enrich_status text not null default 'none' check (enrich_status in ('none','suggested','confirmed')),
 add column enrich_basis text check (enrich_basis is null or enrich_basis in ('name','web','user')),
 add column enrich_note text check (enrich_note is null or length(enrich_note) <= 500),
 add column enriched_at timestamptz;
comment on column public.item_products.enrich_status is 'none=보강 전, suggested=Claude 제안(확인 전), confirmed=호진 확인';
comment on column public.item_products.enrich_basis is 'name=상품명만 보고, web=검색으로 확인, user=호진이 고침';

alter table public.items add column tags text[] not null default '{}' check (cardinality(tags) <= 12);

grant update (short_name, aliases, category, subcategory, tags, description, model, kind_hint, enrich_status, enrich_basis) on public.item_products to authenticated;
grant update (tags) on public.items to authenticated;
grant insert (tags) on public.items to authenticated;

-- 후보마다 제품을 미리 만듦(보강 값을 받기 전에 붙일 곳). 이름은 가장 최근 줄의 상품명.
insert into public.item_products (user_id, product_key, key_basis, name)
select distinct on (s.user_id, s.product_key) s.user_id, s.product_key,
       case when s.product_key_basis in ('platform_ref','name_match','manual') then s.product_key_basis else 'manual' end,
       coalesce(nullif(s.product_name,''), '이름 없음')
from public.item_sources s
where s.product_key is not null
order by s.user_id, s.product_key, s.ordered_at desc nulls last, s.id
on conflict (user_id, product_key) do nothing;

-- 받기: 물건 이름·종류 기본값을 제품 보강 값에서. 받으면 제안을 확정으로.
create or replace function public.item_accept(p_source_ids uuid[], p_item_id uuid default null, p_name text default null, p_kind text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid(); s public.item_sources; p public.item_products; iid uuid; n integer;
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
     returning * into p;
   if p.enrich_status = 'suggested' then
     update public.item_products set enrich_status = 'confirmed' where id = p.id;
   end if;
   insert into public.items(user_id, product_id, name, kind, qty, state, acquired_at, paid_amount, currency)
     select uid, p.id, coalesce(nullif(p_name,''), p.short_name, s.product_name, '이름 없음'), coalesce(p_kind, p.kind_hint, 'durable'),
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
revoke all on function public.item_accept(uuid[],uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.item_accept(uuid[],uuid,text,text) to authenticated;
