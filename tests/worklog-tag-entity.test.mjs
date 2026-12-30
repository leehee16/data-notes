import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildWorklogTasks, loadEntityContext} from '../admin/features/editor/entity-context.js';
import {entityNamesByTask, filterEntries} from '../admin/features/worklog/worklog-logic.js';
import {entityRef} from '../admin/shared/post/entity-ref.js';

const sql = readFileSync(new URL('../supabase/migrations/20261230073000_worklog_tag_entity.sql', import.meta.url), 'utf8');
const github = '7f3a1b2c-3d4e-4f50-8a6b-7c8d9e0f1a2b';

test('엔티티 상세 작업일지 뷰는 접근 가능한 기록만 글과 따로 낸다', () => {
  assert.match(sql, /create view blog\.entity_worklog_tasks with \(security_invoker = true\)/);
  assert.match(sql, /join work\.task_tag x on x\.tag_id = l\.tag_id/);
  assert.match(sql, /n\.archived_at is null/);
  assert.match(sql, /workspace_owner\('editor', 'read'\)/);
  assert.match(sql, /workspace_owner\('worklog'\)/);
  assert.match(sql, /grant select on blog\.entity_worklog_tasks to authenticated/);
});

test('list_tasks 태그 필터와 낱말 검색이 대표 이름·별칭까지 찾는다', () => {
  assert.match(sql, /blog\.tag_key\(g\.name\) = blog\.tag_key\(p_tag\)/);
  assert.match(sql, /blog\.entity_key\(p_tag\) in \(\s+select blog\.entity_key\(label\) from unnest\(array_prepend\(n\.name, n\.aliases\)\) label\)/);
  assert.match(sql, /string_agg\(concat_ws\(' ', n\.name, array_to_string\(n\.aliases, ' '\)\), ' '\)/);
  assert.match(sql, /security invoker/);
});

test('연결 해제는 기존 set_tag_entity가 맡고 이 마이그레이션은 기록을 일괄 변경하지 않는다', () => {
  assert.doesNotMatch(sql, /delete from work\.|update work\.|delete from public\.tag|update public\.tag/);
  assert.doesNotMatch(sql, /insert into blog\.tag_entities/);
});

test('작업일지 목록은 마지막으로 한 날이 늦은 순서다', () => {
  const rows = buildWorklogTasks([
    {task_id:'w1', number:10, title:'옛 기록', writer:'muse', last_date:'2026-12-29', recorded_at:'2026-12-29T00:00:00Z'},
    {task_id:'w2', number:11, title:'새 기록', writer:'pickle', last_date:'2026-12-30', recorded_at:'2026-12-30T00:00:00Z'},
    {task_id:null, number:12, title:'깨진 줄'},
  ]);
  assert.deepEqual(rows.map(({id, number}) => [id, number]), [['w2', 11], ['w1', 10]]);
});

test('상세 조회는 작업일지를 주제 글·언급과 따로 주고, 못 읽으면 그 칸만 null이다', async () => {
  const draft = {id:'d1', title:'GitHub 사용법', updated_at:'2026-12-31T00:00:00Z', created_at:'2026-12-30T00:00:00Z', trashed_at:null,
    draft_paragraphs:[{id:'p1', position:1, content:`${entityRef(github)}에서 배포했다.`}]};
  const base = {
    refs:[{draft_id:'d1'}], roles:[{draft_id:'d1', role:'tag'}],
    link:[{tag_id:'t1'}], tags:[{id:'t1', name:'깃허브'}], drafts:[draft],
    entities:[{id:github, name:'GitHub', kind:'service', archived_at:null}],
  };
  const worklog = [{task_id:'w1', number:42, title:'깃허브 이슈 정리', writer:'muse',
    last_date:'2026-12-30', recorded_at:'2026-12-30T01:00:00Z'}];
  const context = await loadEntityContext(fakeClient({...base, worklog}), github, {name:'GitHub'});
  assert.deepEqual(context.worklog.map(({id, number, title}) => [id, number, title]),
    [['w1', 42, '깃허브 이슈 정리']]);
  assert.deepEqual(context.topics.map(topic => topic.id), ['d1']);
  assert.equal(context.postCount, 1);

  const failed = await loadEntityContext(fakeClient({...base, worklog:null}), github, {name:'GitHub'});
  assert.equal(failed.worklog, null);
  assert.deepEqual(failed.topics.map(topic => topic.id), ['d1']);
  assert.equal(failed.total, 1);
});

test('연결된 엔티티 이름·별칭은 보관한 것을 빼고 테스크별로 모인다', () => {
  const names = entityNamesByTask(
    [{task_id:'w1', tag_id:'t1'}, {task_id:'w2', tag_id:'t2'}, {task_id:'w3', tag_id:'t3'}],
    [{tag_id:'t1', entity_id:'e1'}, {tag_id:'t2', entity_id:'e2'}],
    [{id:'e1', name:'GitHub', aliases:['깃헙', 'GH'], archived_at:null},
     {id:'e2', name:'옛것', aliases:[], archived_at:'2026-12-30T00:00:00Z'}]);
  assert.deepEqual(names.get('w1'), ['GitHub', '깃헙', 'GH']);
  assert.equal(names.has('w2'), false);
  assert.equal(names.has('w3'), false);
});

test('작업일지 화면 검색과 태그 필터가 대표 이름·별칭으로 같은 기록을 찾는다', () => {
  const entry = {log_date:'2026-12-30', result:'이슈를 정리했다',
    task:{id:'w1', number:42, title:'이슈 정리', tags:['깃허브'], entityNames:['GitHub', '깃헙'],
      recorded_at:'2026-12-30T01:00:00Z', request:[], fact:[]}};
  const other = {log_date:'2026-12-30', result:'다른 일',
    task:{id:'w2', number:43, title:'다른 일', tags:['택배'], entityNames:[],
      recorded_at:'2026-12-30T02:00:00Z', request:[], fact:[]}};
  const entries = [entry, other];
  const now = new Date('2026-12-30T03:00:00Z');
  const ids = filters => filterEntries(entries, filters, now).map(one => one.task.id);
  assert.deepEqual(ids({query:'GitHub'}), ['w1']);
  assert.deepEqual(ids({query:'깃헙'}), ['w1']);
  assert.deepEqual(ids({tag:'GitHub'}), ['w1']);
  assert.deepEqual(ids({tag:'깃헙'}), ['w1']);
  assert.deepEqual(ids({tag:'깃허브'}), ['w1']);
});

// Supabase 질의 흉내: select().eq()/in()/is()/order() 체인을 await 할 수 있게 한다.
function fakeClient({refs = [], roles = [], link = [], tags = [], drafts = [], entities = [], worklog = []} = {}) {
  return {schema: () => ({from(table) {
    const state = {ids:null};
    const result = () => {
      if (table === 'draft_entity_refs') return {data:refs, error:null};
      if (table === 'entity_post_roles') return {data:roles, error:null};
      if (table === 'entity_worklog_tasks') return worklog ? {data:worklog, error:null} : {data:null, error:{message:'fail'}};
      if (table === 'tag_entities') return {data:link, error:null};
      if (table === 'tags') return {data:tags, error:null};
      if (table === 'drafts') return {data:drafts.filter(row => !state.ids || state.ids.includes(row.id)), error:null};
      if (table === 'entities') return {data:entities.filter(row => !state.ids || state.ids.includes(row.id)), error:null};
      return {data:[], error:null};
    };
    const query = {
      select: () => query,
      eq: () => query,
      in: (column, ids) => { state.ids = ids; return query; },
      is: () => query,
      order: () => query,
      then: (resolve, reject) => { Promise.resolve(result()).then(resolve, reject); return query; },
    };
    return query;
  }})};
}
