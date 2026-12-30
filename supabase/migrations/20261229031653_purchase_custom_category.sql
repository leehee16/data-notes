-- hojin-apps. 표 하나를 새로 만들고, 함수 둘이 그 표도 읽고 적게 한다. 있던 줄은 안 바꾼다. product_category_pick 의 CHECK 는 이미 my-번호를 받는다
create table purchase.custom_category (
  category text constraint custom_category_category_check check (category ~ '^my-[1-9][0-9]*$'),
  name text not null constraint custom_category_name_check check (name = btrim(name) and name <> ''),
  parent text not null constraint custom_category_parent_check check (parent ~ '^[a-z]{2}(-[0-9]+)*$' and parent !~ '^my(-|$)'),
  added_by text not null constraint custom_category_added_by_fkey references public.account,
  constraint custom_category_pkey primary key (category)
);
comment on table purchase.custom_category is '직접 만든 카테고리 하나가 한 줄. 표준 분류(hojin-dw 의 rules.product_category)에 없는 것을 표준 분류의 한 갈래 아래에 더함. 여기가 원본이고 hojin-dw 의 bronze.apps_input_custom_category 는 복사본';
comment on column purchase.custom_category.category is '카테고리의 값. my-번호. 번호는 purchase.next_number() 가 주고 다시 안 씀. purchase.product_category_pick.category 에 표준 분류의 번호와 같이 적음';
comment on column purchase.custom_category.name is '화면에 보이는 이름';
comment on column purchase.custom_category.parent is '바로 위 갈래. 표준 분류의 번호(hojin-dw 의 rules.product_category.category)';
comment on column purchase.custom_category.added_by is '만든 사람이나 에이전트. public.account 의 key. hojin = 호진 님';
-- 호진 님 로그인만 읽고 적는다
alter table purchase.custom_category enable row level security;
revoke all on purchase.custom_category from public, anon, authenticated;
grant select, insert, update, delete on purchase.custom_category to authenticated;
grant all on purchase.custom_category to service_role;
create policy custom_category_owner on purchase.custom_category for all to authenticated using ((select purchase.is_owner())) with check ((select purchase.is_owner()));
do $do$
declare r record; v text;
begin
  for r in select * from (values
    ('purchase.rows()', $a$    'manual_order', (select$a$, $a$    'custom_category', (select coalesce(jsonb_agg(x), '[]') from purchase.custom_category x),
    'manual_order', (select$a$),
    ('purchase.write(jsonb,jsonb,jsonb)', $a$array['manual_order',$a$, $a$array['custom_category', 'manual_order',$a$)) x(name, a, b) loop
    v := pg_get_functiondef(r.name::regprocedure);
    if (length(v) - length(replace(v, r.a, ''))) / length(r.a) <> 1 then raise exception '% 에서 찾는 글이 다름: %', r.name, r.a; end if;
    execute replace(v, r.a, r.b);
  end loop;
end $do$;
comment on function purchase.write(jsonb, jsonb, jsonb) is '직접 적은 것을 표 여덟에 한 번에 적고 바꾼 기록을 남김. 하나라도 안 되면 모두 그대로. hojin-dw 의 data-fill 이 부름';
comment on column purchase.product_category_pick.category is '카테고리. 표준 분류의 번호(hojin-dw 의 rules.product_category)이거나 직접 만든 것의 my-번호(purchase.custom_category)';
