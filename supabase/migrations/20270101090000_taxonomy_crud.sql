-- 분류를 화면에서 만들고 지운다: 프로덕트 카테고리(위 갈래 없이 만들기, 지우기), 태그(만들기).

create function purchase.add_category(p_name text) returns text language plpgsql set search_path to '' as $function$
declare
  v_name text := btrim(p_name);
  v_key text;
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if coalesce(v_name, '') = '' then raise exception 'name' using errcode = '23514'; end if;
  -- 맨 위에 같은 이름이 있으면 만들지 않는다(빈칸과 대소문자를 빼고 견준다)
  if exists (select 1 from purchase.custom_category c left join purchase.product_categories o on o.key = c.category
    where c.parent is null and lower(regexp_replace(coalesce(o.name, c.name), '\s', '', 'g')) = lower(regexp_replace(v_name, '\s', '', 'g'))) then
    raise exception '같은 이름의 카테고리가 있음' using errcode = '23505';
  end if;
  v_key := 'my-' || substring(purchase.next_number() from '[0-9]+$');
  insert into purchase.custom_category (category, name, parent, added_by) values (v_key, v_name, null, 'hojin');
  return v_key;
end $function$;
comment on function purchase.add_category(text) is '위 갈래 없는 카테고리 하나를 만들고 my-번호를 돌려줌. 분류 화면이 부름. 갈래 아래에 만드는 것은 hojin-dw 의 data-fill';

create function purchase.remove_category(p_category text) returns text language plpgsql set search_path to '' as $function$
declare
  v_key text;
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if exists (select 1 from purchase.product_category_pick where category = p_category)
    or exists (select 1 from purchase.custom_category where parent = p_category) then
    raise exception '담긴 프로덕트나 아래 카테고리가 있음' using errcode = '23503';
  end if;
  delete from purchase.category_attributes where category = p_category;
  delete from purchase.category_map where new_category = p_category;
  delete from purchase.custom_category where category = p_category returning category into v_key;
  return v_key;
end $function$;
comment on function purchase.remove_category(text) is '담긴 프로덕트와 아래 카테고리가 없는 카테고리 하나를 지움. 그 상세정보 키와 옮긴 짝도 같이 지움. 지운 값을 돌려줌';

revoke all on function purchase.add_category(text), purchase.remove_category(text) from public, anon;
grant execute on function purchase.add_category(text), purchase.remove_category(text) to authenticated, service_role;

-- 태그를 화면에서 만든다. 누가 만들 수 있는지는 정책 tag_add 그대로
grant insert (name) on public.tag to authenticated;
grant insert (name) on blog.tags to authenticated;
