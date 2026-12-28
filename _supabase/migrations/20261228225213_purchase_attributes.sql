-- hojin-apps: 상세정보(키와 값). 키는 프로덕트와 물건이 같이 쓰고, 값은 프로덕트와 물건에 따로 적는다
-- 키를 견주는 모양. 대소문자, 전각, 띄어쓰기 차이만 있으면 같은 키다(admin/features/things/things-model.js의 sameKey와 같은 셈)
create function purchase.attribute_key(p_name text) returns text language sql immutable set search_path to '' as $function$
  select lower(regexp_replace(normalize(p_name, nfkc), '\s+', '', 'g')) $function$;
comment on function purchase.attribute_key(text) is '상세정보의 키 이름을 견주는 모양으로 바꿈. 띄어쓰기, 대소문자, 전각 차이를 없앰';

-- 적은 글을 키의 종류에 맞춘다. 맞지 않으면 null
create function purchase.attribute_value(p_type text, p_unit text, p_text text) returns text language plpgsql immutable set search_path to '' as $function$
declare v text := btrim(p_text); d text[];
begin
  if v = '' then return null; end if;
  if p_type = 'number' then
    v := regexp_replace(normalize(v, nfkc), '\s+', '', 'g');
    if p_unit is not null and right(lower(v), length(p_unit)) = lower(p_unit) then v := left(v, -length(p_unit)); end if;
    if v ~ '^-?\d{1,3}(,\d{3})+(\.\d+)?$' then v := replace(v, ',', ''); end if;
    return case when v ~ '^-?\d{1,15}(\.\d{1,10})?$' then trim_scale(v::numeric)::text end;
  elsif p_type = 'date' then
    d := regexp_match(normalize(v, nfkc), '^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*[.일]?$');
    if d is null then return null; end if;
    begin return to_char(make_date(d[1]::int, d[2]::int, d[3]::int), 'YYYY-MM-DD'); exception when datetime_field_overflow then return null; end;
  end if;
  return v;
end $function$;
comment on function purchase.attribute_value(text, text, text) is '상세정보에 적은 글을 키의 종류(글, 숫자, 날짜)에 맞춰 저장할 값으로 바꿈. 숫자는 단위와 쉼표를 뺌. 맞지 않으면 비어 있음';

create table purchase.attributes (
  attribute_id bigint generated always as identity primary key,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 40),
  value_type text not null default 'text' check (value_type in ('text', 'number', 'date')),
  unit text check (unit = btrim(unit) and unit <> ''),
  other_names text[] not null default '{}',
  check (unit is null or value_type = 'number')
);
create unique index attributes_name_key on purchase.attributes (purchase.attribute_key(name));
comment on table purchase.attributes is '상세정보의 키. 한 줄 = 키 하나(예: 무게). 프로덕트와 물건이 같이 쓴다. 한 키에는 한 가지만 담는다';
comment on column purchase.attributes.attribute_id is '키의 번호';
comment on column purchase.attributes.name is '화면에 보이는 이름. 띄어쓰기, 대소문자, 전각 차이만 있는 이름은 같은 키라서 둘이 생기지 않는다';
comment on column purchase.attributes.value_type is '값의 종류. text = 글, number = 숫자, date = 날짜(YYYY-MM-DD)';
comment on column purchase.attributes.unit is '숫자의 단위(예: g, Hz). 값에는 적지 않는다. 비어 있으면 단위가 없음';
comment on column purchase.attributes.other_names is '같은 뜻의 다른 이름(예: 중량). 이 이름으로 찾거나 적어도 이 키로 간다';

create table purchase.product_attribute_values (
  product_number text not null check (product_number <> ''),
  attribute_id bigint not null references purchase.attributes(attribute_id),
  written_by text not null references public.account(key),
  value text not null check (value = btrim(value) and char_length(value) between 1 and 500),
  source_url text check (source_url ~ '^https?://'),
  written_at timestamptz not null default now(),
  primary key (product_number, attribute_id, written_by),
  check (written_by = 'hojin' or source_url is not null)
);
create index product_attribute_values_attribute_id on purchase.product_attribute_values (attribute_id);
comment on table purchase.product_attribute_values is '프로덕트의 상세정보. 한 줄 = 프로덕트 하나의 키 하나에 한 사람이나 에이전트가 적은 값. 같은 프로덕트의 물건에 모두 보인다. 지우면 줄을 지운다. hojin-dw 의 복사본에는 아직 없음';
comment on column purchase.product_attribute_values.product_number is '적을 때의 번호(주문번호-줄 또는 input-n). product_tags 와 같이, 프로덕트를 묶거나 나누면 이 번호가 든 프로덕트를 따라간다';
comment on column purchase.product_attribute_values.attribute_id is '어느 키인지';
comment on column purchase.product_attribute_values.written_by is '적은 사람이나 에이전트. public.account 의 key. 호진 님의 값이 먼저 보이고, 없으면 에이전트의 값 가운데 마지막에 적은 것이 보인다';
comment on column purchase.product_attribute_values.value is '값. 숫자는 단위 없이, 날짜는 YYYY-MM-DD';
comment on column purchase.product_attribute_values.source_url is '값을 찾은 웹 주소. 에이전트가 적은 값에는 꼭 있어야 한다';
comment on column purchase.product_attribute_values.written_at is '마지막으로 적은 때';

create table purchase.thing_attribute_values (
  thing_id text not null check (thing_id <> ''),
  attribute_id bigint not null references purchase.attributes(attribute_id),
  written_by text not null references public.account(key),
  value text not null check (value = btrim(value) and char_length(value) between 1 and 500),
  source_url text check (source_url ~ '^https?://'),
  written_at timestamptz not null default now(),
  primary key (thing_id, attribute_id, written_by),
  check (written_by = 'hojin' or source_url is not null)
);
create index thing_attribute_values_attribute_id on purchase.thing_attribute_values (attribute_id);
comment on table purchase.thing_attribute_values is '물건의 상세정보. 한 줄 = 물건 하나의 키 하나에 한 사람이나 에이전트가 적은 값. 같은 키가 프로덕트에도 있으면 물건의 값이 먼저다. 지우면 줄을 지운다. hojin-dw 의 복사본에는 아직 없음';
comment on column purchase.thing_attribute_values.thing_id is '물건 번호. purchase.thing 의 thing_id 와 같다';
comment on column purchase.thing_attribute_values.attribute_id is '어느 키인지';
comment on column purchase.thing_attribute_values.written_by is '적은 사람이나 에이전트. public.account 의 key. 호진 님의 값이 먼저 보이고, 없으면 에이전트의 값 가운데 마지막에 적은 것이 보인다';
comment on column purchase.thing_attribute_values.value is '값. 숫자는 단위 없이, 날짜는 YYYY-MM-DD';
comment on column purchase.thing_attribute_values.source_url is '값을 찾은 웹 주소. 에이전트가 적은 값에는 꼭 있어야 한다';
comment on column purchase.thing_attribute_values.written_at is '마지막으로 적은 때';

-- 어느 길로 적어도 값은 키의 종류에 맞는다
create function purchase.check_attribute_value() returns trigger language plpgsql set search_path to '' as $function$
begin
  if new.value is distinct from (select purchase.attribute_value(a.value_type, a.unit, new.value) from purchase.attributes a where a.attribute_id = new.attribute_id) then
    raise exception 'Value does not fit the attribute' using errcode = 'PT422';
  end if;
  return new;
end $function$;
comment on function purchase.check_attribute_value() is '상세정보의 값이 키의 종류에 맞는지 확인함';
create trigger check_value before insert or update on purchase.product_attribute_values for each row execute function purchase.check_attribute_value();
create trigger check_value before insert or update on purchase.thing_attribute_values for each row execute function purchase.check_attribute_value();

alter table purchase.change_log add column attribute_id bigint references purchase.attributes(attribute_id);
comment on column purchase.change_log.attribute_id is '상세정보를 바꿨을 때만, 어느 키인지';
alter table purchase.change_log drop constraint input_change_log_field_check;
alter table purchase.change_log add constraint input_change_log_field_check check (field = any (array['name','kind','parent_product_id','recognized','item_count','received','owned','remaining_count','answer','category','alias','tag','attribute']));
alter table purchase.change_log drop constraint input_change_log_target_table_check;
alter table purchase.change_log add constraint input_change_log_target_table_check check (target_table = any (array['order_item','product','same_product','thing','shipment','product_category_pick','product_tags','product_attribute_values','thing_attribute_values']));
alter table purchase.change_log add constraint change_log_attribute_id_check check ((attribute_id is not null) = (field = 'attribute'));
-- 구매 화면의 '기록' 창(data-fill)은 아직 이 칸을 몰라서, 알게 될 때까지 상세정보의 줄은 남기기만 하고 읽을 때 뺀다. 그때 이 정책을 지운다
create policy change_log_attributes_later on purchase.change_log as restrictive for select to authenticated using (attribute_id is null);

alter table purchase.attributes enable row level security;
alter table purchase.product_attribute_values enable row level security;
alter table purchase.thing_attribute_values enable row level security;
revoke all on purchase.attributes, purchase.product_attribute_values, purchase.thing_attribute_values from public, anon, authenticated;
grant all on purchase.attributes, purchase.product_attribute_values, purchase.thing_attribute_values to service_role;
grant select, insert, update on purchase.attributes to authenticated;
grant select, insert, delete on purchase.product_attribute_values, purchase.thing_attribute_values to authenticated;
create policy attributes_owner on purchase.attributes for all to authenticated using ((select purchase.is_owner())) with check ((select purchase.is_owner()));
create policy product_attribute_values_owner on purchase.product_attribute_values for all to authenticated using ((select purchase.is_owner())) with check ((select purchase.is_owner()));
create policy thing_attribute_values_owner on purchase.thing_attribute_values for all to authenticated using ((select purchase.is_owner())) with check ((select purchase.is_owner()));

create function purchase.attribute_rows() returns jsonb language plpgsql stable set search_path to '' as $function$
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return jsonb_build_object(
    'attributes', (select coalesce(jsonb_agg(x), '[]') from purchase.attributes x),
    'products', (select coalesce(jsonb_agg(x), '[]') from purchase.product_attribute_values x),
    'things', (select coalesce(jsonb_agg(x), '[]') from purchase.thing_attribute_values x),
    'writers', (select coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'name', x.name, 'badge', x.badge)), '[]') from public.account x));
end $function$;
comment on function purchase.attribute_rows() is '상세정보의 키와 값, 적은 이의 이름과 배지를 한 번에 읽음. 물건 화면이 부름';

-- 호진 님이 값을 적거나(p_value) 지운다(비움). 없던 키면 만든다
-- p_ids: 첫째에 적는다. 묶인 프로덕트라 전에 적은 번호가 여럿이면 모두 보내고, 나머지의 옛 값은 지운다
create function purchase.set_attribute_value(p_table text, p_ids text[], p_name text, p_value text) returns void language plpgsql set search_path to '' as $function$
declare
  units constant text[] := array['g','kg','mg','mm','cm','m','km','inch','인치','ml','mL','Hz','kHz','MHz','GHz','W','kW','Wh','kWh','mAh','V','MB','GB','TB','dB','nit','cd','Pa','kPa','rpm','fps','ppi','℃','°C','%','분','시간','일','주','개월','년','개','장','권','쪽'];
  a purchase.attributes; v_text text := btrim(p_value); v_value text; v_table text; v_id text; v_mine text; v_shown text; v_type text := 'text'; v_unit text; v_used boolean; found_parts text[];
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_table = 'product' then v_table := 'product_attribute_values'; v_id := 'product_number';
  elsif p_table = 'thing' then v_table := 'thing_attribute_values'; v_id := 'thing_id'; end if;
  if v_table is null or coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Nothing to change' using errcode = '22023'; end if;
  select x.* into a from purchase.attributes x
    where purchase.attribute_key(x.name) = purchase.attribute_key(p_name) or exists (select from unnest(x.other_names) o where purchase.attribute_key(o) = purchase.attribute_key(p_name))
    order by purchase.attribute_key(x.name) = purchase.attribute_key(p_name) desc limit 1;

  if v_text <> '' then
    -- 처음 적는 값이 키의 종류를 정한다: 날짜, 아는 단위가 붙은 숫자, 나머지는 글
    found_parts := regexp_match(normalize(v_text, nfkc), '^-?[\d,]+(?:\.\d+)?\s*(\D+)$');
    if purchase.attribute_value('date', null, v_text) is not null then v_type := 'date';
    elsif found_parts[1] = any (units) and purchase.attribute_value('number', found_parts[1], v_text) is not null then v_type := 'number'; v_unit := found_parts[1]; end if;
    if a.attribute_id is null then
      insert into purchase.attributes (name, value_type, unit) values (btrim(p_name), v_type, v_unit) returning * into a;
    end if;
    v_value := purchase.attribute_value(a.value_type, a.unit, v_text);
    if v_value is null then
      -- 다른 곳에서 아직 안 쓰는 키면 이 값에 맞춰 종류를 다시 정한다
      select exists (select from purchase.product_attribute_values x where x.attribute_id = a.attribute_id and not (p_table = 'product' and x.product_number = any (p_ids) and x.written_by = 'hojin'))
          or exists (select from purchase.thing_attribute_values x where x.attribute_id = a.attribute_id and not (p_table = 'thing' and x.thing_id = any (p_ids) and x.written_by = 'hojin')) into v_used;
      if v_used then raise exception 'Value does not fit the attribute' using errcode = 'PT422'; end if;
      update purchase.attributes x set value_type = v_type, unit = v_unit where x.attribute_id = a.attribute_id returning * into a;
      v_value := purchase.attribute_value(a.value_type, a.unit, v_text);
    end if;
  elsif a.attribute_id is null then return;
  end if;

  execute format('select (array_agg(value order by written_at desc) filter (where written_by = ''hojin''))[1], (array_agg(value order by written_by = ''hojin'' desc, written_at desc))[1] from purchase.%I where %I = any ($1) and attribute_id = $2', v_table, v_id)
    into v_mine, v_shown using p_ids, a.attribute_id;
  if v_mine is not distinct from v_value then return; end if;
  execute format('delete from purchase.%I where %I = any ($1) and attribute_id = $2 and written_by = ''hojin''', v_table, v_id) using p_ids, a.attribute_id;
  if v_value is not null then
    execute format('insert into purchase.%I (%I, attribute_id, written_by, value) values ($1, $2, ''hojin'', $3)', v_table, v_id) using p_ids[1], a.attribute_id, v_value;
  end if;
  if v_shown is distinct from v_value then
    insert into purchase.change_log (target_table, target_id, field, before_value, after_value, attribute_id) values (v_table, p_ids[1], 'attribute', v_shown, v_value, a.attribute_id);
  end if;
end $function$;
comment on function purchase.set_attribute_value(text, text[], text, text) is '프로덕트(product)나 물건(thing)의 상세정보 하나를 호진 님의 값으로 적거나(없던 키면 만듦) 비우면 지우고, 바꾼 기록을 남김. 물건 화면이 부름';

revoke all on function purchase.attribute_key(text), purchase.attribute_value(text, text, text), purchase.check_attribute_value(), purchase.attribute_rows(), purchase.set_attribute_value(text, text[], text, text) from public, anon;
grant execute on function purchase.attribute_key(text), purchase.attribute_value(text, text, text), purchase.attribute_rows(), purchase.set_attribute_value(text, text[], text, text) to authenticated, service_role;
grant execute on function purchase.check_attribute_value() to authenticated, service_role;
notify pgrst, 'reload schema';
