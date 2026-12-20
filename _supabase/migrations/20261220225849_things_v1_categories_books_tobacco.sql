-- 분류 목록에 도서·음반, 담배 추가 (보강 결과 기타로 몰린 것 정리)
alter table public.item_products drop constraint item_products_category_check;
alter table public.item_products add constraint item_products_category_check check (category is null or category in (
   '공구','전자기기','컴퓨터·주변기기','가전','주방','생활용품','청소·세탁','욕실·위생','가구·인테리어',
   '의류','신발·가방·잡화','식품','건강·의약','뷰티','문구·사무','도서·음반','취미·운동','자동차','반려동물',
   '담배','디지털 콘텐츠','서비스','기타'));
update public.item_products set category='도서·음반'
 where enrich_status='suggested' and subcategory in ('도서','잡지','음반');
update public.item_products set category='담배'
 where enrich_status='suggested' and (subcategory like '%전자담배%' or subcategory='담배용품');
