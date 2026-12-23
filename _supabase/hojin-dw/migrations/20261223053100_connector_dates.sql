-- 커넥터 탭이 DB에서 읽는 '마지막 데이터 날짜'. 출처 키마다 가장 최근 데이터의 시각 하나.
create or replace function timeline_gold.connector_dates()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'naverpay_file', (select max(ordered_at) from timeline_silver.orders where source = 'naverpay'),
    'coupang_file', (select max(ordered_at) from timeline_silver.orders where source = 'coupang'),
    'taobao_file', (select max(ordered_at) from timeline_silver.orders where source = 'taobao'),
    'naver_mail', (select max(received_at) from timeline_silver.naver_mails)
  );
$$;
revoke all on function timeline_gold.connector_dates() from public, anon, authenticated, service_role;
