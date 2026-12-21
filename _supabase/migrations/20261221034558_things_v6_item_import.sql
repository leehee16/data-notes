-- hojin-apps: hojin-dw에서 받은 후보 줄 넣기. 이미 있는 줄은 받은 날·취소만 고침(사람이 정한 검토 상태는 그대로).
create or replace function public.item_import(p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); n integer;
begin
  if not coalesce((auth.jwt()->'app_metadata'->'blog_admin') = 'true'::jsonb, false) then raise exception 'Not authorized'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 5000 then raise exception 'Rows must be an array of at most 5000'; end if;
  with r as (
    select * from jsonb_to_recordset(p_rows) as x(source_key text, source text, platform text, order_key text, line_no integer,
      ordered_at timestamptz, product_name text, product_detail text, qty numeric, line_amount numeric, currency text,
      delivered_at timestamptz, product_key text, product_key_basis text, times_bought integer, review text)
    where source_key like 'dw:%' and length(source_key) between 3 and 200
      and source in ('coupang_api','naverpay_order','mail_order','taobao')
      and product_key is not null and length(product_key) between 3 and 300
      and product_key_basis in ('platform_ref','name_match') and review in ('pending','cancelled')
  ), up as (
    insert into public.item_sources(user_id, source_key, source, platform, order_key, line_no, ordered_at, product_name, product_detail,
                                    qty, line_amount, currency, delivered_at, product_key, product_key_basis, times_bought, review)
    select uid, source_key, source, platform, order_key, line_no, ordered_at, left(product_name, 500), left(product_detail, 500),
           qty, line_amount, coalesce(currency, 'KRW'), delivered_at, product_key, product_key_basis, coalesce(times_bought, 1), review
    from r
    on conflict (user_id, source_key) do update
      set delivered_at = coalesce(excluded.delivered_at, item_sources.delivered_at),
          review = case when item_sources.review = 'pending' and excluded.review = 'cancelled' then 'cancelled' else item_sources.review end
      where item_sources.delivered_at is distinct from coalesce(excluded.delivered_at, item_sources.delivered_at)
         or (item_sources.review = 'pending' and excluded.review = 'cancelled')
    returning 1
  )
  select count(*) into n from up;
  return n;
end $$;
revoke all on function public.item_import(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.item_import(jsonb) to authenticated;
