-- 태그를 10개로 시작한다 (#472). 옛 태그 연결은 남기지 않는다(Hojin: "필요없어 옛연결").
-- 태그를 더하는 길은 그대로이고 개수 제약은 두지 않는다. work.epic 과 work.task.epic_id 는 건드리지 않는다(확인한 뒤 따로 지운다).
set local lock_timeout = '5s';
-- 글의 updated_at, revision 은 바꾸지 않는다(카테고리·태그 창에서 이름만 옮길 때와 같은 스위치)
select set_config('blog.moving_category', 'on', true);

-- 옛 태그 -> 새 태그. 새 태그가 비면 떼기만 한다. 여기 없는 이름(그 사이에 생긴 태그)은 그대로 둔다
create temporary table tag_move (old text primary key, new text) on commit drop;
insert into tag_move (old, new) values
  ('작업공간','작업공간'), ('블로그','작업공간'), ('작업일지','작업공간'),
  ('개발','개발'), ('GitHub','개발'), ('GitHub Actions','개발'), ('CI/CD','개발'), ('Next.js','개발'), ('백엔드','개발'), ('프론트엔드','개발'), ('코드리뷰','개발'), ('테스트','개발'), ('UX','개발'), ('계정','개발'), ('쿠키','개발'), ('실시간','개발'),
  ('데이터 분석','데이터'), ('데이터 모델링','데이터'), ('데이터 품질','데이터'), ('데이터수집','데이터'), ('데이터시각화','데이터'), ('PostgreSQL','데이터'), ('SQL','데이터'), ('Supabase','데이터'), ('ELK','데이터'), ('인덱스','데이터'), ('창 함수','데이터'), ('범위 타입','데이터'), ('집계','데이터'), ('통계','데이터'), ('p값','데이터'), ('가설 검정','데이터'), ('생존 분석','데이터'), ('중심극한정리','데이터'), ('표준오차','데이터'),
  ('AI 에이전트','AI'), ('에이전트','AI'), ('AI 평가','AI'), ('언어 모델','AI'), ('머신러닝','AI'), ('프롬프트','AI'), ('추측 디코딩','AI'), ('부동소수점','AI'), ('재현성','AI'), ('과적합','AI'), ('편향분산','AI'), ('모델평가','AI'), ('평가','AI'), ('논문','AI'), ('요약','AI'), ('설명','AI'), ('대기줄','AI'), ('피클','AI'),
  ('자동화','자동화'), ('Slack','자동화'), ('메일','자동화'),
  ('홈서버','기기'), ('스마트홈','기기'), ('키보드브리지','기기'),
  ('학습','학습'), ('자격증','학습'), ('토익스피킹','학습'), ('시험대비','학습'), ('템플릿','학습'),
  ('취업','커리어'), ('커리어','커리어'),
  ('금융','금융'), ('카드','금융'), ('청약','금융'), ('물가','금융'),
  ('쇼핑','생활'), ('쿠팡','생활'), ('장바구니','생활'), ('캘린더','생활'), ('KTX','생활'), ('건강','생활'), ('커피','생활'), ('영화','생활'), ('세차용품','생활'), ('에너지','생활'), ('히트펌프','생활'),
  ('리서치',null), ('Notion',null);

-- 글 카테고리 -> 함께 붙일 태그. 카테고리 칸은 그대로 둔다. 테스트(상태), 글쓰기(글의 모양)는 붙이지 않는다
create temporary table category_tag (category text primary key, tag text not null) on commit drop;
insert into category_tag (category, tag) values
  ('데이터베이스','데이터'), ('통계','데이터'), ('인공지능','AI'), ('개발','개발'), ('영어','학습'), ('소비','생활'), ('과학','생활');

insert into public.tag (name) select distinct new from tag_move where new is not null on conflict do nothing;

-- 글: topics 를 새 태그로 바꾼다. 잇는 표 blog.draft_tags 는 트리거(blog.link_tags)가 맞춘다
with moved as (
  select d.id, coalesce((
    select array_agg(y.name order by y.n) from (
      select distinct on (blog.tag_key(x.name)) x.name, x.n from (
        select case when m.old is null then u.t else m.new end as name, u.n
          from unnest(d.topics) with ordinality u(t, n)
          left join tag_move m on blog.tag_key(m.old) = blog.tag_key(u.t)
        union all
        select k.tag, 1000 from blog.categories c join category_tag k on k.category = c.name where c.id = d.category_id
      ) x where x.name is not null
      order by blog.tag_key(x.name), x.n
    ) y), '{}'::text[]) as topics
  from blog.drafts d
)
update blog.drafts d set topics = moved.topics from moved where d.id = moved.id and d.topics is distinct from moved.topics;

-- 작업일지: 새 태그를 붙이고 옛 태그를 뗀다
insert into work.task_tag (task_id, tag_id)
select distinct x.task_id, n.id from work.task_tag x
  join public.tag g on g.id = x.tag_id
  join tag_move m on blog.tag_key(m.old) = blog.tag_key(g.name)
  join public.tag n on blog.tag_key(n.name) = blog.tag_key(m.new)
on conflict do nothing;
delete from work.task_tag x using public.tag g, tag_move m
 where g.id = x.tag_id and blog.tag_key(m.old) = blog.tag_key(g.name) and blog.tag_key(m.new) is distinct from blog.tag_key(g.name);

-- 프로덕트: 고른 사람과 때는 그대로
insert into purchase.product_tags (product_number, picked_by, picked_at, tag_id)
select distinct on (x.product_number, n.id) x.product_number, x.picked_by, x.picked_at, n.id from purchase.product_tags x
  join public.tag g on g.id = x.tag_id
  join tag_move m on blog.tag_key(m.old) = blog.tag_key(g.name)
  join public.tag n on blog.tag_key(n.name) = blog.tag_key(m.new)
order by x.product_number, n.id, x.picked_at desc
on conflict do nothing;
delete from purchase.product_tags x using public.tag g, tag_move m
 where g.id = x.tag_id and blog.tag_key(m.old) = blog.tag_key(g.name) and blog.tag_key(m.new) is distinct from blog.tag_key(g.name);

-- 어디에도 안 붙은 옛 태그(대부분은 위에서 트리거가 이미 지웠다)
delete from public.tag g using tag_move m
 where blog.tag_key(m.old) = blog.tag_key(g.name) and blog.tag_key(m.new) is distinct from blog.tag_key(g.name)
   and not exists (select 1 from blog.draft_tags x where x.tag_id = g.id)
   and not exists (select 1 from purchase.product_tags x where x.tag_id = g.id)
   and not exists (select 1 from work.task_tag x where x.tag_id = g.id);
