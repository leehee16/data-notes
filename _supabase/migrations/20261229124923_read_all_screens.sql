-- 모든 화면 보기: 그 메뉴의 보기를 받은 계정이 물건, 프로덕트, 통계를 읽는다. 쓰기 정책과 쓰기 함수는 그대로 호진만이다.

-- 물건과 통계도 계정에 줄 수 있는 메뉴가 된다
insert into public.account_area (key, available_to, top_access) values ('things', 'everyone', 'read'), ('visitors', 'everyone', 'read');
alter table public.account_access drop constraint account_access_one_owner_check;
alter table public.account_access add constraint account_access_one_owner_check
  check (owner = 'hojin' or area <> all (array['purchases', 'schema', 'home', 'accounts', 'things', 'visitors']));
insert into public.account_access (account, area, owner, access) values ('hojin', 'things', 'hojin', 'manage'), ('hojin', 'visitors', 'hojin', 'manage');

-- '모든 화면 보기': 그 계정에 없는 메뉴만 보기로 넣는다. 있던 권한은 그대로
create function public.add_read_access(p_account text) returns void
language plpgsql security definer set search_path = '' as $$
declare giver text := public.access_giver(p_account);
begin
  insert into public.account_access (account, area, owner, access)
  select a.key, r.key, giver, 'read' from public.account a
    join public.account_area r on r.available_to = 'everyone' or a.kind = 'person'
   where a.key = p_account
  on conflict (account, area) do nothing;
end $$;
revoke execute on function public.add_read_access(text) from public, anon;
grant execute on function public.add_read_access(text) to authenticated;

-- 호진의 자료에 그 메뉴 보기를 받았는가. 끄면 바로 거짓이 된다
create function purchase.reads(p_area text) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(public.workspace_owner(p_area) = '5b797113-584b-42dd-9347-f527b4a45589'::uuid, false)
$$;
-- 구매 표는 프로덕트 화면과 물건 화면이 같이 읽는다
create function purchase.can_read() returns boolean
language sql stable set search_path = '' as $$
  select purchase.is_owner() or purchase.reads('purchases') or purchase.reads('things')
$$;
revoke execute on function purchase.reads(text), purchase.can_read() from public, anon;
grant execute on function purchase.reads(text), purchase.can_read() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['attributes', 'category_attributes', 'change_log', 'custom_category', 'manual_order', 'order_item', 'product',
    'product_attribute_values', 'product_categories', 'product_category_pick', 'product_files', 'product_tags', 'same_product', 'shipment',
    'tags', 'thing', 'thing_attribute_values', 'thing_files'] loop
    execute format('create policy %I on purchase.%I for select to authenticated using ((select purchase.can_read()))', t || '_reader', t);
  end loop;
end $$;

-- 물건의 기록. 물건에 이어진 줄만 보인다
create policy fact_link_reader on life.fact_link for select to authenticated
  using ((select purchase.reads('things')) and kind = 'thing');
create policy fact_reader on life.fact for select to authenticated
  using ((select purchase.reads('things')) and exists (select from life.fact_link l where l.fact_id = fact.fact_id and l.kind = 'thing'));
create policy object_reader on life.object for select to authenticated
  using ((select purchase.reads('things')) and exists (select from life.fact f where f.object_id = object.object_id));
create policy fact_file_reader on life.fact_file for select to authenticated
  using ((select purchase.reads('things')) and exists (select from life.fact_link l where l.fact_id = fact_file.fact_id and l.kind = 'thing'));
-- 파일은 속성이나 물건 기록에 붙은 것만 보인다
create policy file_reader on life.file for select to authenticated
  using ((select purchase.can_read()) and (exists (select from purchase.product_files p where p.file_id = file.id)
    or exists (select from purchase.thing_files t where t.file_id = file.id)
    or exists (select from life.fact_file x where x.file_id = file.id)));
create policy files_reader on storage.objects for select to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = '5b797113-584b-42dd-9347-f527b4a45589'
    and exists (select from life.file f where f.file_path = objects.name or f.small_path = objects.name));

-- 읽는 함수 셋은 보기가 있는 계정도 부른다
create or replace function purchase.rows() returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  -- 볼 수 없는 로그인에 빈 표를 주면 복사본이 비워질 수 있어서 거절한다
  if not purchase.can_read() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return jsonb_build_object(
    'custom_category', (select coalesce(jsonb_agg(x), '[]') from purchase.custom_category x),
    'manual_order', (select coalesce(jsonb_agg(x), '[]') from purchase.manual_order x),
    'order_item', (select coalesce(jsonb_agg(x), '[]') from purchase.order_item x),
    'product', (select coalesce(jsonb_agg(x), '[]') from purchase.product x),
    'same_product', (select coalesce(jsonb_agg(x), '[]') from purchase.same_product x),
    'thing', (select coalesce(jsonb_agg(to_jsonb(x) - 'alias'), '[]') from purchase.thing x where coalesce(x.product_id, x.owned::text, x.remaining_count::text) is not null),
    'shipment', (select coalesce(jsonb_agg(x), '[]') from purchase.shipment x),
    'product_category_pick', (select coalesce(jsonb_agg(x), '[]') from purchase.product_category_pick x));
end $$;

create or replace function purchase.attribute_rows() returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if not purchase.can_read() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return jsonb_build_object(
    'attributes', (select coalesce(jsonb_agg(x), '[]') from purchase.attributes x),
    'categories', (select coalesce(jsonb_agg(x order by x.category, x.position), '[]') from purchase.category_attributes x),
    'products', (select coalesce(jsonb_agg(x), '[]') from purchase.product_attribute_values x),
    'things', (select coalesce(jsonb_agg(x), '[]') from purchase.thing_attribute_values x),
    'product_files', (select coalesce(jsonb_agg(jsonb_build_object('product_number', x.product_number, 'attribute_id', x.attribute_id, 'file', f) order by x.added_at), '[]') from purchase.product_files x join life.file f on f.id = x.file_id),
    'thing_files', (select coalesce(jsonb_agg(jsonb_build_object('thing_id', x.thing_id, 'attribute_id', x.attribute_id, 'file', f) order by x.added_at), '[]') from purchase.thing_files x join life.file f on f.id = x.file_id),
    'writers', (select coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'name', x.name, 'badge', x.badge)), '[]') from public.account x));
end $$;

create or replace function life.thing_records() returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if not (purchase.is_owner() or purchase.reads('things')) then raise exception 'Not authorized' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('fact_id', t.fact_id, 'date', t.date, 'type', t.type, 'text', coalesce(o.name, t.result),
      'things', (select jsonb_agg(l.ref_id order by l.ref_id) from life.fact_link l where l.fact_id = t.fact_id and l.kind = 'thing'),
      'files', (select coalesce(jsonb_agg(f order by f.added_at, f.id), '[]') from life.fact_file x join life.file f on f.id = x.file_id where x.fact_id = t.fact_id)) order by t.fact_id), '[]')
    from life.fact t left join life.object o using (object_id) where exists (select from life.fact_link l where l.fact_id = t.fact_id and l.kind = 'thing'));
end $$;

-- 통계
create policy visit_reader on blog.page_events for select to authenticated
  using ((select public.workspace_owner('visitors')) = '5b797113-584b-42dd-9347-f527b4a45589'::uuid);
create policy visit_reader on blog.page_views for select to authenticated
  using ((select public.workspace_owner('visitors')) = '5b797113-584b-42dd-9347-f527b4a45589'::uuid);
