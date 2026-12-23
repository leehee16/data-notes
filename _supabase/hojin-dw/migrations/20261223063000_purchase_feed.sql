-- 구매 연결 결제 중심 화면 (2026-12-23). 한 번에 1년치를 읽지 않고 2주씩 읽는다.
-- purchase_board 는 그대로 두고, 그 위에 '어느 2주를 읽을지'와 주문·배송을 아는지를 얹는다.
-- p_filter: all | no_order | no_delivery | issues. p_before 는 미만 날짜, p_since 를 주면 그날부터 다시 읽는다(저장 뒤 새로 고침).
-- 같이 고침: purchase_members 의 '추정' 표시를 줄마다 다시 읽던 것을 한 번에 모은다(결과는 같고 4.9초 → 0.1초).
create or replace view timeline_silver.purchase_members as
with recursive base as (
  select l.order_key a, l.linked_order_key b,
         l.estimated and not exists (select 1 from timeline_silver.link_decisions d
           where d.a = least(l.order_key, l.linked_order_key) and d.b = greatest(l.order_key, l.linked_order_key)
             and d.decision = 'confirm') as estimated
  from timeline_silver.order_links l
  where l.link_type = 'same_purchase'
    and not exists (select 1 from timeline_silver.link_decisions d
      where d.a = least(l.order_key, l.linked_order_key) and d.b = greatest(l.order_key, l.linked_order_key)
        and d.decision = 'detach')
  union all
  select d.a, d.b, d.estimated from timeline_silver.link_decisions d where d.decision = 'attach'
), edges as (
  select a, b, estimated from base
  union
  select b, a, estimated from base
), reach(start, node) as (
  select o.order_key, o.order_key from timeline_silver.orders o
  union
  select r.start, e.b from reach r join edges e on e.a = r.node
), comp as (
  select start as order_key, min(node) as purchase_id from reach group by start
), ranked as (
  select o.order_key, c.purchase_id,
         case when o.source = any (array['coupang', 'naverpay', 'taobao']) then 1
              when o.mail_kind = 'payment' then 2 else 3 end as src_rank
  from timeline_silver.orders o join comp c using (order_key)
), est as (
  select e.a as order_key, bool_or(e.estimated) as estimated
  from edges e join comp x on x.order_key = e.b
  group by e.a
)
select purchase_id, order_key, src_rank,
       order_key = first_value(order_key) over (partition by purchase_id order by src_rank, order_key) as is_canonical,
       count(*) over (partition by purchase_id) as members,
       coalesce(est.estimated, false) as link_estimated
from ranked r left join est using (order_key);

create or replace function timeline_gold.purchase_feed(
  p_before date, p_filter text default 'all', p_since date default null, p_days integer default 14)
returns jsonb language sql stable set search_path to '' as $f$
with today as materialized (
  select (now() at time zone 'Asia/Seoul')::date as d
), pm as materialized (
  select purchase_id, order_key, is_canonical, link_estimated from timeline_silver.purchase_members
), od as materialized (
  select pm.purchase_id, pm.is_canonical, o.order_key, o.source, o.mail_kind,
         coalesce(o.ordered_date, (o.ordered_at at time zone 'Asia/Seoul')::date) as day
  from pm join timeline_silver.orders o using (order_key)
), ord as materialized (  -- 주문 기록(쇼핑몰 주문·주문 메일)이 있는 구매
  select purchase_id, min(day) as day from od
  where source = any (array['coupang', 'naverpay', 'taobao']) or mail_kind = 'order'
  group by 1
), ship as materialized (  -- 구매마다 가장 나아간 배송 상태 하나
  select distinct on (w.purchase_id) w.purchase_id, w.kind, w.day
  from (
    select max(t.purchase_id) over (partition by t.order_key) as purchase_id, t.kind, t.day
    from (
      select order_key, purchase_id, null::text as kind, null::date as day from pm
      union all
      select order_key, null, event_type, coalesce((event_at at time zone 'Asia/Seoul')::date, event_date)
      from timeline_silver.order_events
      where event_type = any (array['delivered', 'shipped', 'delivery_tomorrow', 'delivery_scheduled',
                                    'shipping_delayed', 'returned', 'return_requested', 'exchange'])
      union all
      select order_key, null, 'shipped', shipped_date from timeline_silver.shipments where order_key is not null
    ) t
  ) w
  where w.kind is not null and w.purchase_id is not null
  order by w.purchase_id,
    case w.kind when 'returned' then 1 when 'return_requested' then 2 when 'exchange' then 3 when 'delivered' then 4
      when 'delivery_tomorrow' then 5 when 'delivery_scheduled' then 6 when 'shipping_delayed' then 7 else 8 end,
    w.day desc nulls last
), il as materialized (
  select * from timeline_gold.item_lines
), flags as materialized (  -- 구매마다 한 줄: 날짜, 주문·배송을 모르는지, '확인할 것'(purchase_board 와 같은 조건)인지
  select u.purchase_id, max(u.canon_day) as day,
         coalesce(sum(u.amount), 0) > 0 and not coalesce(bool_or(u.has_order), false) as no_order,
         coalesce(sum(u.amount), 0) > 0 and not coalesce(bool_or(u.has_ship), false) as no_delivery,
         coalesce(min(u.state), case when count(u.amount) = 0 then 'no_payment' else 'no_lines' end) in ('mismatch', 'no_payment')
           or coalesce(bool_or(u.estimated), false) as issue
  from (
    select purchase_id, case when is_canonical then day end as canon_day,
           source = any (array['coupang', 'naverpay', 'taobao']) or mail_kind = 'order' as has_order,
           null::boolean as has_ship, null::numeric as amount, null::text as state, null::boolean as estimated from od
    union all select purchase_id, null, null, true, null, null, null from ship
    union all select purchase_id, null, null, null, amount, null, null from timeline_silver.payment_events
    union all select purchase_id, null, null, null, null, check_state, null from il
    union all select purchase_id, null, null, null, null, null, link_estimated from pm
  ) u
  group by u.purchase_id
  having max(u.canon_day) is not null
), pick as materialized (
  select f.purchase_id, f.day from flags f, today
  where f.day < p_before and (
    p_filter = 'all'
    or (f.day >= today.d - 364 and (
          (p_filter = 'no_order' and f.no_order)
       or (p_filter = 'no_delivery' and f.no_delivery)
       or (p_filter = 'issues' and f.issue))))
), win as materialized (
  select coalesce(p_since, max(day) - (greatest(p_days, 1) - 1)) as start from pick
), sel as materialized (
  select pick.purchase_id from pick, win where pick.day >= win.start
), board as materialized (
  select e, e->>'purchase_id' as purchase_id
  from win, jsonb_array_elements(
    case when win.start is null or win.start >= p_before then '[]'::jsonb
         else timeline_gold.purchase_board(win.start, p_before, false) end) e
), lines as materialized (
  select l.purchase_id,
         jsonb_agg(jsonb_build_object('order_key', l.order_key, 'line_no', l.line_no, 'name', l.product_name,
           'detail', l.product_detail, 'qty', l.qty, 'paid', l.paid_amount, 'currency', l.currency,
           'cancelled', l.cancelled_line) order by l.order_key, l.line_no) as rows
  from il l join sel using (purchase_id)
  group by 1
)
select jsonb_build_object(
  'purchases', coalesce((
    select jsonb_agg(b.e || jsonb_build_object(
             'has_order', o.purchase_id is not null,
             'order_day', o.day,
             'delivery', case when s.purchase_id is not null then jsonb_build_object('type', s.kind, 'day', s.day) end,
             'lines', coalesce(l.rows, '[]'::jsonb))
           order by b.e->>'day' desc, b.e->>'at' desc nulls last, b.purchase_id)
    from board b
    join sel using (purchase_id)
    left join ord o on o.purchase_id = b.purchase_id
    left join ship s on s.purchase_id = b.purchase_id
    left join lines l on l.purchase_id = b.purchase_id), '[]'::jsonb),
  'next_before', (select win.start from win where exists (select 1 from pick where pick.day < win.start)),
  'counts', (
    select jsonb_build_object('total', count(*), 'no_order', count(*) filter (where no_order),
                              'no_delivery', count(*) filter (where no_delivery))
    from flags, today where flags.day >= today.d - 364))
$f$;

revoke all on function timeline_gold.purchase_feed(date, text, date, integer) from public, anon, authenticated;
