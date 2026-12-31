-- 공개 결과는 anon의 기존 열(draft_id, n, columns, rows)로 읽는다.
-- authenticated는 query까지 SELECT할 수 있으므로 공개 행 정책을 함께 쓰면 원본 SQL이 새어나간다.
-- lib/posts.js는 로그인 여부와 무관하게 사용자 JWT 없이 publishable key로 공개 결과를 요청한다.
-- 테이블/열 권한과 changed_publications의 invoker 실행은 그대로 두고, 원본 조회의 행 범위만 좁힌다.
alter policy published_read on blog.publication_query_results to anon;

create policy workspace_owner_read on blog.publication_query_results for select to authenticated
using (exists (
  select 1
  from blog.publications p
  join blog.drafts d on d.id = p.draft_id
  where p.draft_id = publication_query_results.draft_id
    and d.author_id = (select public.workspace_owner('editor', 'read'))
    and d.trashed_at is null
));
