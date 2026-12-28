// 글에 넣는 데이터: 쿼리는 주인만 실행하고, 공개한 글에는 저장된 결과만 나간다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import MarkdownIt from 'markdown-it';
import {dataQuery, dataTable} from '../admin/features/editor/blocks.js';
import {applyRules} from '../admin/features/editor/markdown-rules.js';
import {createQueries, queriesIn, sameResults} from '../admin/features/editor/query-run.js';
import {publishedBody} from '../lib/published.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const box = (sql, title = '') => '```data' + (title && ' ' + title) + '\n' + sql + '\n```';
const client = token => ({auth:{getSession:async () => ({data:{session:token && {access_token:token}}})}});
const answer = {columns:['영화'], rows:[['둠스데이']], fetched_at:'2026-12-28T10:00:00Z'};
function listen(t, reply = () => [200, answer]) {
  const asked = [], before = globalThis.fetch;
  globalThis.fetch = async (url, options) => { asked.push(JSON.parse(options.body).sql); const [status, body] = reply(); return new Response(JSON.stringify(body), {status}); };
  t.after(() => { globalThis.fetch = before; });
  return asked;
}

test('문단에서 쿼리를 읽는다. 상자 밖에 글이 붙어 있으면 쿼리가 아니다', () => {
  assert.equal(dataQuery(box('select 1\n\nfrom t', '본 날')), 'select 1\n\nfrom t');
  assert.equal(dataQuery(box('select 1').replaceAll('\n', '\r\n')), 'select 1');
  assert.equal(dataQuery('```data\nselect 1'), 'select 1');
  for (const other of ['글', '```database\nx\n```', box('select 1') + '\n꼬리', '앞\n' + box('select 1')]) assert.equal(dataQuery(other), null);
});

test('주인이 저장하지 않은 쿼리는 실행을 누르기 전에는 나가지 않는다', async t => {
  const asked = listen(t), queries = createQueries(client('t'), 'me');
  const parts = [{position:2, content:box('select 2'), saved_by:null}, {position:1, content:box('select 1'), saved_by:'me'}, {position:3, content:box('select 3'), saved_by:'claude'}, {position:null, content:box('select 4'), saved_by:'me'}];
  assert.deepEqual(queriesIn(parts).map(({n, query}) => [n, query]), [[1, 'select 1'], [2, 'select 2'], [3, 'select 3']]);
  queries.open(parts);
  assert.deepEqual(['select 1', 'select 2', 'select\n  3', 'select 5'].map(queries.waits), [false, true, true, false]);
  await queries.run('select 1');
  await assert.rejects(queries.run('select 2'), {code:'held'});
  assert.deepEqual(asked, ['select 1']);
  await queries.press('select 2');
  queries.open(parts); // 글을 다시 열어도 누른 것은 그대로다
  assert.equal(queries.waits('select 2'), false);
  assert.equal(queries.waits('select 3'), true);
});

test('글을 쓰는 동안에는 내 쿼리도 실행을 눌러야 나간다', async t => {
  const asked = listen(t), queries = createQueries(client('t'), 'me');
  queries.open([{position:1, content:box('select 1'), saved_by:'me'}]);
  assert.equal(queries.waits('select 1'), false);
  queries.write();
  assert.equal(queries.waits('select 1') && queries.waits('select 2'), true);
  assert.deepEqual(asked, []);
  await queries.press('select 1');
  assert.deepEqual([asked, queries.known('select 1')], [['select 1'], answer]);
});

test('같은 쿼리가 도는 중이면 한 번만 보내고, 거절은 까닭과 함께 온다', async t => {
  const asked = listen(t), queries = createQueries(client('t'), 'me');
  await Promise.all([queries.run('select 1'), queries.run('select 1')]);
  assert.equal(asked.length, 1);
  assert.deepEqual(queries.known('select 1'), answer);
  listen(t, () => [403, {error:'owner'}]);
  await assert.rejects(queries.run('select 9'), {code:'owner'});
  await assert.rejects(createQueries(client(null), 'me').run('select 9'), {code:'auth'});
});

test('저장한 결과와 지금 결과를 견준다', () => {
  const now = [{n:2, query:'q', columns:['a'], rows:[['1']]}];
  assert.equal(sameResults([{n:2, columns:['a'], rows:[['1']]}], now), true);
  assert.equal(sameResults([{n:2, columns:['a'], rows:[['2']]}], now), false);
  assert.equal(sameResults(undefined, now), false);
});

test('결과를 표로 그린다: 막대와 줄바꿈, 없는 값, 태그', () => {
  const html = dataTable('본 날', {columns:['영화', '관'], rows:[['a|b\nc', null], ['<img src=x>', '7관']]});
  assert.match(html, /a\|b c/);
  assert.doesNotMatch(html, /<img/);
});

test('글 관리에서는 쿼리를 실행할 자리를, 공개한 글에서는 저장된 결과만 보인다', () => {
  const md = new MarkdownIt();
  applyRules(md, {}, {edit:true});
  assert.match(md.render('글\n\n' + box('select 1')), /data-blk="data"/);
  assert.match(md.render('글\n' + box('select 1')), /앞뒤로 한 줄씩/);
  assert.match(md.render('> ' + box('select 1').replaceAll('\n', '\n> ')), /앞뒤로 한 줄씩/);
  const row = {draft_id:'d', title:'t', paragraphs:['글', '```data 본 날\n```'], comments_public:false, publication_comments:[], publication_images:[]};
  const shown = results => JSON.stringify(publishedBody({...row, publication_query_results:results}));
  assert.match(shown([{n:2, columns:['영화'], rows:[['둠스데이']]}]), /둠스데이/);
  assert.doesNotMatch(shown([]), /data-blk/);
});

test('실행 함수는 주인 계정만 받고, 공개본에는 쿼리가 담기지 않는다', () => {
  const run = read('_supabase/hojin-dw/functions/run-query/index.ts');
  assert.match(run, /payload\.sub !== OWNER \|\| meta\?\.blog_admin !== true\) return json\(403/);
  assert.match(read('_supabase/hojin-dw/functions/run-query/run.js'), /sql\.begin\("read only"/);
  assert.doesNotMatch(read('lib/posts.js'), /publication_query_results\([^)]*query/);
});
