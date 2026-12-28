-- hojin-apps: 물건마다 별칭 하나(비워 둘 수 있음). 이름은 프로덕트명을 따라가고 여기에 복사하지 않는다
alter table purchase.thing add column alias text;
alter table purchase.thing add constraint input_thing_alias_check check (alias = btrim(alias) and alias <> '' and length(alias) <= 100);
alter table purchase.thing drop constraint input_thing_not_empty_check;
alter table purchase.thing add constraint input_thing_not_empty_check check (coalesce(product_id, owned::text, remaining_count::text, alias) is not null);
comment on column purchase.thing.alias is '호진 님이 물건에 붙인 별칭. 비어 있으면 프로덕트명이 보임. hojin-dw 의 복사본에는 아직 없음';
alter table purchase.change_log drop constraint input_change_log_field_check;
alter table purchase.change_log add constraint input_change_log_field_check check (field = any (array['name','kind','parent_product_id','recognized','item_count','received','owned','remaining_count','answer','category','alias']));

-- 복사본에 별칭 칸이 생길 때까지 별칭을 빼고 준다. 별칭만 적은 줄도 뺀다(복사본의 CHECK 에 걸림)
create or replace function purchase.rows() returns jsonb language plpgsql stable set search_path to '' as $function$
begin
  -- 볼 수 없는 로그인에 빈 표를 주면 복사본이 비워질 수 있어서 거절한다
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return jsonb_build_object(
    'order_item', (select coalesce(jsonb_agg(x), '[]') from purchase.order_item x),
    'product', (select coalesce(jsonb_agg(x), '[]') from purchase.product x),
    'same_product', (select coalesce(jsonb_agg(x), '[]') from purchase.same_product x),
    'thing', (select coalesce(jsonb_agg(to_jsonb(x) - 'alias'), '[]') from purchase.thing x where coalesce(x.product_id, x.owned::text, x.remaining_count::text) is not null),
    'shipment', (select coalesce(jsonb_agg(x), '[]') from purchase.shipment x),
    'product_category_pick', (select coalesce(jsonb_agg(x), '[]') from purchase.product_category_pick x));
end $function$;

create or replace function purchase.write(p_before jsonb, p_after jsonb, p_log jsonb default '[]'::jsonb) returns void language plpgsql set search_path to '' as $function$
-- p_before 의 줄을 지우고 p_after 의 줄을 넣은 뒤 p_log 를 바꾼 기록에 넣는다. p_before 가 지금 줄과 다르면 하나도 안 바꾼다
declare t text; n integer; k record; v_before jsonb := coalesce(p_before -> 'thing', '[]'); v_after jsonb := coalesce(p_after -> 'thing', '[]');
begin
  -- alias 를 보내지 않는 쪽(지금의 data-fill)이 적을 때는 있던 별칭을 그대로 둔다
  for k in select x.*, to_jsonb(x) as line from purchase.thing x where x.alias is not null
      and x.thing_id in (select e ->> 'thing_id' from jsonb_array_elements(v_before || v_after) e where not e ? 'alias') loop
    if exists (select from jsonb_array_elements(v_before) e where e ->> 'thing_id' = k.thing_id) then
      v_before := (select jsonb_agg(case when e ->> 'thing_id' = k.thing_id then e || jsonb_build_object('alias', k.alias) else e end) from jsonb_array_elements(v_before) e);
    elsif coalesce(k.product_id, k.owned::text, k.remaining_count::text) is null then
      v_before := v_before || jsonb_build_array(k.line); -- 별칭만 적은 줄은 rows() 에 없으므로 여기서 더한다
    end if;
    if exists (select from jsonb_array_elements(v_after) e where e ->> 'thing_id' = k.thing_id) then
      v_after := (select jsonb_agg(case when e ->> 'thing_id' = k.thing_id then e || jsonb_build_object('alias', k.alias) else e end) from jsonb_array_elements(v_after) e);
    elsif k.product_id is null then
      v_after := v_after || jsonb_build_array(jsonb_build_object('thing_id', k.thing_id, 'alias', k.alias));
    end if;
  end loop;
  p_before := coalesce(p_before, '{}') || jsonb_build_object('thing', v_before);
  p_after := coalesce(p_after, '{}') || jsonb_build_object('thing', v_after);
  foreach t in array array['order_item', 'product', 'same_product', 'thing', 'shipment', 'product_category_pick'] loop
    execute format('delete from purchase.%1$I x using jsonb_populate_recordset(null::purchase.%1$I, $1) b where to_jsonb(x) = to_jsonb(b)', t) using coalesce(p_before -> t, '[]');
    get diagnostics n = row_count;
    if n <> jsonb_array_length(coalesce(p_before -> t, '[]')) then raise exception 'input_% changed', t using errcode = 'PT409'; end if;
    execute format('insert into purchase.%1$I select * from jsonb_populate_recordset(null::purchase.%1$I, $1)', t) using coalesce(p_after -> t, '[]');
  end loop;
  insert into purchase.change_log (target_table, target_id, field, before_value, after_value, compared_number)
    select r.target_table, r.target_id, r.field, r.before_value, r.after_value, r.compared_number
    from jsonb_array_elements(p_log) with ordinality e(v, nth) cross join lateral jsonb_populate_record(null::purchase.change_log, e.v) r order by e.nth;
end $function$;

create function purchase.set_thing_alias(p_thing_id text, p_alias text) returns void language plpgsql set search_path to '' as $function$
declare v_old jsonb; v_new jsonb; v_alias text := nullif(btrim(p_alias), '');
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  select to_jsonb(x) into v_old from purchase.thing x where x.thing_id = p_thing_id;
  if v_old ->> 'alias' is not distinct from v_alias then return; end if;
  v_new := coalesce(v_old, jsonb_build_object('thing_id', p_thing_id)) || jsonb_build_object('alias', v_alias);
  perform purchase.write(
    jsonb_build_object('thing', case when v_old is null then '[]'::jsonb else jsonb_build_array(v_old) end),
    jsonb_build_object('thing', case when coalesce(v_new ->> 'product_id', v_new ->> 'owned', v_new ->> 'remaining_count', v_alias) is null then '[]'::jsonb else jsonb_build_array(v_new) end),
    jsonb_build_array(jsonb_build_object('target_table', 'thing', 'target_id', p_thing_id, 'field', 'alias', 'before_value', v_old ->> 'alias', 'after_value', v_alias)));
end $function$;
comment on function purchase.set_thing_alias(text, text) is '물건 하나의 별칭을 적거나(빈 글자면) 비우고 바꾼 기록을 남김. 구매 화면이 부름';
revoke all on function purchase.set_thing_alias(text, text) from public, anon;
grant execute on function purchase.set_thing_alias(text, text) to authenticated, service_role;
