-- things v4: 구매 횟수는 주문 수로, 옵션은 줄마다, 나눠 받기는 줄마다 한 개씩.
-- 1) 이름 키에 한자도 넣기(한자만 있는 타오바오 이름이 'name:' 하나로 뭉치던 것 고침)
create temp table rekey as
select id, product_key old_key,
       'name:'||lower(regexp_replace(coalesce(product_name,''),'[^가-힣a-zA-Z0-9一-鿿]+','','g')) new_key
from public.item_sources where product_key like 'name:%';
-- 1:1로 바뀌는 키는 제품 행도 같이 바꿈('name:' 하나만 여러 키로 갈라짐)
update public.item_products p set product_key = m.new_key
from (select old_key, min(new_key) new_key from rekey where old_key <> 'name:' group by old_key having count(distinct new_key) = 1) m
where p.product_key = m.old_key and m.new_key <> m.old_key;
-- 'name:' 제품(보강 값이 자전거 백미러)은 그 줄의 새 키로
update public.item_products p set product_key = r.new_key
from (select new_key from rekey r join public.item_sources s using(id)
      where r.old_key = 'name:' and s.product_name like '西骑者自行车后视镜%' limit 1) r
where p.product_key = 'name:';
update public.item_sources s set product_key = r.new_key from rekey r where s.id = r.id and s.product_key <> r.new_key;
update public.item_sources s set times_bought = t.n
from (select user_id, product_key, count(distinct order_key) n from public.item_sources group by 1,2) t
where s.user_id = t.user_id and s.product_key = t.product_key and s.product_key like 'name:%' and s.times_bought is distinct from t.n;

drop table rekey;

-- 2) 구매 횟수 = 서로 다른 주문 수, 옵션 목록 추가
create or replace view public.item_purchase_summary with (security_invoker = true) as
select i.id as item_id,
       count(distinct s.order_key) as purchases,
       round(sum(s.line_amount * l.share), 2) as total_paid,
       min(s.ordered_at) as first_bought,
       max(s.ordered_at) as last_bought,
       max(s.delivered_at) as last_delivered,
       coalesce(array_agg(distinct s.product_detail) filter (where nullif(s.product_detail,'') is not null), '{}') as options
from public.items i
left join public.item_source_links l on l.item_id = i.id
left join public.item_sources s on s.id = l.source_id
group by i.id;

-- 3) 나눠 받기: 줄마다 그 줄 수량만큼, 각 물건은 자기 줄(옵션) 하나에만 연결
create or replace function public.item_accept(p_source_ids uuid[], p_item_id uuid default null, p_name text default null, p_kind text default null, p_split boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid(); s public.item_sources; p public.item_products; line public.item_sources; iid uuid; first_id uuid; n integer;
        total_qty numeric; total_paid numeric; k integer; lq integer; each_paid numeric; state_v text; acq timestamptz;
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
   state_v := case when (select bool_and(delivered_at is not null) from public.item_sources where id = any(p_source_ids)) then 'received' else 'ordered' end;
   if not p_split then
     insert into public.items(user_id, product_id, name, kind, qty, state, acquired_at, paid_amount, currency)
       select uid, p.id, coalesce(nullif(p_name,''), p.short_name, s.product_name, '이름 없음'), coalesce(p_kind, p.kind_hint, 'durable'),
              total_qty, state_v, (select min(ordered_at) from public.item_sources where id = any(p_source_ids)), total_paid, s.currency
       returning id into first_id;
     insert into public.item_source_links(item_id, source_id, user_id, share) select first_id, unnest(p_source_ids), uid, 1;
   else
     for line in select * from public.item_sources where id = any(p_source_ids) order by ordered_at nulls last, product_detail nulls last, id loop
       lq := line.qty::integer;
       each_paid := round(line.line_amount / lq, 2);
       for k in 1..lq loop
         insert into public.items(user_id, product_id, name, kind, qty, state, acquired_at, paid_amount, currency)
           values (uid, p.id, coalesce(nullif(p_name,''), p.short_name, s.product_name, '이름 없음'), coalesce(p_kind, p.kind_hint, 'durable'),
                   1, state_v, line.ordered_at,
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
revoke all on function public.item_accept(uuid[],uuid,text,text,boolean) from public, anon, authenticated, service_role;
grant execute on function public.item_accept(uuid[],uuid,text,text,boolean) to authenticated;

-- 4) 이미 나눠 받은 물건: 각 물건을 자기 줄(옵션) 하나에만 연결. 두 줄 모두 수량 1이고 물건 수 = 줄 수인 경우만.
with pieces as (
  select l.item_id, i.created_at, array_agg(l.source_id order by l.source_id) srcs
  from public.item_source_links l join public.items i on i.id = l.item_id
  group by l.item_id, i.created_at having count(*) > 1 and bool_and(l.share < 1)
), sets as (
  select srcs, array_agg(item_id order by created_at, item_id) items from pieces group by srcs
), ok as (
  select st.srcs, st.items from sets st
  where array_length(st.items,1) = array_length(st.srcs,1)
    and (select bool_and(qty = 1) from public.item_sources where id = any(st.srcs))
), pairs as (
  select it.item_id, ln.source_id
  from ok,
       unnest(ok.items) with ordinality it(item_id, n)
       join lateral (select s.id source_id, row_number() over (order by s.product_detail nulls last, s.id) n
                     from public.item_sources s where s.id = any(ok.srcs)) ln on ln.n = it.n
), del as (
  delete from public.item_source_links l using pairs p
  where l.item_id = p.item_id and l.source_id <> p.source_id
  returning l.item_id
)
update public.item_source_links l set share = 1 from pairs p
where l.item_id = p.item_id and l.source_id = p.source_id;
