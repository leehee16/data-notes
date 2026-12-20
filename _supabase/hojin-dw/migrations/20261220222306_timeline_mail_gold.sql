-- 타임라인 골드 다듬기: 메일을 받은 그대로 보이지 않게 한다.
-- 2026-12-21 호진 님 "골드 테이블은 다듬어야될듯, 받은 메일이 그대로 오는데?"
-- - 결제 메일(transaction, kind 결제·주문, 금액 있음) → 결제 한 건. 같은 결제의 여러 메일은 하나로, 주문 표에 같은 날 같은 금액이 있으면 뺀다.
--   주문·결제 묶음에 '거래'로 보인다. 제목은 품목(없으면 가맹점), 보조는 가맹점이나 결제수단.
-- - 계정 알림 → 가입·탈퇴·해지·비밀번호·등록 같은 계정 일만, 분류 때 쓴 한 줄 요약(reason)의 앞부분을 제목으로.
--   새 기기 로그인 경고, 인증번호·코드 메일, 다른 계정으로 온 사본은 뺀다.
-- - 채용 추천과 확인 필요(alert) 메일은 내 기록이 아니라서 뺀다.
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
  -- 한 결제가 카드사·간편결제·가맹점 메일로 여러 번 오면 하나로 묶는다 (같은 날·같은 금액·같은 통화)
  mail_pay as (
    select distinct on (k.amt, k.cur, k.t_day)
           k.*, count(*) over (partition by k.amt, k.cur, k.t_day) as mails
    from mail_pay_keyed k
    order by k.amt, k.cur, k.t_day, (nullif(k.extracted->>'item', '') is not null) desc,
             (k.t_at is not null) desc, length(coalesce(k.extracted->>'merchant', '')) desc, k.id
  ),
  ev as (
    select 'order:ordered:' || o.order_key, o.ordered_at,
           coalesce((o.ordered_at at time zone 'Asia/Seoul')::date, o.ordered_date),
           case when o.ordered_at is null then 'day' else 'minute' end,
           'order', 'ordered', o.platform,
           coalesce(nullif(fi.product_name, '') || case when fi.lines > 1 then ' 외 ' || (fi.lines - 1) || '개' else '' end,
                    nullif(o.seller, ''), o.platform),
           nullif(o.seller, ''), o.paid_amount, o.currency,
           jsonb_build_object('table', 'timeline_silver.orders', 'key', o.order_key)
    from timeline_silver.orders o
    left join first_item fi using (order_key)
    where o.ordered_date >= p_from and o.ordered_date < p_to
    union all
    select 'order:' || e.event_type || ':' || e.event_key, e.event_at,
           coalesce((e.event_at at time zone 'Asia/Seoul')::date, e.event_date),
           case when e.event_at is null then 'day' else 'minute' end,
           case when e.event_type in ('delivered','shipped','delivery_tomorrow','delivery_scheduled',
                                      'shipping_delayed','returned','return_requested','exchange')
                then 'delivery' else 'order' end,
           e.event_type, e.platform,
           coalesce(nullif(fi.product_name, ''), nullif(o.seller, ''), e.platform),
           nullif(e.reason, ''), e.amount, o.currency,
           jsonb_build_object('table', 'timeline_silver.order_events', 'key', e.event_key, 'order_key', e.order_key)
    from timeline_silver.order_events e
    left join timeline_silver.orders o using (order_key)
    left join first_item fi using (order_key)
    where e.event_type not in ('paid', 'virtual_account_issued')
      and e.event_date >= p_from and e.event_date < p_to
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
      and not exists (select 1 from timeline_silver.orders o
                      where o.paid_amount = p.amt and o.ordered_date = p.t_day)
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
