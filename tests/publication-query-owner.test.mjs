// 실제 RLS 실행은 tests/sql/publication-query-owner.sql; 여기서는 보안 패치의 범위와 공개 요청 경로를 검사한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const migrationName = '20270101010000_publication_query_owner.sql';
const migration = read('supabase/migrations/' + migrationName);
const statements = migration.replace(/^\s*--.*$/gm, '').trim();
const original = read('supabase/migrations/20261228103056_publication_query_results.sql');
const sqlTest = read('tests/sql/publication-query-owner.sql');

// 권한을 더하는 새 permissive 정책만으로는 기존 공개 정책의 OR 조건을 막을 수 없다.
test('기존 공개 정책의 authenticated 적용을 제거하고 anon 정책은 그대로 둔다', () => {
  assert.match(original, /grant select on blog\.publication_query_results to authenticated;/);
  assert.match(original, /create policy published_read on blog\.publication_query_results for select to anon, authenticated/);
  assert.match(statements, /^alter policy published_read on blog\.publication_query_results to anon;/);
  assert.doesNotMatch(statements, /alter policy published_read[^;]*using/i);
  assert.doesNotMatch(statements, /for select to anon, authenticated/i);
});

test('원본 조회는 editor read 소유 범위의 공개본과 유효한 초안에 한정한다', () => {
  assert.match(statements, /create policy workspace_owner_read on blog\.publication_query_results for select to authenticated\s+using \(exists \(/);
  assert.match(statements, /from blog\.publications p\s+join blog\.drafts d on d\.id = p\.draft_id/);
  assert.match(statements, /where p\.draft_id = publication_query_results\.draft_id\s+and d\.author_id = \(select public\.workspace_owner\('editor', 'read'\)\)\s+and d\.trashed_at is null/);
  assert.doesNotMatch(statements, /\bor\b|auth\.uid\(\)|auth\.jwt\(\)|blog_admin|readable_workspace/i);
});

test('신규 migration은 두 정책 문장뿐이고 기존 ACL, 데이터, 함수는 수정하지 않는다', () => {
  assert.equal(statements.split(';').filter(s => s.trim()).length, 2);
  assert.doesNotMatch(statements, /\b(grant|revoke|insert|update|delete|truncate|function|view|security definer)\b/i);
  assert.match(original, /grant select \(draft_id, n, columns, rows\) on blog\.publication_query_results to anon;/);
  const files = readdirSync(new URL('../supabase/migrations/', import.meta.url));
  assert.equal(files.filter(name => name.startsWith('20270101010000_')).length, 1);
  assert.ok(files.includes(migrationName));
});

test('기존 SQL 변경 감지 RPC는 invoker이며 결과 옆의 원본 query를 계속 비교한다', () => {
  const first = read('supabase/migrations/20261227112621_changed_publications.sql');
  const moved = read('supabase/migrations/20261227132827_move_blog_tables.sql');
  assert.match(first, /language sql stable security invoker/);
  assert.match(moved, /create function public\.blog_changed_publications\(\)[\s\S]*?language sql stable set search_path to '' as \$\$ select \* from blog\.changed_publications\(\) \$\$/);
  const changed = original.slice(original.indexOf('create or replace function blog.changed_publications()'));
  assert.doesNotMatch(changed, /security definer/i);
  assert.match(changed, /array_agg\(r\.n \|\| ' ' \|\| r\.query order by r\.n\) from blog\.publication_query_results r/);
  assert.doesNotMatch(statements, /changed_publications|set_public_with_results/);
});

test('로그인한 공개 방문자의 결과 요청에도 사용자 JWT나 쿠키를 전달하지 않는다', async () => {
  const source = read('lib/posts.js');
  const helper = source.match(/async function publishedRows\(params, from = 'publications', signal\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(helper, 'publishedRows helper must remain identifiable');
  assert.doesNotMatch(helper, /Authorization|Bearer|getSession|cookies\(|headers\(|access_token/);
  assert.match(source, /publication_query_results\(n,columns,rows\)/);
  assert.doesNotMatch(source, /publication_query_results\([^)]*\b(query|fetched_at)\b/);
  const calls = [];
  const rows = [{paragraphs:['```data\n```'], publication_query_results:[{n:1, columns:['value'], rows:[[42]]}]}];
  const publishedRows = runInNewContext(helper + '\npublishedRows;', {
    URL, URLSearchParams,
    publicSettings: async () => ({url:'https://example.invalid', publishable_key:'public-key'}),
    // 모형 세션이 있어도 publicSettings의 키만 사용한다. fetch는 완전 모형이고 네트워크에 나가지 않는다.
    session: {access_token:'signed-in-user-jwt'},
    fetch: async (url, options) => {
      calls.push({url, options});
      return {ok:true, json:async () => rows};
    }
  });
  assert.equal(await publishedRows({select:'paragraphs,publication_query_results(n,columns,rows)'}), rows);
  assert.equal(calls.length, 1);
  const {url, options} = calls[0];
  assert.equal(url.pathname, '/rest/v1/publications');
  assert.equal(url.searchParams.get('select'), 'paragraphs,publication_query_results(n,columns,rows)');
  assert.deepEqual({...options.headers}, {apikey:'public-key', 'Accept-Profile':'blog'});
  assert.equal(options.cache, 'no-store');
  assert.equal(options.credentials, undefined);
});

test('SQL 검증은 격리 transaction의 실제 역할/RLS로 취약 정책부터 신규 migration까지 실행한다', () => {
  assert.match(sqlTest, /\\set ON_ERROR_STOP on/);
  assert.match(sqlTest, /begin;[\s\S]*set local plpgsql\.check_asserts = on;/);
  assert.match(sqlTest, /create role anon nologin nosuperuser nobypassrls;/);
  assert.match(sqlTest, /create role authenticated nologin nosuperuser nobypassrls;/);
  assert.match(sqlTest, /create function auth\.jwt\(\)[\s\S]*current_setting\('request\.jwt\.claims', true\)/);
  assert.match(sqlTest, /create function public\.workspace_owner[\s\S]*join public\.account_access/);
  assert.match(sqlTest, /alter table blog\.drafts enable row level security;/);
  assert.match(original, /alter table blog\.publication_query_results enable row level security;/);
  assert.match(sqlTest, /\\ir \.\.\/\.\.\/supabase\/migrations\/20261228103056_publication_query_results\.sql/);
  assert.match(sqlTest, /\\ir \.\.\/\.\.\/supabase\/migrations\/20270101010000_publication_query_owner\.sql/);
  const patchAt = sqlTest.indexOf('\\ir ../../supabase/migrations/' + migrationName);
  assert.match(sqlTest.slice(0, patchAt), /count\(query\) from blog\.publication_query_results\) = 3/);
  assert.match(sqlTest.slice(patchAt), /count\(query\) from blog\.publication_query_results\) = 0/);
  assert.match(sqlTest, /reset role;\s+rollback;/);
  assert.doesNotMatch(sqlTest, /assert_dummy_placeholder|\bcommit;|disable row level security|set[^;]*row_security\s*=\s*off/i);
});

test('실제 SQL 회귀는 공개 열, 원본 차단, 위임/다른 소유자, 휴지통, 비공개와 invoker를 assert한다', () => {
  assert.match(sqlTest, /set local role anon;/);
  assert.match(sqlTest, /set local role authenticated;/);
  for (const column of ['draft_id', 'n', 'columns', 'rows', 'query', 'fetched_at']) {
    assert.ok(sqlTest.includes("'" + column + "', 'SELECT'"), column + ' ACL assertion');
  }
  assert.match(sqlTest, /anon query SELECT unexpectedly succeeded/);
  assert.match(sqlTest, /anon fetched_at SELECT unexpectedly succeeded/);
  assert.match(sqlTest, /anon SELECT \* unexpectedly succeeded/);
  assert.match(sqlTest, /exception when insufficient_privilege then null; end;/);
  assert.match(sqlTest, /public\.workspace_owner\('editor', 'read'\) <> auth\.uid\(\)/);
  assert.match(sqlTest, /explicit owner\/trashed predicates, not just joined-table RLS/);
  assert.match(sqlTest, /delete from public\.account_access where account = 'owner_a' and area = 'editor';/);
  assert.match(sqlTest, /legacy admin\/JWT alone cannot bypass editor access/);
  assert.match(sqlTest, /logged-in public route remains readable as anon/);
  assert.match(sqlTest, /delete from blog\.publications where draft_id/);
  assert.match(sqlTest, /assert not \(select prosecdef from pg_proc where oid = 'blog\.changed_publications\(\)'::regprocedure\)/);
  assert.match(sqlTest, /select array_agg\(draft_id\) from blog\.changed_publications\(\)/);
  assert.match(sqlTest, /select array_agg\(draft_id\) from public\.blog_changed_publications\(\)/);
});
