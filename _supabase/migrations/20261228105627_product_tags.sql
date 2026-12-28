-- hojin-apps: 프로덕트 태그. 글 태그(blog.tags)와 목록이 따로다. 한 프로덕트에 여럿 붙고, 붙은 곳이 없어지면 태그도 없어진다
create table purchase.tags (
  tag_id bigint generated always as identity primary key,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 40)
);
-- 대소문자와 전각 차이만 있으면 같은 태그다(admin/search.js의 normalizeSearch와 같은 셈)
create unique index tags_name_key on purchase.tags (lower(normalize(name, nfkc)));
comment on table purchase.tags is '프로덕트 태그. 한 줄 = 태그 하나. 프로덕트에 붙이면 생기고 모두 빠지면 없어진다';

create table purchase.product_tags (
  product_number text not null check (product_number <> ''),
  tag_id bigint not null references purchase.tags(tag_id) on delete cascade,
  picked_by text not null references public.account(key),
  picked_at timestamptz not null default now(),
  primary key (product_number, tag_id)
);
create index product_tags_tag_id on purchase.product_tags (tag_id);
comment on table purchase.product_tags is '프로덕트에 붙은 태그. 한 줄 = 프로덕트 하나에 붙은 태그 하나. 빼면 줄을 지운다. hojin-dw 의 복사본에는 아직 없음';
comment on column purchase.product_tags.product_number is '붙일 때의 번호(주문번호-줄 또는 input-n). product_category_pick 과 같이, 프로덕트를 묶거나 나누면 이 번호가 든 프로덕트를 따라간다';

alter table purchase.change_log drop constraint input_change_log_field_check;
alter table purchase.change_log add constraint input_change_log_field_check check (field = any (array['name','kind','parent_product_id','recognized','item_count','received','owned','remaining_count','answer','category','alias','tag']));
alter table purchase.change_log drop constraint input_change_log_target_table_check;
alter table purchase.change_log add constraint input_change_log_target_table_check check (target_table = any (array['order_item','product','same_product','thing','shipment','product_category_pick','product_tags']));

alter table purchase.tags enable row level security;
alter table purchase.product_tags enable row level security;
revoke all on purchase.tags, purchase.product_tags from public, anon, authenticated;
grant all on purchase.tags, purchase.product_tags to service_role;
grant select, insert, delete on purchase.tags, purchase.product_tags to authenticated;
create policy tags_owner on purchase.tags for all to authenticated using ((select purchase.is_owner())) with check ((select purchase.is_owner()));
create policy product_tags_owner on purchase.product_tags for all to authenticated using ((select purchase.is_owner())) with check ((select purchase.is_owner()));

create function purchase.set_product_tag(p_numbers text[], p_name text, p_on boolean) returns void language plpgsql set search_path to '' as $function$
declare v_tag bigint; v_name text; v_changed text[];
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if coalesce(cardinality(p_numbers), 0) = 0 or p_on is null then raise exception 'Nothing to change' using errcode = '22023'; end if;
  if p_on then insert into purchase.tags (name) values (btrim(p_name)) on conflict do nothing; end if;
  select t.tag_id, t.name into v_tag, v_name from purchase.tags t where lower(normalize(t.name, nfkc)) = lower(normalize(btrim(p_name), nfkc));
  if v_tag is null then return; end if;
  if p_on then
    with put as (insert into purchase.product_tags (product_number, tag_id, picked_by) select distinct n, v_tag, 'hojin' from unnest(p_numbers) n on conflict do nothing returning product_number)
      select array_agg(product_number order by product_number) into v_changed from put;
  else
    with gone as (delete from purchase.product_tags x where x.tag_id = v_tag and x.product_number = any (p_numbers) returning x.product_number)
      select array_agg(product_number order by product_number) into v_changed from gone;
    delete from purchase.tags t where t.tag_id = v_tag and not exists (select from purchase.product_tags x where x.tag_id = v_tag);
  end if;
  insert into purchase.change_log (target_table, target_id, field, before_value, after_value)
    select 'product_tags', n, 'tag', case when not p_on then v_name end, case when p_on then v_name end from unnest(v_changed) n;
end $function$;
comment on function purchase.set_product_tag(text[], text, boolean) is '프로덕트에 태그를 붙이거나(없던 이름이면 만듦) 빼고 바꾼 기록을 남김. 구매 화면이 부름';
revoke all on function purchase.set_product_tag(text[], text, boolean) from public, anon;
grant execute on function purchase.set_product_tag(text[], text, boolean) to authenticated, service_role;
