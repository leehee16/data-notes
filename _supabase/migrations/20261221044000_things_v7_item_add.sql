-- 구매 기록 없이 물건을 바로 등록(호진 2026-12-21 "물건이긴한데 없는걸 바로 등록할수있도록 버튼 하나").
-- 받는 값은 물건 카드에 이미 있는 이름과 종류뿐. 제품 줄(manual:<uuid>)도 함께 만들어 보강·조사를 그대로 쓸 수 있게 한다.
create or replace function public.item_add(p_name text, p_kind text default 'durable')
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); nm text := btrim(coalesce(p_name, '')); pid uuid; iid uuid;
begin
  if not coalesce((auth.jwt()->'app_metadata'->'blog_admin') = 'true'::jsonb, false) then raise exception 'Not authorized'; end if;
  if length(nm) not between 1 and 300 then raise exception 'Name must be 1-300 characters'; end if;
  if coalesce(p_kind, '') not in ('durable','consumable','digital','service','food','other') then raise exception 'Invalid kind'; end if;
  insert into public.item_products(user_id, product_key, key_basis, name, short_name, kind_hint)
    values (uid, 'manual:' || gen_random_uuid(), 'manual', nm, case when length(nm) <= 80 then nm end, p_kind) returning id into pid;
  insert into public.items(user_id, product_id, name, kind, qty, have)
    values (uid, pid, nm, p_kind, 1, true) returning id into iid;
  return iid;
end $$;
revoke all on function public.item_add(text, text) from public, anon;
grant execute on function public.item_add(text, text) to authenticated;
