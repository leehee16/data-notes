-- 속성(항목과 내용)을 자유롭게 적고, 속성과 물건의 기록에 파일을 붙인다.
--   life.file: 올린 파일 하나가 한 줄. 파일은 비공개 버킷 files에 있고 확장자를 가리지 않는다.
--   purchase.product_files, purchase.thing_files: 속성 하나에 붙인 파일 하나가 한 줄.
--   life.fact_file: 기록(life.fact) 하나에 붙인 파일 하나가 한 줄.
--   purchase.attributes의 value_type·unit을 지운다: 내용은 적은 그대로 둔다. 0줄이던 thing_images도 지운다.

create table life.file (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> '' and char_length(name) <= 200),
  file_type text not null check (file_type <> ''),
  file_size bigint not null check (file_size >= 0),
  file_path text not null unique,
  small_path text unique,
  added_at timestamptz not null default now()
);
comment on table life.file is '올린 파일 하나가 한 줄. 이미지, 문서, 소리, 영상 모두 여기에 둔다';
comment on column life.file.id is '파일 번호';
comment on column life.file.name is '올릴 때의 파일 이름(확장자까지)';
comment on column life.file.file_type is '파일의 종류(MIME). 모르면 application/octet-stream';
comment on column life.file.file_size is '크기(바이트)';
comment on column life.file.file_path is '버킷 files 안의 자리';
comment on column life.file.small_path is '이미지를 작게 줄인 것의 자리. 이미지가 아니면 비어 있다';
comment on column life.file.added_at is '올린 때';

create table life.fact_file (
  fact_id bigint not null references life.fact (fact_id) on delete cascade,
  file_id uuid not null references life.file (id) on delete cascade,
  primary key (fact_id, file_id)
);
create index fact_file_file_idx on life.fact_file (file_id);
comment on table life.fact_file is '기록 하나에 붙인 파일 하나가 한 줄';
comment on column life.fact_file.fact_id is '기록(life.fact)';
comment on column life.fact_file.file_id is '붙인 파일(life.file)';

create table purchase.product_files (
  product_number text not null check (product_number <> ''),
  attribute_id bigint not null references purchase.attributes (attribute_id),
  file_id uuid not null references life.file (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (product_number, attribute_id, file_id)
);
create index product_files_attribute_idx on purchase.product_files (attribute_id);
create index product_files_file_idx on purchase.product_files (file_id);
comment on table purchase.product_files is '프로덕트의 속성 하나에 붙인 파일 하나가 한 줄';
comment on column purchase.product_files.product_number is '붙일 때의 프로덕트 번호. 프로덕트를 묶거나 나누면 이 번호가 든 프로덕트를 따라간다';
comment on column purchase.product_files.attribute_id is '속성의 항목';
comment on column purchase.product_files.file_id is '붙인 파일(life.file)';
comment on column purchase.product_files.added_at is '붙인 때';

create table purchase.thing_files (
  thing_id text not null check (thing_id <> ''),
  attribute_id bigint not null references purchase.attributes (attribute_id),
  file_id uuid not null references life.file (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (thing_id, attribute_id, file_id)
);
create index thing_files_attribute_idx on purchase.thing_files (attribute_id);
create index thing_files_file_idx on purchase.thing_files (file_id);
comment on table purchase.thing_files is '물건의 속성 하나에 붙인 파일 하나가 한 줄';
comment on column purchase.thing_files.thing_id is '기록 DB(hojin-dw) gold.thing의 thing_id';
comment on column purchase.thing_files.attribute_id is '속성의 항목';
comment on column purchase.thing_files.file_id is '붙인 파일(life.file)';
comment on column purchase.thing_files.added_at is '붙인 때';

alter table life.file enable row level security;
alter table life.fact_file enable row level security;
alter table purchase.product_files enable row level security;
alter table purchase.thing_files enable row level security;
create policy file_owner on life.file for all to authenticated using ((select purchase.is_owner())) with check ((select purchase.is_owner()));
create policy fact_file_owner on life.fact_file for all to authenticated using ((select purchase.is_owner())) with check ((select purchase.is_owner()));
create policy product_files_owner on purchase.product_files for all to authenticated using ((select purchase.is_owner())) with check ((select purchase.is_owner()));
create policy thing_files_owner on purchase.thing_files for all to authenticated using ((select purchase.is_owner())) with check ((select purchase.is_owner()));
revoke all on life.file, life.fact_file, purchase.product_files, purchase.thing_files from anon;
grant select, insert, update, delete on life.file, life.fact_file, purchase.product_files, purchase.thing_files to authenticated;
grant all on life.file, life.fact_file, purchase.product_files, purchase.thing_files to service_role;
grant update on purchase.product_attribute_values, purchase.thing_attribute_values to authenticated; -- 항목 이름을 바꿀 때

-- 클립보드의 파일과 같은 한도(하나에 50MB)
insert into storage.buckets (id, name, public, file_size_limit) values ('files', 'files', false, 52428800);
create policy files_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text and (select purchase.is_owner()));
create policy files_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text and (select purchase.is_owner()));

-- 이미지만 받던 표. 한 줄도 없을 때만 지운다
do $$ begin if exists (select from purchase.thing_images) then raise exception 'purchase.thing_images is not empty'; end if; end $$;
drop view public.thing_images;
drop table purchase.thing_images;

-- 내용은 적은 그대로: 종류와 단위, 그에 맞추던 함수를 지운다
drop trigger check_value on purchase.product_attribute_values;
drop trigger check_value on purchase.thing_attribute_values;
drop function purchase.check_attribute_value();
alter table purchase.attributes drop column unit, drop column value_type;

-- 이름이 같은 항목의 번호. 없으면 만든다(p_make)
create function purchase.attribute_named(p_name text, p_make boolean) returns bigint language plpgsql set search_path to '' as $function$
declare v_id bigint;
begin
  select x.attribute_id into v_id from purchase.attributes x
    where purchase.attribute_key(x.name) = purchase.attribute_key(p_name) or exists (select from unnest(x.other_names) o where purchase.attribute_key(o) = purchase.attribute_key(p_name))
    order by purchase.attribute_key(x.name) = purchase.attribute_key(p_name) desc limit 1;
  if v_id is null and p_make then insert into purchase.attributes (name) values (btrim(p_name)) returning attribute_id into v_id; end if;
  return v_id;
end $function$;

create or replace function purchase.set_attribute_value(p_table text, p_ids text[], p_name text, p_value text) returns void language plpgsql set search_path to '' as $function$
declare v_attribute bigint; v_value text := nullif(btrim(p_value), ''); v_table text; v_id text; v_mine text; v_shown text;
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_table = 'product' then v_table := 'product_attribute_values'; v_id := 'product_number';
  elsif p_table = 'thing' then v_table := 'thing_attribute_values'; v_id := 'thing_id'; end if;
  if v_table is null or coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Nothing to change' using errcode = '22023'; end if;
  v_attribute := purchase.attribute_named(p_name, v_value is not null);
  if v_attribute is null then return; end if;
  execute format('select (array_agg(value order by written_at desc) filter (where written_by = ''hojin''))[1], (array_agg(value order by written_by = ''hojin'' desc, written_at desc))[1] from purchase.%I where %I = any ($1) and attribute_id = $2', v_table, v_id)
    into v_mine, v_shown using p_ids, v_attribute;
  if v_mine is not distinct from v_value then return; end if;
  execute format('delete from purchase.%I where %I = any ($1) and attribute_id = $2 and written_by = ''hojin''', v_table, v_id) using p_ids, v_attribute;
  if v_value is not null then
    execute format('insert into purchase.%I (%I, attribute_id, written_by, value) values ($1, $2, ''hojin'', $3)', v_table, v_id) using p_ids[1], v_attribute, v_value;
  end if;
  if v_shown is distinct from v_value then
    insert into purchase.change_log (target_table, target_id, field, before_value, after_value, attribute_id) values (v_table, p_ids[1], 'attribute', v_shown, v_value, v_attribute);
  end if;
end $function$;
drop function purchase.attribute_value(text, text, text);

-- 적어 둔 속성의 항목을 다른 이름으로. 내용과 파일이 같이 옮겨 간다. 그 이름이 이미 있으면 옮기지 않는다
create function purchase.rename_attribute(p_table text, p_ids text[], p_from bigint, p_name text) returns void language plpgsql set search_path to '' as $function$
declare v_to bigint; v_values text; v_files text; v_id text; v_taken boolean; v_shown text;
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_table = 'product' then v_values := 'product_attribute_values'; v_files := 'product_files'; v_id := 'product_number';
  elsif p_table = 'thing' then v_values := 'thing_attribute_values'; v_files := 'thing_files'; v_id := 'thing_id'; end if;
  if v_values is null or coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Nothing to change' using errcode = '22023'; end if;
  v_to := purchase.attribute_named(p_name, true);
  if v_to = p_from then return; end if;
  execute format('select exists (select from purchase.%1$I where %3$I = any ($1) and attribute_id = $2) or exists (select from purchase.%2$I where %3$I = any ($1) and attribute_id = $2)', v_values, v_files, v_id) into v_taken using p_ids, v_to;
  if v_taken then raise exception 'Attribute already used' using errcode = 'PT409'; end if;
  execute format('select (array_agg(value order by written_by = ''hojin'' desc, written_at desc))[1] from purchase.%I where %I = any ($1) and attribute_id = $2', v_values, v_id) into v_shown using p_ids, p_from;
  execute format('update purchase.%I set attribute_id = $3 where %I = any ($1) and attribute_id = $2', v_values, v_id) using p_ids, p_from, v_to;
  execute format('update purchase.%I set attribute_id = $3 where %I = any ($1) and attribute_id = $2', v_files, v_id) using p_ids, p_from, v_to;
  if v_shown is not null then
    insert into purchase.change_log (target_table, target_id, field, before_value, after_value, attribute_id)
      values (v_values, p_ids[1], 'attribute', v_shown, null, p_from), (v_values, p_ids[1], 'attribute', null, v_shown, v_to);
  end if;
end $function$;

-- 속성에 파일 붙이기(p_on)와 떼기. 떼도 파일은 남아서 되돌릴 수 있다
create function purchase.set_attribute_files(p_table text, p_ids text[], p_name text, p_files uuid[], p_on boolean) returns void language plpgsql set search_path to '' as $function$
declare v_attribute bigint; v_files text; v_id text;
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_table = 'product' then v_files := 'product_files'; v_id := 'product_number';
  elsif p_table = 'thing' then v_files := 'thing_files'; v_id := 'thing_id'; end if;
  if v_files is null or coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Nothing to change' using errcode = '22023'; end if;
  v_attribute := purchase.attribute_named(p_name, p_on);
  if p_on then
    execute format('insert into purchase.%I (%I, attribute_id, file_id, added_at) select $1, $2, f, now() + n * interval ''1 microsecond'' from unnest($3) with ordinality u(f, n) on conflict do nothing', v_files, v_id) using p_ids[1], v_attribute, p_files;
  else
    execute format('delete from purchase.%I where %I = any ($1) and attribute_id = $2 and file_id = any ($3)', v_files, v_id) using p_ids, v_attribute, p_files;
  end if;
end $function$;

create or replace function purchase.attribute_rows() returns jsonb language plpgsql stable set search_path to '' as $function$
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return jsonb_build_object(
    'attributes', (select coalesce(jsonb_agg(x), '[]') from purchase.attributes x),
    'categories', (select coalesce(jsonb_agg(x order by x.category, x.position), '[]') from purchase.category_attributes x),
    'products', (select coalesce(jsonb_agg(x), '[]') from purchase.product_attribute_values x),
    'things', (select coalesce(jsonb_agg(x), '[]') from purchase.thing_attribute_values x),
    'product_files', (select coalesce(jsonb_agg(jsonb_build_object('product_number', x.product_number, 'attribute_id', x.attribute_id, 'file', f) order by x.added_at), '[]') from purchase.product_files x join life.file f on f.id = x.file_id),
    'thing_files', (select coalesce(jsonb_agg(jsonb_build_object('thing_id', x.thing_id, 'attribute_id', x.attribute_id, 'file', f) order by x.added_at), '[]') from purchase.thing_files x join life.file f on f.id = x.file_id),
    'writers', (select coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'name', x.name, 'badge', x.badge)), '[]') from public.account x));
end $function$;

-- 물건의 기록. 타임라인의 '한 일'과 같은 모양(적은 말이 life.object)이고 물건이 이어진 것
create function life.thing_records() returns jsonb language plpgsql stable set search_path to '' as $function$
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('fact_id', t.fact_id, 'date', t.date, 'type', t.type, 'text', coalesce(o.name, t.result),
      'things', (select jsonb_agg(l.ref_id order by l.ref_id) from life.fact_link l where l.fact_id = t.fact_id and l.kind = 'thing'),
      'files', (select coalesce(jsonb_agg(f order by f.added_at, f.id), '[]') from life.fact_file x join life.file f on f.id = x.file_id where x.fact_id = t.fact_id)) order by t.fact_id), '[]')
    from life.fact t left join life.object o using (object_id) where exists (select from life.fact_link l where l.fact_id = t.fact_id and l.kind = 'thing'));
end $function$;

-- 물건에 기록 하나. p_date가 없으면 지금(한국 시각). 글이 없으면 파일만 남는다
create function life.add_thing_record(p_thing text, p_text text, p_files uuid[] default '{}', p_date text default null) returns bigint language plpgsql set search_path to '' as $function$
declare v_text text := nullif(btrim(p_text), ''); v_object bigint; v_fact bigint;
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if v_text is null and coalesce(cardinality(p_files), 0) = 0 then raise exception 'Nothing to write' using errcode = '22023'; end if;
  if v_text is not null then
    select object_id into v_object from life.object where name = v_text;
    if v_object is null then insert into life.object (name) values (v_text) returning object_id into v_object; end if;
  end if;
  insert into life.fact (date, date_estimated, object_id) values (coalesce(p_date, to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD"T"HH24:MI"+09:00"')), false, v_object) returning fact_id into v_fact;
  insert into life.fact_link (fact_id, kind, ref_id) values (v_fact, 'thing', p_thing);
  insert into life.fact_file (fact_id, file_id) select v_fact, f from unnest(p_files) f;
  return v_fact;
end $function$;

revoke all on function purchase.attribute_named(text, boolean), purchase.rename_attribute(text, text[], bigint, text), purchase.set_attribute_files(text, text[], text, uuid[], boolean), life.thing_records(), life.add_thing_record(text, text, uuid[], text) from public, anon;
grant execute on function purchase.attribute_named(text, boolean), purchase.rename_attribute(text, text[], bigint, text), purchase.set_attribute_files(text, text[], text, uuid[], boolean), life.thing_records(), life.add_thing_record(text, text, uuid[], text) to authenticated, service_role;
comment on function life.thing_records() is '물건에 이어진 기록과 붙인 파일. 물건 화면의 기록 탭이 읽는다';
comment on function purchase.rename_attribute(text, text[], bigint, text) is '적어 둔 속성의 항목을 다른 이름으로. 내용과 파일이 같이 옮겨 간다';
comment on function purchase.set_attribute_files(text, text[], text, uuid[], boolean) is '속성에 파일을 붙이거나 뗀다';
comment on function life.add_thing_record(text, text, uuid[], text) is '물건에 기록 하나(글과 파일)를 적는다';
notify pgrst, 'reload schema';
