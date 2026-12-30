import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTopicPosts, loadEntityContext} from '../admin/features/editor/entity-context.js';
import {entityRef} from '../admin/shared/post/entity-ref.js';

const sql = readFileSync(new URL('../supabase/migrations/20261230071000_tag_entity_link.sql', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../docs/entity-references.md', import.meta.url), 'utf8');
const github = '7f3a1b2c-3d4e-4f50-8a6b-7c8d9e0f1a2b';

test('연결은 blog.tag_entities 한 줄이고 태그·엔티티 어느 쪽이 사라져도 연결만 사라진다', () => {
  assert.match(sql, /create table blog\.tag_entities \(\s+tag_id uuid primary key references public\.tag\(id\) on delete cascade,\s+entity_id uuid not null unique references blog\.entities\(id\) on delete cascade\s+\)/);
  // 공유 표 public.tag에는 열을 얹지 않는다
  assert.doesNotMatch(sql, /alter table public\.tag/);
});

test('이미 연결된 태그는 확인 없이 다른 엔티티로 바꾸지 않고, 연결·해제는 editor write다', () => {
  assert.match(sql, /workspace_owner\('editor', 'write'\)/);
  assert.match(sql, /v_current is not null and v_current <> p_entity_id/);
  assert.match(sql, /먼저 연결을 해제해 주세요/);
  assert.match(sql, /이미 다른 태그가 연결된 엔티티예요/);
  assert.match(sql, /archived_at is null and owner_id = v_owner/);
});

test('엔티티 상세는 주제 글과 언급 글을 따로 보고 읽을 수 있는 글만 낸다', () => {
  assert.match(sql, /create view blog\.entity_post_roles with \(security_invoker = true\)/);
  assert.match(sql, /'tag'::text as role/);
  assert.match(sql, /'mention'::text as role/);
  assert.match(sql, /d\.trashed_at is null and n\.archived_at is null/);
  assert.match(sql, /workspace_owner\('editor', 'read'\)/);
});

test('문서에 태그 수명과 권한 규칙이 적혀 있다', () => {
  assert.match(doc, /태그 수명과 권한/);
  assert.match(doc, /본문 언급은 태그를 만들지 않는다/);
  assert.match(doc, /자동 승계되지 않는다/);
  assert.match(doc, /일괄 변경은 하지 않는다/);
});

test('주제 글 목록은 휴지통을 빼고 언급도 가진 글을 표시한다', () => {
  const topics = buildTopicPosts([
    {id:'d1', title:'주제만', updated_at:'2026-12-30T00:00:00Z', trashed_at:null},
    {id:'d2', title:'둘 다', updated_at:'2026-12-31T00:00:00Z', trashed_at:null},
    {id:'d3', title:'버린 글', updated_at:'2027-01-01T00:00:00Z', trashed_at:'2027-01-02T00:00:00Z'},
  ], new Set(['d2']));
  assert.deepEqual(topics.map(({id, mentioned}) => [id, mentioned]), [['d2', true], ['d1', false]]);
});

test('상세 조회는 주제 글과 언급 문장을 따로 주고 두 역할을 가진 글을 양쪽에 둔다', async () => {
  const both = {id:'d1', title:'GitHub 사용법', updated_at:'2026-12-31T00:00:00Z', created_at:'2026-12-30T00:00:00Z', trashed_at:null,
    draft_paragraphs:[{id:'p1', position:1, content:`${entityRef(github)}에서 배포했다.`}]};
  const topicOnly = {id:'d2', title:'GitHub 주제 글', updated_at:'2026-12-30T00:00:00Z', created_at:'2026-12-29T00:00:00Z', trashed_at:null,
    draft_paragraphs:[{id:'p2', position:1, content:'언급은 없다.'}]};
  const client = fakeClient({
    refs:[{draft_id:'d1'}],
    roles:[{draft_id:'d1', role:'tag'}, {draft_id:'d1', role:'mention'}, {draft_id:'d2', role:'tag'}],
    link:[{tag_id:'t1'}], tags:[{id:'t1', name:'깃허브'}],
    drafts:[both, topicOnly],
    entities:[{id:github, name:'GitHub', kind:'service', archived_at:null}],
  });
  const context = await loadEntityContext(client, github, {name:'GitHub'});
  assert.deepEqual(context.tag, {id:'t1', name:'깃허브'});
  assert.deepEqual(context.topics.map(({id, mentioned}) => [id, mentioned]), [['d1', true], ['d2', false]]);
  assert.equal(context.postCount, 1);
  assert.equal(context.sources[0].id, 'd1');
  assert.equal(context.sources[0].sentences[0].text, 'GitHub에서 배포했다.');
});

test('주제 쪽을 못 읽어도 언급 문장은 그대로 온다', async () => {
  const draft = {id:'d1', title:'배포 이야기', updated_at:'2026-12-31T00:00:00Z', created_at:'2026-12-30T00:00:00Z', trashed_at:null,
    draft_paragraphs:[{id:'p1', position:1, content:`${entityRef(github)}에서 배포했다.`}]};
  const client = fakeClient({refs:[{draft_id:'d1'}], roles:null, drafts:[draft],
    entities:[{id:github, name:'GitHub', kind:'service', archived_at:null}]});
  const context = await loadEntityContext(client, github, {name:'GitHub'});
  assert.equal(context.topics, null);
  assert.equal(context.total, 1);
});

// Supabase 질의 흉내: select().eq()/in()/is()/order() 체인을 await 할 수 있게 한다.
function fakeClient({refs = [], roles = [], link = [], tags = [], drafts = [], entities = []} = {}) {
  return {schema: () => ({from(table) {
    const state = {ids:null};
    const result = () => {
      if (table === 'draft_entity_refs') return {data:refs, error:null};
      if (table === 'entity_post_roles') return roles ? {data:roles, error:null} : {data:null, error:{message:'fail'}};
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
