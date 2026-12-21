-- 물건 v9: 제품별 크기(g/ml)·묶음 수·묶음 안 개수. 호진 님이 물건 화면 "고치기"에서 고친다.
-- 처음 값은 구매 줄 글(이름·옵션)에서 읽고, 새 제품이 생길 때도 같은 규칙으로 채운다.
alter table public.item_products
  add column if not exists size_value numeric check (size_value > 0),
  add column if not exists size_unit text check (size_unit in ('g','ml')),
  add column if not exists pack_count numeric check (pack_count > 0),
  add column if not exists inner_count numeric check (inner_count > 0);
grant update (size_value, size_unit, pack_count, inner_count) on public.item_products to authenticated;

create or replace function public.item_size_parse(p_name text, p_detail text,
  out size_value numeric, out size_unit text, out pack_count numeric, out inner_count numeric)
language plpgsql immutable set search_path to '' as $f$
declare m text[];
  sz constant text := '([0-9]+(?:\.[0-9]+)?)\s*(kg|KG|Kg|g|G|mg|ml|mL|ML|L|l)(?![a-zA-Z가-힣])';
  ic constant text := '([0-9]+)\s*(개입|매입|매|입|p|P|정|포)(?![a-zA-Z가-힣])';
begin
  m := coalesce(regexp_match(p_detail, sz), regexp_match(p_name, sz));
  if m is not null then
    size_value := case lower(m[2]) when 'kg' then m[1]::numeric*1000 when 'mg' then m[1]::numeric/1000
                  when 'l' then m[1]::numeric*1000 else m[1]::numeric end;
    size_unit := case when lower(m[2]) in ('kg','g','mg') then 'g' else 'ml' end;
    if size_value <= 0 then size_value := null; size_unit := null; end if;
  end if;
  select nullif(x.m[1]::numeric, 0) into pack_count
    from regexp_matches(coalesce(p_detail, ''), '([0-9]+)\s*(개|팩|세트|박스|켤레|병|캔|봉|롤|통)(?![입a-zA-Z가-힣])', 'g') with ordinality x(m, ord)
    order by x.ord desc limit 1;
  m := coalesce(regexp_match(p_detail, ic), regexp_match(p_name, ic));
  inner_count := nullif(m[1]::numeric, 0);
end $f$;

-- 제품의 구매 줄들에서 가장 많이 나온 값(같으면 최근 줄).
create or replace function public.item_size_guess(p_user uuid, p_product_key text,
  out size_value numeric, out size_unit text, out pack_count numeric, out inner_count numeric)
language sql stable set search_path to '' as $f$
  with l as (
    select s.ordered_at, z.* from public.item_sources s
    cross join lateral public.item_size_parse(s.product_name, s.product_detail) z
    where s.user_id = p_user and s.product_key = p_product_key)
  select (select l.size_value from l where l.size_value is not null group by l.size_value, l.size_unit order by count(*) desc, max(l.ordered_at) desc nulls last limit 1),
         (select l.size_unit from l where l.size_value is not null group by l.size_value, l.size_unit order by count(*) desc, max(l.ordered_at) desc nulls last limit 1),
         (select l.pack_count from l where l.pack_count is not null group by 1 order by count(*) desc, max(l.ordered_at) desc nulls last limit 1),
         (select l.inner_count from l where l.inner_count is not null group by 1 order by count(*) desc, max(l.ordered_at) desc nulls last limit 1)
$f$;

create or replace function public.item_products_size_fill() returns trigger
language plpgsql set search_path to '' as $f$
declare g record;
begin
  if new.size_value is null and new.pack_count is null and new.inner_count is null then
    g := public.item_size_guess(new.user_id, new.product_key);
    new.size_value := g.size_value; new.size_unit := g.size_unit;
    new.pack_count := g.pack_count; new.inner_count := g.inner_count;
  end if;
  return new;
end $f$;
drop trigger if exists item_products_size_fill on public.item_products;
create trigger item_products_size_fill before insert on public.item_products
  for each row execute function public.item_products_size_fill();

update public.item_products p set size_value = g.size_value, size_unit = g.size_unit, pack_count = g.pack_count, inner_count = g.inner_count
from public.item_products q cross join lateral public.item_size_guess(q.user_id, q.product_key) g
where p.id = q.id and p.size_value is null and p.pack_count is null and p.inner_count is null;
