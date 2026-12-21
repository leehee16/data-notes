-- things v5: 보유는 있음/없음 둘만, 없으면 사유를 자유 글로(호진 2026-12-21 "enum말고").
-- 1단계(지금): 새 열 추가, 함수가 새 열을 씀. 옛 열(state, condition, location, ended_at)은 운영 화면이 바뀐 뒤 2단계에서 지움.
alter table public.items add column if not exists have boolean not null default true,
  add column if not exists gone_reason text check (gone_reason is null or length(gone_reason) <= 200);
update public.items set have = state not in ('used_up','given','discarded','sold','lost','returned')
  where have <> (state not in ('used_up','given','discarded','sold','lost','returned'));

create or replace function public.item_accept(p_source_ids uuid[], p_item_id uuid default null, p_name text default null, p_kind text default null, p_split boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid(); s public.item_sources; p public.item_products; line public.item_sources; iid uuid; first_id uuid; n integer;
        total_qty numeric; total_paid numeric; k integer; lq integer; each_paid numeric;
begin
 if not coalesce((auth.jwt()->'app_metadata'->'blog_admin')='true'::jsonb, false) then raise exception 'Not authorized'; end if;
 if coalesce(array_length(p_source_ids,1),0) not between 1 and 200 then raise exception 'Pick 1-200 source rows'; end if;
 select count(*) into n from public.item_sources where id = any(p_source_ids) and user_id = uid and review = 'pending';
 if n <> array_length(p_source_ids,1) then raise exception 'Source rows must be yours and pending'; end if;
 if p_kind is not null and p_kind not in ('durable','consumable','digital','service','food','other') then raise exception 'Invalid kind'; end if;
 select coalesce(sum(qty),1), sum(line_amount) into total_qty, total_paid from public.item_sources where id = any(p_source_ids);
 if p_item_id is not null then
   if p_split then raise exception 'Cannot split while attaching'; end if;
   select id into iid from public.items where id = p_item_id and user_id = uid for update;
   if iid is null then raise exception 'Item not found'; end if;
   insert into public.item_source_links(item_id, source_id, user_id, share) select iid, unnest(p_source_ids), uid, 1;
   first_id := iid;
 else
   if p_split then
     if total_qty <> trunc(total_qty) or total_qty not between 2 and 20 then raise exception 'Split needs a whole quantity of 2-20'; end if;
     if exists (select 1 from public.item_sources where id = any(p_source_ids) and (qty is null or qty <> trunc(qty) or qty < 1)) then
       raise exception 'Split needs whole quantities on every line'; end if;
   end if;
   select * into s from public.item_sources where id = any(p_source_ids) order by ordered_at nulls last, id limit 1;
   insert into public.item_products(user_id, product_key, key_basis, name)
     values (uid, coalesce(s.product_key, 'manual:'||s.id), coalesce(s.product_key_basis, 'manual'), coalesce(nullif(s.product_name,''), '이름 없음'))
     on conflict (user_id, product_key) do update set product_key = excluded.product_key
     returning * into p;
   if p.enrich_status = 'suggested' then
     update public.item_products set enrich_status = 'confirmed' where id = p.id;
   end if;
   if not p_split then
     insert into public.items(user_id, product_id, name, kind, qty, have, acquired_at, paid_amount, currency)
       select uid, p.id, coalesce(nullif(p_name,''), p.short_name, s.product_name, '이름 없음'), coalesce(p_kind, p.kind_hint, 'durable'),
              total_qty, true, (select min(ordered_at) from public.item_sources where id = any(p_source_ids)), total_paid, s.currency
       returning id into first_id;
     insert into public.item_source_links(item_id, source_id, user_id, share) select first_id, unnest(p_source_ids), uid, 1;
   else
     for line in select * from public.item_sources where id = any(p_source_ids) order by ordered_at nulls last, product_detail nulls last, id loop
       lq := line.qty::integer;
       each_paid := round(line.line_amount / lq, 2);
       for k in 1..lq loop
         insert into public.items(user_id, product_id, name, kind, qty, have, acquired_at, paid_amount, currency)
           values (uid, p.id, coalesce(nullif(p_name,''), p.short_name, s.product_name, '이름 없음'), coalesce(p_kind, p.kind_hint, 'durable'),
                   1, true, line.ordered_at,
                   case when k < lq then each_paid else line.line_amount - each_paid * (lq - 1) end, coalesce(line.currency, s.currency))
           returning id into iid;
         insert into public.item_source_links(item_id, source_id, user_id, share) values (iid, line.id, uid, 1.0 / lq);
         if first_id is null then first_id := iid; end if;
       end loop;
     end loop;
   end if;
 end if;
 update public.item_sources set review = 'accepted' where id = any(p_source_ids);
 return first_id;
end $$;

create or replace function public.item_split(p_item_id uuid, p_count integer default 1)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid(); i public.items; nid uuid; ratio numeric; moved numeric;
begin
 if not coalesce((auth.jwt()->'app_metadata'->'blog_admin')='true'::jsonb, false) then raise exception 'Not authorized'; end if;
 select * into i from public.items where id = p_item_id and user_id = uid for update;
 if i.id is null then raise exception 'Item not found'; end if;
 if p_count is null or p_count < 1 or i.qty <> trunc(i.qty) or p_count >= i.qty then raise exception 'Count must be 1 to qty-1 of a whole quantity'; end if;
 ratio := p_count / i.qty;
 moved := round(i.paid_amount * ratio, 2);
 insert into public.items(user_id, product_id, name, kind, qty, unit, have, gone_reason, acquired_at, paid_amount, currency, warranty_until, reorder_every_days, tags)
   values (uid, i.product_id, i.name, i.kind, p_count, i.unit, i.have, i.gone_reason, i.acquired_at, moved, i.currency, i.warranty_until, i.reorder_every_days, i.tags)
   returning id into nid;
 insert into public.item_source_links(item_id, source_id, user_id, share)
   select nid, source_id, uid, share * ratio from public.item_source_links where item_id = i.id;
 update public.item_source_links set share = share * (1 - ratio) where item_id = i.id;
 update public.items set qty = qty - p_count, paid_amount = paid_amount - moved where id = i.id;
 return nid;
end $$;
revoke all on function public.item_accept(uuid[],uuid,text,text,boolean), public.item_split(uuid,integer) from public, anon, authenticated, service_role;
grant execute on function public.item_accept(uuid[],uuid,text,text,boolean), public.item_split(uuid,integer) to authenticated;
