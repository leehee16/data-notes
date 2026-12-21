-- 타임라인 골드: 결제 표(timeline_silver.payment_events, purchase_members)로 다시 만든다.
-- 2026-12-21 호진 님 "둘다하고 이전의것도 중요한데 앞으로 들어올것도 유의해야돼"
-- - 구매: 같은 구매의 여러 주문(API·결제 메일·주문 메일)은 대표 주문 하나로. 금액은 결제 표의 결제 합(환불 전), 보조에 결제수단.
-- - 환불: 결제 표의 환불 줄이 돈이 돌아온 날의 사건으로 따로 보인다(결제 취소).
-- - 주문 진행: 같은 구매의 같은 날 같은 사건은 하나로. 결제 취소 사건은 환불로 대신한다.
-- - 결제 메일: 결제 표에도 주문 표에도 아직 없는 것만(Gmail 거래 메일은 아직 주문으로 들어가지 않음).
-- 모두 뷰와 표를 읽는 함수라 새로 들어오는 주문·결제·메일이 따로 손대지 않아도 다음 조회부터 보인다.
-- 함수 모양(반환 열)은 그대로라 엣지 함수와 화면은 바꾸지 않는다.

create or replace function timeline_gold.list_events(
  p_from date, p_to date, p_sources text[] default null, p_limit integer default 3000
) returns table (
  id text, at timestamptz, day date, date_precision text, source text, kind text, origin text,
  title text, detail text, amount numeric, currency text, ref jsonb
)
language sql stable security invoker set search_path = '' as $$
  with first_item as (
    select distinct on (order_key) order_key, product_name,
           count(*) over (partition by order_key) as lines
    from timeline_silver.order_items
    order by order_key, line_no
  ),
  -- 같은 구매를 가리키는 여러 주문(API·결제 메일·주문 메일)은 대표 주문 하나로 본다
  member as materialized (
    select pm.purchase_id, pm.order_key, pm.is_canonical from timeline_silver.purchase_members pm
  ),
  canon as (
    select m.purchase_id, m.order_key from member m where m.is_canonical
  ),
  -- 구매 한 건의 돈: payment_events(나감 +, 환불 -)를 환불 전 결제만 더한다. 환불은 따로 사건으로 보인다
  paid as (
    select pe.purchase_id, sum(pe.amount) filter (where pe.direction <> 'refund') as charged,
           max(pe.currency) as currency,
           string_agg(distinct pe.method, ', ') filter (where pe.direction = 'charge' and pe.method is not null) as methods
    from timeline_silver.payment_events pe group by pe.purchase_id
  ),
  mail_pay_raw as (
    select m.id, m.extracted, m.received_at,
           (m.extracted->>'amount')::numeric as amt,
           coalesce(nullif(m.extracted->>'currency', ''), 'KRW') as cur,
           case when m.extracted->>'transacted_at' ~ '^\d{4}-\d{2}-\d{2}T'
                then (m.extracted->>'transacted_at')::timestamptz end as t_at
    from timeline_silver.mail_triage m
    where m.category = 'transaction' and m.extracted->>'kind' in ('결제', '주문')
      and m.extracted->>'amount' ~ '^[0-9.]+$'
  ),
  mail_pay_keyed as (
    select r.*,
           coalesce((r.t_at at time zone 'Asia/Seoul')::date,
                    case when r.extracted->>'transacted_at' ~ '^\d{4}-\d{2}-\d{2}'
                         then left(r.extracted->>'transacted_at', 10)::date end,
                    (r.received_at at time zone 'Asia/Seoul')::date) as t_day
    from mail_pay_raw r
  ),
  -- 결제 표(payment_events)에 아직 없는 결제 메일만 쓴다. Gmail 거래 메일은 주문으로 아직 들어가지 않아서,
  -- 새로 오는 결제가 결제 표에 들어오기 전까지 이 길로 보인다. 같은 결제의 여러 메일은 하나로 묶는다.
  mail_pay as (
    select distinct on (k.amt, k.cur, k.t_day)
           k.*, count(*) over (partition by k.amt, k.cur, k.t_day) as mails
    from mail_pay_keyed k
    where not exists (select 1 from timeline_silver.payment_events pe
                      where pe.direction <> 'refund' and pe.amount = k.amt and pe.currency = k.cur and pe.paid_date = k.t_day)
      and not exists (select 1 from timeline_silver.orders o
                      where o.paid_amount = k.amt and o.ordered_date = k.t_day)
    order by k.amt, k.cur, k.t_day, (nullif(k.extracted->>'item', '') is not null) desc,
             (k.t_at is not null) desc, length(coalesce(k.extracted->>'merchant', '')) desc, k.id
  ),
  prog as (
    select distinct on (mb.purchase_id, e.event_type, coalesce((e.event_at at time zone 'Asia/Seoul')::date, e.event_date))
           'order:' || e.event_type || ':' || e.event_key, e.event_at,
           coalesce((e.event_at at time zone 'Asia/Seoul')::date, e.event_date),
           case when e.event_at is null then 'day' else 'minute' end,
           case when e.event_type in ('delivered','shipped','delivery_tomorrow','delivery_scheduled',
                                      'shipping_delayed','returned','return_requested','exchange')
                then 'delivery' else 'order' end,
           e.event_type, e.platform,
           coalesce(nullif(fi.product_name, ''), nullif(o.seller, ''), e.platform),
           nullif(e.reason, ''), null::numeric, o.currency,
           jsonb_build_object('table', 'timeline_silver.order_events', 'key', e.event_key, 'order_key', e.order_key,
                              'purchase_id', mb.purchase_id)
    from timeline_silver.order_events e
    join member mb using (order_key)
    left join canon c on c.purchase_id = mb.purchase_id
    left join timeline_silver.orders o on o.order_key = c.order_key
    left join first_item fi on fi.order_key = c.order_key
    where e.event_type not in ('paid', 'virtual_account_issued', 'payment_cancel', 'payment_partial_cancel')
      and e.event_date >= p_from and e.event_date < p_to
    order by mb.purchase_id, e.event_type, coalesce((e.event_at at time zone 'Asia/Seoul')::date, e.event_date), e.event_at nulls last, e.event_key
  ),
  ev as (
    -- 구매: 대표 주문 하나가 사건 하나
    select 'order:ordered:' || o.order_key, o.ordered_at,
           coalesce((o.ordered_at at time zone 'Asia/Seoul')::date, o.ordered_date),
           case when o.ordered_at is null then 'day' else 'minute' end,
           'order', 'ordered', o.platform,
           coalesce(nullif(fi.product_name, '') || case when fi.lines > 1 then ' 외 ' || (fi.lines - 1) || '개' else '' end,
                    nullif(o.seller, ''), o.platform),
           concat_ws(' · ', nullif(o.seller, ''), p.methods),
           coalesce(p.charged, o.paid_amount), coalesce(p.currency, o.currency),
           jsonb_build_object('table', 'timeline_silver.orders', 'key', o.order_key, 'purchase_id', c.purchase_id)
    from canon c
    join timeline_silver.orders o using (order_key)
    left join paid p using (purchase_id)
    left join first_item fi using (order_key)
    where o.ordered_date >= p_from and o.ordered_date < p_to
    union all
    -- 환불: 돈이 돌아온 날
    select 'order:refund:' || pe.payment_id, null, pe.paid_date, 'day',
           'order', 'payment_cancel', pe.platform,
           coalesce(nullif(fi.product_name, ''), nullif(pe.seller, ''), pe.platform),
           pe.method, -pe.amount, pe.currency,
           jsonb_build_object('table', 'timeline_silver.payment_events', 'key', pe.payment_id, 'purchase_id', pe.purchase_id)
    from timeline_silver.payment_events pe
    left join canon c on c.purchase_id = pe.purchase_id
    left join first_item fi on fi.order_key = c.order_key
    where pe.direction = 'refund' and pe.paid_date >= p_from and pe.paid_date < p_to
    union all
    -- 주문 진행(배송·취소·구매 확정 …): 같은 구매의 같은 사건은 출처가 여러 개여도 하나. 결제 취소는 환불로 보인다
    select * from prog
    union all
    select 'life:' || f.kind || ':' || f.id,
           case when f.date_precision in ('minute','second') and f.date ~ '^\d{4}-\d{2}-\d{2}T'
                then f.date::timestamptz end,
           f.date_lo,
           case when f.date_precision in ('minute','second') then 'minute' else f.date_precision end,
           'life', f.kind, 'personal-timeline', f.event, nullif(f.note, ''), null, null,
           jsonb_build_object('table', 'timeline_silver.facts', 'key', f.id::text,
                              'date_hi', f.date_hi, 'confirmed', f.confirmed, 'estimated', f.date_estimated)
    from timeline_silver.facts f
    where f.date_lo >= p_from and f.date_lo < p_to
    union all
    select 'mail:transaction:' || p.id, p.t_at, p.t_day,
           case when p.t_at is null then 'day' else 'minute' end,
           'order', 'transaction', null,
           coalesce(nullif(p.extracted->>'item', ''), nullif(p.extracted->>'merchant', ''), '결제'),
           case when nullif(p.extracted->>'item', '') is not null then nullif(p.extracted->>'merchant', '')
                else nullif(p.extracted->>'payment_method', '') end,
           p.amt, p.cur,
           jsonb_build_object('table', 'timeline_silver.mail_triage', 'key', p.id::text, 'mails', p.mails)
    from mail_pay p
    where p.t_day >= p_from and p.t_day < p_to
    union all
    select 'mail:account_notice:' || m.id, m.received_at,
           (m.received_at at time zone 'Asia/Seoul')::date, 'minute',
           'mail', 'account_notice', null,
           coalesce(nullif(regexp_replace(m.reason, '\s*[,(].*$', ''), ''), nullif(m.subject, ''), '(제목 없음)'),
           nullif(m.sender_domain, ''), null, null,
           jsonb_build_object('table', 'timeline_silver.mail_triage', 'key', m.id::text)
    from timeline_silver.mail_triage m
    where m.category = 'account_notice'
      and coalesce(m.reason, '') ~ '(가입|탈퇴|해지|비밀번호|등록)'
      and coalesce(m.reason, '') || ' ' || coalesce(m.subject, '') !~* '(인증번호|코드|사본|verification|verify)'
      and m.received_at >= (p_from::timestamp at time zone 'Asia/Seoul')
      and m.received_at <  (p_to::timestamp at time zone 'Asia/Seoul')
  )
  select * from ev as x(id, at, day, date_precision, source, kind, origin, title, detail, amount, currency, ref)
  where p_sources is null or x.source = any(p_sources)
  order by x.day, x.at nulls first, x.id
  limit least(greatest(coalesce(p_limit, 3000), 1), 5000);
$$;
