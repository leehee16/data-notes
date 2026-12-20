-- 물건 대장 v2: 보유 여부(있음/없음/오는 중/모름)와 없는 사유, 물건 상태, 나눠 받기·떼어 내기 (hojin-apps)
-- 보유 여부는 items.state에서 나옴. 있음=received,in_use,stored / 오는 중=ordered,shipping /
-- 없음=used_up,given,sold,discarded,lost,returned / 모름=unknown.
alter table public.items drop constraint items_state_check;
alter table public.items add constraint items_state_check check (state in
  ('ordered','shipping','received','in_use','stored','used_up','sold','given','discarded','returned','lost','unknown'));
alter table public.items add column condition text check (condition is null or condition in ('new','good','fair','worn','broken'));
comment on column public.items.condition is '물건 상태: new 새것, good 좋음, fair 보통, worn 낡음, broken 고장';
grant update (condition) on public.items to authenticated;
grant insert (condition) on public.items to authenticated;

-- 출처 줄 하나를 여러 물건이 나눠 가질 수 있게(몫 share). 같은 줄의 몫 합은 1 이하(함수에서 지킴).
alter table public.item_source_links drop constraint item_source_links_source_id_key;
alter table public.item_source_links add column share numeric not null default 1 check (share > 0 and share <= 1);
create index item_source_links_source on public.item_source_links(source_id);

create or replace view public.item_purchase_summary with (security_invoker = true) as
select i.id as item_id, count(s.id) as purchases, sum(s.line_amount * l.share) as total_paid,
       min(s.ordered_at) as first_bought, max(s.ordered_at) as last_bought, max(s.delivered_at) as last_delivered
from public.items i
left join public.item_source_links l on l.item_id = i.id
left join public.item_sources s on s.id = l.source_id
group by i.id;

drop function public.item_accept(uuid[],uuid,text,text);
create function public.item_accept(p_source_ids uuid[], p_item_id uuid default null, p_name text default null, p_kind text default null, p_split boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid(); s public.item_sources; p public.item_products; iid uuid; first_id uuid; n integer; total_qty numeric; parts integer := 1; k integer; total_paid numeric; each_paid numeric;
begin
 if not coalesce((auth.jwt()->'app_metadata'->'blog_admin')='true'::jsonb, false) then raise exception 'Not authorized'; end if;
 if coalesce(array_length(p_source_ids,1),0) not between 1 and 200 then raise exception 'Pick 1-200 source rows'; end if;
 select count(*) into n from public.item_sources where id = any(p_source_ids) and user_id = uid and review = 'pending';
 if n <> array_length(p_source_ids,1) then raise exception 'Source rows must be yours and pending'; end if;
 if p_kind is not null and p_kind not in ('durable','consumable','digital','service','food','other') then raise exception 'Invalid kind'; end if;
 select coalesce(sum(qty),1) into total_qty from public.item_sources where id = any(p_source_ids);
 if p_item_id is not null then
   if p_split then raise exception 'Cannot split while attaching'; end if;
   select id into iid from public.items where id = p_item_id and user_id = uid for update;
   if iid is null then raise exception 'Item not found'; end if;
   insert into public.item_source_links(item_id, source_id, user_id, share) select iid, unnest(p_source_ids), uid, 1;
   first_id := iid;
 else
   if p_split then
     if total_qty <> trunc(total_qty) or total_qty not between 2 and 20 then raise exception 'Split needs a whole quantity of 2-20'; end if;
     parts := total_qty::integer;
   end if;
   select * into s from public.item_sources where id = any(p_source_ids) order by ordered_at nulls last, id limit 1;
   insert into public.item_products(user_id, product_key, key_basis, name)
     values (uid, coalesce(s.product_key, 'manual:'||s.id), coalesce(s.product_key_basis, 'manual'), coalesce(nullif(s.product_name,''), '이름 없음'))
     on conflict (user_id, product_key) do update set product_key = excluded.product_key
     returning * into p;
   if p.enrich_status = 'suggested' then
     update public.item_products set enrich_status = 'confirmed' where id = p.id;
   end if;
   select sum(line_amount) into total_paid from public.item_sources where id = any(p_source_ids);
   each_paid := round(total_paid / parts, 2);
   for k in 1..parts loop
     insert into public.items(user_id, product_id, name, kind, qty, state, acquired_at, paid_amount, currency)
       select uid, p.id, coalesce(nullif(p_name,''), p.short_name, s.product_name, '이름 없음'), coalesce(p_kind, p.kind_hint, 'durable'),
              case when parts > 1 then 1 else total_qty end,
              case when (select bool_and(delivered_at is not null) from public.item_sources where id = any(p_source_ids)) then 'received' else 'ordered' end,
              (select min(ordered_at) from public.item_sources where id = any(p_source_ids)),
              case when k < parts then each_paid else total_paid - each_paid * (parts - 1) end, s.currency
       returning id into iid;
     insert into public.item_source_links(item_id, source_id, user_id, share) select iid, unnest(p_source_ids), uid, 1.0 / parts;
     if first_id is null then first_id := iid; end if;
   end loop;
 end if;
 update public.item_sources set review = 'accepted' where id = any(p_source_ids);
 return first_id;
end $$;

-- 받은 물건에서 p_count개를 떼어 새 물건으로(예: 두 장 중 한 장은 선물). 금액과 출처 몫도 나눔.
create function public.item_split(p_item_id uuid, p_count integer default 1)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid(); i public.items; nid uuid; ratio numeric; moved numeric;
begin
 if not coalesce((auth.jwt()->'app_metadata'->'blog_admin')='true'::jsonb, false) then raise exception 'Not authorized'; end if;
 select * into i from public.items where id = p_item_id and user_id = uid for update;
 if i.id is null then raise exception 'Item not found'; end if;
 if p_count is null or p_count < 1 or i.qty <> trunc(i.qty) or p_count >= i.qty then raise exception 'Count must be 1 to qty-1 of a whole quantity'; end if;
 ratio := p_count / i.qty;
 moved := round(i.paid_amount * ratio, 2);
 insert into public.items(user_id, product_id, name, kind, qty, unit, state, location, acquired_at, paid_amount, currency, warranty_until, reorder_every_days, tags, condition)
   values (uid, i.product_id, i.name, i.kind, p_count, i.unit, i.state, i.location, i.acquired_at, moved, i.currency, i.warranty_until, i.reorder_every_days, i.tags, i.condition)
   returning id into nid;
 insert into public.item_source_links(item_id, source_id, user_id, share)
   select nid, source_id, uid, share * ratio from public.item_source_links where item_id = i.id;
 update public.item_source_links set share = share * (1 - ratio) where item_id = i.id;
 update public.items set qty = qty - p_count, paid_amount = paid_amount - moved where id = i.id;
 return nid;
end $$;

revoke all on function public.item_accept(uuid[],uuid,text,text,boolean), public.item_split(uuid,integer) from public, anon, authenticated, service_role;
grant execute on function public.item_accept(uuid[],uuid,text,text,boolean), public.item_split(uuid,integer) to authenticated;
