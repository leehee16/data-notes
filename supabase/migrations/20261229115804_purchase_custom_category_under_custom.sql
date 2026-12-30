alter table purchase.custom_category
  drop constraint custom_category_parent_check,
  add constraint custom_category_parent_check check (parent ~ '^[a-z]{2}(-[0-9]+)*$' and parent !~ '^my(-|$)' or parent ~ '^my-[1-9][0-9]*$');
comment on table purchase.custom_category is '직접 만든 카테고리 하나가 한 줄. 표준 분류(hojin-dw 의 rules.product_category)에 없는 것을 표준 분류의 한 갈래나 직접 만든 카테고리 아래에 더함. 여기가 원본이고 hojin-dw 의 bronze.apps_input_custom_category 는 복사본';
comment on column purchase.custom_category.parent is '바로 위 갈래. 표준 분류의 번호(hojin-dw 의 rules.product_category.category)나 직접 만든 것의 my-번호';
