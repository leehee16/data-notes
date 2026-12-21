-- 물건 v10
-- 1) 물건 카드의 소유 여부에서 "인식하지 않음": 물건을 빼고, 그 물건에만 붙어 있던 구매 줄을 '인식하지 않음'(ignored)으로.
create or replace function public.item_ignore(p_item_id uuid) returns integer
language plpgsql security definer set search_path to '' as $f$
declare uid uuid := auth.uid(); srcs uuid[]; n integer;
begin
  if not coalesce((auth.jwt()->'app_metadata'->'blog_admin') = 'true'::jsonb, false) then raise exception 'Not authorized'; end if;
  if not exists (select 1 from public.items where id = p_item_id and user_id = uid) then raise exception 'Item not found'; end if;
  select coalesce(array_agg(source_id), '{}') into srcs from public.item_source_links where item_id = p_item_id and user_id = uid;
  delete from public.items where id = p_item_id and user_id = uid;
  update public.item_sources s set review = 'ignored'
   where s.id = any(srcs) and s.user_id = uid
     and not exists (select 1 from public.item_source_links l where l.source_id = s.id);
  get diagnostics n = row_count;
  return n;
end $f$;
revoke all on function public.item_ignore(uuid) from public, anon;
grant execute on function public.item_ignore(uuid) to authenticated;

-- 2) 2026-12-21 호진 님 요청 "소비재의 경우 없는 경우가 태반일건데 일단 전부 없음 처리하고 넘겨줘".
--    소비재 = 제품 종류(kind_hint)가 소모품(consumable)·음식(food).
--    (가) 이미 받은 물건 중 종류가 소모품·음식이고 '소유함'인 것 → 소유하지 않음. 손으로 고친 흔적(updated_at)이 있는 물건은 둔다.
update public.items set have = false
 where kind in ('consumable','food') and have and updated_at <= created_at + interval '5 seconds';
--    (나) 후보 중 제품 종류가 소모품·음식인 줄 → 제품마다 한 물건으로 '소유하지 않음'으로 받기(화면의 "소유하지 않음" 버튼과 같은 결과).
with g as (
  select s.user_id, p.id pid, p.kind_hint, p.short_name,
         array_agg(s.id order by s.ordered_at nulls last, s.id) ids,
         coalesce(sum(s.qty), 1) q, sum(s.line_amount) paid, min(s.ordered_at) at,
         (array_agg(s.currency order by s.ordered_at nulls last, s.id))[1] cur,
         (array_agg(s.product_name order by s.ordered_at nulls last, s.id))[1] nm
    from public.item_sources s
    join public.item_products p on p.user_id = s.user_id and p.product_key = s.product_key
   where s.review = 'pending' and p.kind_hint in ('consumable','food')
   group by s.user_id, p.id, p.kind_hint, p.short_name
), ins as (
  insert into public.items(user_id, product_id, name, kind, qty, have, acquired_at, paid_amount, currency)
  select user_id, pid, coalesce(short_name, nullif(nm, ''), '이름 없음'), kind_hint, q, false, at, paid, coalesce(cur, 'KRW') from g
  returning id, product_id
), lk as (
  insert into public.item_source_links(item_id, source_id, user_id, share)
  select ins.id, unnest(g.ids), g.user_id, 1 from ins join g on g.pid = ins.product_id
  returning source_id
)
update public.item_sources set review = 'accepted' where id in (select source_id from lk);
