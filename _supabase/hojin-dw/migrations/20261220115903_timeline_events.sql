-- 작업공간 타임라인: hojin-dw의 정리된 기록을 공통 이벤트 모양으로 돌려준다.
-- 2026-12-20 호진 님의 '적용하기'로 hojin-dw에 적용했다.
-- 읽기 전용. 새 키나 역할을 만들지 않는다. service_role(엣지 함수 timeline-events)만 실행할 수 있다.
--
-- 공통 모양 (admin/timeline-events.js의 TimelineEvent와 같음)
--   id        출처 안에서 고유한 문자열 (source:kind:key)
--   at        정확한 시각이 있으면 timestamptz, 없으면 null
--   day       KST 날짜 (정렬과 날짜 머리말 기준)
--   date_precision 'minute' | 'day' | 'month' | 'year'
--   source    필터 묶음: order, delivery, life, mail
--   kind      출처 안의 종류: ordered, delivered, cancelled, action, alert …
--   origin    어디서 온 기록인지 (coupang, naverpay, notion …). 화면에서 이름으로 바꾼다
--   title, detail, amount, currency
--   ref       원본 위치 {table, key}. 나중에 '내 물건'·네이버 메일 파싱이 같은 ref로 붙는다

create schema if not exists timeline_gold;
revoke all on schema timeline_gold from public, anon, authenticated;
grant usage on schema timeline_gold to service_role;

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
    select 'mail:' || m.category || ':' || m.id, m.received_at,
           (m.received_at at time zone 'Asia/Seoul')::date, 'minute',
           'mail', m.category, m.account, coalesce(nullif(m.subject, ''), '(제목 없음)'),
           nullif(m.sender_domain, ''), null, null,
           jsonb_build_object('table', 'timeline_silver.mail_triage', 'key', m.id::text)
    from timeline_silver.mail_triage m
    where m.category in ('alert', 'transaction', 'account_notice', 'job_posting')
      and m.received_at >= (p_from::timestamp at time zone 'Asia/Seoul')
      and m.received_at <  (p_to::timestamp at time zone 'Asia/Seoul')
  )
  select * from ev as x(id, at, day, date_precision, source, kind, origin, title, detail, amount, currency, ref)
  where p_sources is null or x.source = any(p_sources)
  order by x.day, x.at nulls first, x.id
  limit least(greatest(coalesce(p_limit, 3000), 1), 5000);
$$;

revoke all on function timeline_gold.list_events(date, date, text[], integer) from public, anon, authenticated;
grant execute on function timeline_gold.list_events(date, date, text[], integer) to service_role;
