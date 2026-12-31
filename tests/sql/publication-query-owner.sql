\set ON_ERROR_STOP on
-- 빈 격리 PostgreSQL DB 전용. 운영 DB/Supabase에 실행하지 않는다.
-- 저장소 루트에서 로컬 socket의 superuser로 실행(CREATE ROLE 및 SET ROLE 필요):
-- psql -X -v ON_ERROR_STOP=1 -d publication_query_owner_test -f tests/sql/publication-query-owner.sql
-- anon/authenticated 역할과 auth/blog 스키마가 없는 DB가 전제다. 모든 fixture/역할/변경은 롤백한다.
-- 인증/JWT와 account 테이블은 최소 모형이며, 원본 migration의 실제 쿼리 테이블/정책/RPC를 실행한다.
begin;
set local plpgsql.check_asserts = on;
create role anon nologin nosuperuser nobypassrls;
create role authenticated nologin nosuperuser nobypassrls;
create schema auth;
create schema blog;

create function auth.jwt() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
$$;
create function auth.uid() returns uuid
language sql stable set search_path = '' as $$ select (auth.jwt()->>'sub')::uuid $$;
create table public.account (key text primary key, login_id uuid unique);
create table public.account_access (
  account text references public.account(key), area text, owner text references public.account(key),
  access text check (access in ('read', 'write', 'manage')), primary key (account, area)
);
-- 20261228104625_accounts.sql의 함수와 같은 DB 기반 권한 판정. JWT의 access/blog_admin만 믿지 않는다.
create function public.workspace_owner(p_area text, p_access text default 'read') returns uuid
language sql stable security definer set search_path = '' as $$
  select o.login_id from public.account a
  join public.account_access p on p.account = a.key join public.account o on o.key = p.owner
  where a.login_id = auth.uid() and p.area = p_area
    and array_position(array['read', 'write', 'manage'], p.access)
      >= array_position(array['read', 'write', 'manage'], p_access)
$$;
revoke execute on function public.workspace_owner(text, text) from public, anon;
grant execute on function public.workspace_owner(text, text) to authenticated;
create function public.readable_workspace(p_area text, p_access text default 'read') returns uuid
language sql stable security definer set search_path = '' as $$
  select nullif(public.workspace_owner(p_area, p_access), auth.uid())
$$;
revoke execute on function public.readable_workspace(text, text) from public, anon;
grant execute on function public.readable_workspace(text, text) to authenticated;

-- blog로 이동한 최종 이름과 원본 RPC에 필요한 최소 열.
create table blog.drafts (
  id uuid primary key, author_id uuid not null, trashed_at timestamptz,
  title text not null, category_id uuid, cover_image_id uuid
);
create table blog.draft_paragraphs (
  id uuid primary key, draft_id uuid references blog.drafts(id), position integer, content text
);
create table blog.publications (
  draft_id uuid primary key references blog.drafts(id) on delete cascade,
  title text not null, category_id uuid, cover_image_id uuid,
  paragraphs text[] not null, comments_public boolean not null default false
);
create table blog.comments (id uuid primary key, paragraph_id uuid references blog.draft_paragraphs(id));
create table blog.publication_comments (
  comment_id uuid primary key, draft_id uuid references blog.publications(draft_id) on delete cascade, n integer
);
-- 공개 정책은 draft RLS를 우회하여 휴지통 여부만 판정한다(원본 draft_is_kept와 동일).
create function blog.draft_is_kept(p_draft uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from blog.drafts d where d.id = p_draft and d.trashed_at is null)
$$;
revoke execute on function blog.draft_is_kept(uuid) from public;
grant execute on function blog.draft_is_kept(uuid) to anon, authenticated;
-- set_public_with_results 생성에만 필요하다. 이 테스트는 공개 쓰기 RPC를 호출하지 않는다.
create function blog.set_public(uuid, integer, text) returns void
language plpgsql set search_path = '' as $$ begin raise exception 'fixture: set_public is not exercised'; end $$;

alter table blog.drafts enable row level security;
alter table blog.draft_paragraphs enable row level security;
alter table blog.publications enable row level security;
alter table blog.comments enable row level security;
alter table blog.publication_comments enable row level security;
grant usage on schema auth, blog to anon, authenticated;
grant select on blog.drafts, blog.draft_paragraphs, blog.comments to authenticated;
grant select on blog.publications, blog.publication_comments to anon, authenticated;
-- 기존 관리자/위임 독자 정책의 읽기 범위. 익명은 drafts를 SELECT할 수 없다.
create policy owner_admin_read on blog.drafts for select to authenticated
using ((select auth.jwt()->'app_metadata'->'blog_admin') = 'true'::jsonb and author_id = (select auth.uid()));
create policy workspace_reader on blog.drafts for select to authenticated
using (author_id = (select public.readable_workspace('editor')));
create policy draft_owner_read on blog.draft_paragraphs for select to authenticated
using (exists (select 1 from blog.drafts d where d.id = draft_id));
create policy draft_owner_read on blog.comments for select to authenticated
using (exists (select 1 from blog.draft_paragraphs g where g.id = paragraph_id));
create policy published_read on blog.publications for select to anon, authenticated
using (blog.draft_is_kept(draft_id));
create policy published_read on blog.publication_comments for select to anon, authenticated
using (exists (select 1 from blog.publications p where p.draft_id = publication_comments.draft_id));

-- 원본을 적용하여 취약 정책, split_query, take_out_queries, 실제 changed_publications를 함께 검증한다.
\ir ../../supabase/migrations/20261228103056_publication_query_results.sql
-- 이전 migration에서 RPC에 부여한 EXECUTE와 옛 public 호환 invoker 경로를 재현한다.
revoke execute on function blog.changed_publications() from public, anon;
grant execute on function blog.changed_publications() to authenticated;
create function public.blog_changed_publications() returns table(draft_id uuid)
language sql stable set search_path = '' as $$ select * from blog.changed_publications() $$;
revoke execute on function public.blog_changed_publications() from public, anon;
grant execute on function public.blog_changed_publications() to authenticated;

insert into public.account values
 ('owner_a', '00000000-0000-0000-0000-000000000001'),
 ('owner_b', '00000000-0000-0000-0000-000000000002'),
 ('reader_a', '00000000-0000-0000-0000-000000000003'),
 ('reader_b', '00000000-0000-0000-0000-000000000004'),
 ('writer_a', '00000000-0000-0000-0000-000000000006'),
 ('visitor', '00000000-0000-0000-0000-000000000009');
insert into public.account_access values
 ('owner_a', 'editor', 'owner_a', 'manage'), ('owner_b', 'editor', 'owner_b', 'manage'),
 ('reader_a', 'editor', 'owner_a', 'read'), ('reader_b', 'editor', 'owner_b', 'read'),
 ('writer_a', 'editor', 'owner_a', 'write'), ('visitor', 'dashboard', 'owner_a', 'read');
insert into blog.drafts(id, author_id, title, trashed_at) values
 ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'A unchanged', null),
 ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'A SQL changed', null),
 ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', 'B unchanged', null),
 ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'A trashed', now()),
 ('10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'A private', null);
insert into blog.draft_paragraphs(id, draft_id, position, content)
select id, id, 1, E'```data\nselect ' || right(id::text, 1) || E'\n```' from blog.drafts;
insert into blog.publications(draft_id, title, paragraphs)
select d.id, d.title, array[g.content] from blog.drafts d join blog.draft_paragraphs g on g.draft_id = d.id
where d.id <> '10000000-0000-0000-0000-000000000005';
insert into blog.publication_query_results(draft_id, n, query, columns, rows, fetched_at)
select draft_id, 1, 'select ' || right(draft_id::text, 1), array['value'], '[[42]]'::jsonb, '2026-12-28T10:00:00Z'
from blog.publications;
-- 공개 문단의 표시 글자는 그대로인데 SQL만 바뀐다. RPC가 원본 query를 못 읽으면 unchanged도 오판한다.
update blog.draft_paragraphs set content = E'```data\nselect 200\n```'
where draft_id = '10000000-0000-0000-0000-000000000002';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000009","role":"authenticated","app_metadata":{}}';
do $$ begin
  assert current_user = 'authenticated' and not (select rolbypassrls from pg_roles where rolname = current_user);
  assert public.workspace_owner('editor', 'read') is null;
  assert (select count(*) from blog.drafts) = 0;
  assert (select count(query) from blog.publication_query_results) = 3, 'before: editor 권한 없는 로그인도 공개 SQL을 읽는 결함';
end $$;
reset role;
\ir ../../supabase/migrations/20270101010000_publication_query_owner.sql

-- ACL/정책/RPC 정의도 확인한다. 보안 변경은 행 정책뿐이며 RPC는 계속 invoker다.
do $$ begin
  assert (select count(*) from pg_policy where polrelid = 'blog.publication_query_results'::regclass) = 2;
  assert (select polroles = array['anon'::regrole::oid] from pg_policy
    where polrelid = 'blog.publication_query_results'::regclass and polname = 'published_read');
  assert (select polroles = array['authenticated'::regrole::oid] from pg_policy
    where polrelid = 'blog.publication_query_results'::regclass and polname = 'workspace_owner_read');
  assert has_table_privilege('authenticated', 'blog.publication_query_results', 'SELECT');
  assert not has_table_privilege('anon', 'blog.publication_query_results', 'SELECT');
  assert has_column_privilege('anon', 'blog.publication_query_results', 'draft_id', 'SELECT');
  assert has_column_privilege('anon', 'blog.publication_query_results', 'n', 'SELECT');
  assert has_column_privilege('anon', 'blog.publication_query_results', 'columns', 'SELECT');
  assert has_column_privilege('anon', 'blog.publication_query_results', 'rows', 'SELECT');
  assert not has_column_privilege('anon', 'blog.publication_query_results', 'query', 'SELECT');
  assert not has_column_privilege('anon', 'blog.publication_query_results', 'fetched_at', 'SELECT');
  assert not (select prosecdef from pg_proc where oid = 'blog.changed_publications()'::regprocedure);
  assert not (select prosecdef from pg_proc where oid = 'public.blog_changed_publications()'::regprocedure);
end $$;

-- 무권한 로그인: 원본/SELECT */안전한 열 직접 조회 모두 빈 행. 에러/우회함수로 원본을 노출하지 않는다.
set local role authenticated;
do $$ begin
  assert (select count(*) from blog.publication_query_results) = 0, 'after: visitor SELECT * blocked by RLS';
  assert (select count(query) from blog.publication_query_results) = 0;
  assert not exists (select draft_id, n, columns, rows from blog.publication_query_results);
  assert not exists (select 1 from blog.changed_publications());
  assert not exists (select 1 from public.blog_changed_publications());
end $$;

-- 익명 결과 읽기: drafts 권한이나 workspace_owner EXECUTE 없이 기존 공개 열만 가능.
set local role anon;
set local request.jwt.claims = '{}';
do $$ begin
  assert (select count(draft_id) from blog.publication_query_results) = 3;
  assert (select rows = '[[42]]'::jsonb and columns = array['value'] and n = 1
    from blog.publication_query_results where draft_id = '10000000-0000-0000-0000-000000000001');
  assert not exists (select draft_id from blog.publication_query_results
    where draft_id in ('10000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000005'));
  begin
    perform query from blog.publication_query_results;
    raise exception 'anon query SELECT unexpectedly succeeded';
  exception when insufficient_privilege then null; end;
  begin
    perform fetched_at from blog.publication_query_results;
    raise exception 'anon fetched_at SELECT unexpectedly succeeded';
  exception when insufficient_privilege then null; end;
  begin
    perform * from blog.publication_query_results;
    raise exception 'anon SELECT * unexpectedly succeeded';
  exception when insufficient_privilege then null; end;
end $$;
-- 로그인한 공개 방문자도 lib/posts.js처럼 anon 요청을 사용하면 결과가 유지된다.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000009","role":"authenticated","app_metadata":{}}';
do $$ begin
  assert current_user = 'anon';
  assert (select count(draft_id) from blog.publication_query_results) = 3, 'logged-in public route remains readable as anon';
end $$;

-- 관리자 소유 범위의 SQL/fetched_at/전체 조회와 SQL-only 변경 감지 두 RPC를 유지한다.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated","app_metadata":{"blog_admin":true}}';
do $$ begin
  assert public.workspace_owner('editor', 'read') = '00000000-0000-0000-0000-000000000001'::uuid;
  assert (select array_agg(draft_id order by draft_id) from blog.publication_query_results)
    = array['10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002']::uuid[];
  assert (select query = 'select 1' and fetched_at = '2026-12-28T10:00:00Z'::timestamptz
    from blog.publication_query_results where draft_id = '10000000-0000-0000-0000-000000000001');
  assert (select array_agg(draft_id) from blog.changed_publications()) = array['10000000-0000-0000-0000-000000000002']::uuid[];
  assert (select array_agg(draft_id) from public.blog_changed_publications()) = array['10000000-0000-0000-0000-000000000002']::uuid[];
  begin
    update blog.publication_query_results set query = 'select leaked';
    raise exception 'authenticated UPDATE unexpectedly succeeded';
  exception when insufficient_privilege then null; end;
end $$;

-- 위임된 editor read는 자신의 로그인 ID가 아니라 부여된 주인의 자료만 읽는다.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated","app_metadata":{}}';
do $$ begin
  assert public.workspace_owner('editor', 'read') <> auth.uid();
  assert (select count(query) from blog.publication_query_results) = 2;
  assert not exists (select 1 from blog.publication_query_results where draft_id = '10000000-0000-0000-0000-000000000003');
  assert (select array_agg(draft_id) from blog.changed_publications()) = array['10000000-0000-0000-0000-000000000002']::uuid[];
end $$;
-- write도 read를 충족한다.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000006","role":"authenticated","app_metadata":{}}';
do $$ begin assert (select count(query) from blog.publication_query_results) = 2; end $$;
-- 다른 작업공간 editor 독자/관리자는 B 원본만 읽는다.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000004","role":"authenticated","app_metadata":{}}';
do $$ begin
  assert (select array_agg(draft_id) from blog.publication_query_results) = array['10000000-0000-0000-0000-000000000003']::uuid[];
  assert not exists (select 1 from blog.changed_publications());
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated","app_metadata":{"blog_admin":true}}';
do $$ begin assert (select count(query) from blog.publication_query_results) = 1; end $$;

-- publication의 공개 정책이 넓어져도 원본의 명시적인 휴지통/소유자 경계가 작동한다.
reset role;
create policy fixture_wide_publications on blog.publications for select to authenticated using (true);
create policy fixture_wide_drafts on blog.drafts for select to authenticated using (true);
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated","app_metadata":{}}';
do $$ begin
  assert (select count(*) from blog.drafts) = 5 and (select count(*) from blog.publications) = 4;
  assert (select count(query) from blog.publication_query_results) = 2, 'explicit owner/trashed predicates, not just joined-table RLS';
end $$;
reset role;
drop policy fixture_wide_publications on blog.publications;
drop policy fixture_wide_drafts on blog.drafts;

-- editor 권한 회수는 같은 JWT의 오래된 access/blog_admin 주장보다 우선한다.
delete from public.account_access where account = 'owner_a' and area = 'editor';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated","app_metadata":{"blog_admin":true,"access":{"editor":{"owner":"00000000-0000-0000-0000-000000000001","access":"manage"}}}}';
do $$ begin
  assert (select count(*) from blog.drafts) = 4, 'legacy admin can still see own drafts';
  assert public.workspace_owner('editor', 'read') is null;
  assert (select count(query) from blog.publication_query_results) = 0, 'legacy admin/JWT alone cannot bypass editor access';
end $$;
reset role;
insert into public.account_access values ('owner_a', 'editor', 'owner_a', 'manage');

-- 비공개 전환: publication 삭제와 FK cascade로 결과가 제거되어 익명/위임 독자 모두 못 읽는다.
delete from blog.publications where draft_id = '10000000-0000-0000-0000-000000000002';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated","app_metadata":{}}';
do $$ begin
  assert (select count(query) from blog.publication_query_results) = 1;
  assert not exists (select 1 from blog.publication_query_results where draft_id = '10000000-0000-0000-0000-000000000002');
  assert not exists (select 1 from blog.changed_publications());
end $$;
set local role anon;
set local request.jwt.claims = '{}';
do $$ begin
  assert (select count(draft_id) from blog.publication_query_results) = 2;
  assert not exists (select draft_id from blog.publication_query_results where draft_id = '10000000-0000-0000-0000-000000000002');
end $$;
reset role;
rollback;
\echo publication-query-owner: RLS assertions passed (fixtures rolled back)
