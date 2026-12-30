create or replace function public.item_add(p_name text, p_kind text default 'durable')
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); nm text := btrim(coalesce(p_name, '')); pid uuid; iid uuid;
begin
  if not coalesce((auth.jwt()->'app_metadata'->'blog_admin') = 'true'::jsonb, false) then raise exception 'Not authorized'; end if;
  if length(nm) not between 1 and 300 then raise exception 'Name must be 1-300 characters'; end if;
  if coalesce(p_kind, '') not in ('durable','consumable','digital','service','food','other') then raise exception 'Invalid kind'; end if;
  insert into public.item_products(user_id, product_key, key_basis, name, kind_hint)
    values (uid, 'manual:' || gen_random_uuid(), 'manual', nm, p_kind) returning id into pid;
  insert into public.items(user_id, product_id, name, kind, qty, have)
    values (uid, pid, nm, p_kind, 1, true) returning id into iid;
  return iid;
end $$;
revoke all on function public.item_add(text, text) from public, anon;
grant execute on function public.item_add(text, text) to authenticated;
