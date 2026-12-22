-- 구매 연결 v1 (2026-12-22 호진 님 "주문,결제,상품,상태를 연결하고 관리하는 기능하나 런칭하자" → "좋아 그렇게 하자").
-- 날짜별로 구매 이벤트가 있고, 거기에 결제 기록(다른 출처의 같은 결제)과 상품이 붙는다.
-- 사람이 붙이고 떼고 맞다고 한 것은 link_decisions에 남고, 10분마다 도는 자동 연결보다 늘 앞선다.

create table if not exists timeline_silver.link_decisions (
  a text not null,
  b text not null,
  decision text not null check (decision in ('attach', 'detach', 'confirm')),
  estimated boolean not null default false,   -- attach일 때만: 떼어 내면서 남은 기록끼리 다시 이어 준 것은 추정으로 둔다
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
alter table timeline_silver.link_decisions enable row level security;
comment on table timeline_silver.link_decisions is
  '사람이 정한 구매 연결. attach=같은 구매로 붙임, detach=자동 연결을 뗌, confirm=추정 연결이 맞음. 쌍은 a<b로 한 번만.';

-- 같은 구매 묶음: 자동 연결(order_links) 중 뗀 것은 빼고, 사람이 붙인 것을 더한다.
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
)
select purchase_id, order_key, src_rank,
       order_key = first_value(order_key) over (partition by purchase_id order by src_rank, order_key) as is_canonical,
       count(*) over (partition by purchase_id) as members,
       coalesce((select bool_or(e.estimated) from edges e join ranked x on x.order_key = e.b
                 where e.a = r.order_key and x.purchase_id = r.purchase_id), false) as link_estimated
from ranked r;

-- 연결 한 줄씩(양쪽 방향 모두 한 줄씩), 근거 글과 함께. 화면에서 기록마다 "왜 묶였는지" 보여 줄 때 쓴다.
create or replace view timeline_silver.purchase_edges as
with one as (
  select l.order_key a, l.linked_order_key b, l.basis,
         l.estimated and coalesce(d.decision, '') <> 'confirm' as estimated,
         coalesce(d.decision = 'confirm', false) as confirmed, false as manual
  from timeline_silver.order_links l
  left join timeline_silver.link_decisions d on d.a = least(l.order_key, l.linked_order_key) and d.b = greatest(l.order_key, l.linked_order_key)
  where l.link_type = 'same_purchase' and coalesce(d.decision, '') <> 'detach'
  union all
  select d.a, d.b, case when d.estimated then '떼어 낸 뒤 남은 기록끼리 이어 둠' else '직접 붙임' end, d.estimated, not d.estimated, true
  from timeline_silver.link_decisions d where d.decision = 'attach'
)
select a, b, basis, estimated, confirmed, manual from one
union all
select b, a, basis, estimated, confirmed, manual from one;

-- 날짜 구간의 구매: 구매 날짜 = 대표 기록의 주문(결제) 날짜(KST).
create or replace function timeline_gold.purchase_board(p_from date, p_to date, p_issues boolean default false)
returns jsonb language sql stable set search_path to '' as $f$
with pm as (
  select purchase_id, order_key, is_canonical from timeline_silver.purchase_members
), canon as (
  select pm.purchase_id, o.order_key, o.ordered_at,
         coalesce(o.ordered_date, (o.ordered_at at time zone 'Asia/Seoul')::date) as day
  from pm join timeline_silver.orders o using (order_key)
  where pm.is_canonical
), sel as (
  select * from canon where day >= p_from and day < p_to
), mem as (
  select pm.purchase_id, o.*, pm.is_canonical,
         coalesce(o.ordered_date, (o.ordered_at at time zone 'Asia/Seoul')::date) as day
  from pm join timeline_silver.orders o using (order_key)
  where pm.purchase_id in (select purchase_id from sel)
), ed as (
  select m1.purchase_id, e.a, e.b, e.basis, e.estimated, e.manual
  from timeline_silver.purchase_edges e
  join mem m1 on m1.order_key = e.a join mem m2 on m2.order_key = e.b and m2.purchase_id = m1.purchase_id
), touch as (
  select purchase_id, order_key,
         bool_or(estimated) as estimated, bool_or(manual) as manual,
         string_agg(distinct basis, ' / ') as basis
  from (select purchase_id, a as order_key, estimated, manual, basis from ed
        union all select purchase_id, b, estimated, manual, basis from ed) t
  group by 1, 2
), lone_manual as (
  select order_key from timeline_silver.link_decisions d cross join lateral (values (d.a), (d.b)) v(order_key)
), pay as (
  select pe.purchase_id, sum(pe.amount) as net,
         jsonb_agg(jsonb_build_object('day', pe.paid_date, 'amount', pe.amount, 'currency', pe.currency,
           'direction', pe.direction, 'rail', pe.rail, 'method', pe.method, 'installment', pe.installment_months)
           order by pe.paid_date, pe.amount desc) as rows,
         min(pe.currency) as currency
  from timeline_silver.payment_events pe where pe.purchase_id in (select purchase_id from sel) group by 1
), lines as (
  select l.purchase_id, min(l.check_state) as check_state,
         jsonb_agg(jsonb_build_object('name', l.product_name, 'detail', l.product_detail, 'qty', l.qty,
           'paid', l.paid_amount, 'cancelled', l.cancelled_line) order by l.line_amount desc nulls last, l.line_no) as rows
  from timeline_gold.item_lines l where l.purchase_id in (select purchase_id from sel) group by 1
), members as (
  select m.purchase_id,
         jsonb_agg(jsonb_build_object(
           'order_key', m.order_key, 'source', m.source, 'mail_kind', m.mail_kind, 'status_source', m.status_source,
           'platform', m.platform, 'seller', m.seller, 'day', m.day, 'at', m.ordered_at,
           'amount', coalesce((select sum(p.amount) from timeline_silver.payments p
                                where p.order_key = m.order_key and p.kind in ('payment', 'refund')), m.paid_amount),
           'currency', m.currency, 'canonical', m.is_canonical,
           'estimated', coalesce(t.estimated, false), 'basis', t.basis,
           'manual', coalesce(t.manual, false) or m.order_key in (select order_key from lone_manual))
           order by m.is_canonical desc, m.ordered_at nulls last, m.order_key) as rows,
         bool_or(coalesce(t.estimated, false)) as estimated
  from mem m left join touch t on t.purchase_id = m.purchase_id and t.order_key = m.order_key
  group by 1
), board as (
  select s.purchase_id, s.day, s.ordered_at,
         case when ln.check_state is not null then ln.check_state
              when p.purchase_id is null then 'no_payment'
              else 'no_lines' end as state,
         mb.estimated, p.net, p.currency,
         coalesce(p.rows, '[]'::jsonb) as payments, coalesce(ln.rows, '[]'::jsonb) as lines, mb.rows as members
  from sel s join members mb using (purchase_id)
  left join pay p using (purchase_id) left join lines ln using (purchase_id)
)
select coalesce(jsonb_agg(jsonb_build_object(
         'purchase_id', purchase_id, 'day', day, 'at', ordered_at, 'state', state, 'estimated', estimated,
         'net', net, 'currency', currency, 'payments', payments, 'lines', lines, 'members', members)
         order by day desc, ordered_at desc nulls last, purchase_id), '[]'::jsonb)
from board
where not p_issues or state in ('mismatch', 'no_payment') or estimated
$f$;

-- 붙일 후보: 이 구매와 다른 구매의 대표 기록 중 앞뒤 3일 안. 금액이 가까운 순.
create or replace function timeline_gold.purchase_candidates(p_order_key text)
returns jsonb language sql stable set search_path to '' as $f$
with pm as (
  select purchase_id, order_key, is_canonical, members from timeline_silver.purchase_members
), me as (
  select pm.purchase_id, coalesce(o.ordered_date, (o.ordered_at at time zone 'Asia/Seoul')::date) as day,
         coalesce((select sum(pe.amount) from timeline_silver.payment_events pe where pe.purchase_id = pm.purchase_id),
                  o.paid_amount) as amount
  from pm join timeline_silver.orders o using (order_key)
  where pm.purchase_id = (select purchase_id from pm where order_key = p_order_key) and pm.is_canonical
), cand as (
  select pm.purchase_id, pm.members, o.order_key, o.source, o.mail_kind, o.status_source, o.platform, o.seller, o.ordered_at, o.currency,
         coalesce(o.ordered_date, (o.ordered_at at time zone 'Asia/Seoul')::date) as day,
         coalesce((select sum(p.amount) from timeline_silver.payments p where p.order_key = o.order_key and p.kind in ('payment', 'refund')),
                  o.paid_amount) as amount
  from pm join timeline_silver.orders o using (order_key), me
  where pm.is_canonical and pm.purchase_id <> me.purchase_id
    and coalesce(o.ordered_date, (o.ordered_at at time zone 'Asia/Seoul')::date) between me.day - 3 and me.day + 3
)
select coalesce(jsonb_agg(x.obj order by x.rk), '[]'::jsonb)
from (
  select row_number() over (order by abs(coalesce(c.amount, 0) - coalesce(me.amount, 0)), abs(c.day - me.day), c.ordered_at nulls last, c.order_key) as rk,
         jsonb_build_object('order_key', c.order_key, 'purchase_id', c.purchase_id, 'members', c.members,
           'source', c.source, 'mail_kind', c.mail_kind, 'status_source', c.status_source, 'platform', c.platform, 'seller', c.seller,
           'day', c.day, 'at', c.ordered_at, 'amount', c.amount, 'currency', c.currency,
           'lines', (select count(*) from timeline_silver.order_items i where i.order_key = c.order_key)) as obj
  from cand c, me
) x
where x.rk <= 20
$f$;

-- 사람 결정 쓰기. p_action: attach(p_order_key를 p_target이 든 구매에 붙임) | detach(p_order_key를 그 구매에서 뗌)
--   | confirm(p_order_key에 닿은 추정 연결이 맞음) | reset(p_order_key에 닿은 사람 결정을 지우고 자동으로)
create or replace function timeline_gold.purchase_decide(p_action text, p_order_key text, p_target text default null)
returns jsonb language plpgsql set search_path to '' as $f$
declare pid text; anchor text; r record; n integer := 0;
begin
  if not exists (select 1 from timeline_silver.orders where order_key = p_order_key) then raise exception 'order not found'; end if;
  select purchase_id into pid from timeline_silver.purchase_members where order_key = p_order_key;

  if p_action = 'attach' then
    if p_target is null or p_target = p_order_key or not exists (select 1 from timeline_silver.orders where order_key = p_target) then
      raise exception 'target not found'; end if;
    insert into timeline_silver.link_decisions(a, b, decision, estimated)
    values (least(p_order_key, p_target), greatest(p_order_key, p_target), 'attach', false)
    on conflict (a, b) do update set decision = 'attach', estimated = false, updated_at = now();
    n := 1;

  elsif p_action = 'detach' then
    drop table if exists _m, _e;
    create temp table _m on commit drop as
      select order_key, src_rank from timeline_silver.purchase_members where purchase_id = pid and order_key <> p_order_key;
    if not exists (select 1 from _m) then return jsonb_build_object('changed', 0); end if;
    create temp table _e on commit drop as
      select e.b as other, e.estimated from timeline_silver.purchase_edges e join _m on _m.order_key = e.b where e.a = p_order_key;
    select order_key into anchor from _m order by src_rank, order_key limit 1;
    for r in select other from _e loop
      insert into timeline_silver.link_decisions(a, b, decision)
      values (least(p_order_key, r.other), greatest(p_order_key, r.other), 'detach')
      on conflict (a, b) do update set decision = 'detach', estimated = false, updated_at = now();
      n := n + 1;
    end loop;
    -- 떼어 낸 기록을 거쳐서만 이어져 있던 나머지는 대표 기록에 다시 이어 둔다(추정으로).
    for r in select m.order_key from _m m
             where m.order_key <> anchor
               and m.order_key not in (select order_key from timeline_silver.purchase_members
                                       where purchase_id = (select purchase_id from timeline_silver.purchase_members where order_key = anchor)) loop
      insert into timeline_silver.link_decisions(a, b, decision, estimated)
      values (least(anchor, r.order_key), greatest(anchor, r.order_key), 'attach',
              (select count(*) filter (where not estimated) from _e where other in (anchor, r.order_key)) < 2)
      on conflict (a, b) do nothing;
    end loop;

  elsif p_action = 'confirm' then
    for r in select e.a, e.b, e.manual from timeline_silver.purchase_edges e
             join timeline_silver.purchase_members m on m.order_key = e.b and m.purchase_id = pid
             where e.a = p_order_key and e.estimated loop
      if r.manual then
        update timeline_silver.link_decisions set estimated = false, updated_at = now()
         where a = least(r.a, r.b) and b = greatest(r.a, r.b);
      else
        insert into timeline_silver.link_decisions(a, b, decision)
        values (least(r.a, r.b), greatest(r.a, r.b), 'confirm')
        on conflict (a, b) do update set decision = 'confirm', updated_at = now();
      end if;
      n := n + 1;
    end loop;

  elsif p_action = 'reset' then
    delete from timeline_silver.link_decisions where a = p_order_key or b = p_order_key;
    get diagnostics n = row_count;

  else
    raise exception 'unknown action';
  end if;

  return jsonb_build_object('changed', n,
    'purchase_id', (select purchase_id from timeline_silver.purchase_members where order_key = p_order_key));
end $f$;

revoke all on function timeline_gold.purchase_board(date, date, boolean) from public, anon, authenticated;
revoke all on function timeline_gold.purchase_candidates(text) from public, anon, authenticated;
revoke all on function timeline_gold.purchase_decide(text, text, text) from public, anon, authenticated;
revoke all on table timeline_silver.link_decisions from anon, authenticated;
