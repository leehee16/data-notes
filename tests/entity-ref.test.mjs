import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import MarkdownIt from 'markdown-it';
import { applyRules } from '../admin/shared/post/markdown-rules.js';
import { entityRef, entityIdsIn, entitySentences, entityTokenPositions, cleanEntitySentence, entityKindName } from '../admin/shared/post/entity-ref.js';
import { buildEntityContext, loadEntityContext, readEntities } from '../admin/features/editor/entity-context.js';

registerHooks({resolve:(name, from, next) => next(name.replace(/^\.\.\/\.\.\/design\//, '../../../app/design/'), from)});

const github = '7f3a1b2c-3d4e-4f50-8a6b-7c8d9e0f1a2b';
const notion = '11111111-2222-4333-8444-555555555555';
const missing = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const G = entityRef(github), N = entityRef(notion);
const names = id => ({[github]: 'GitHub', [notion]: 'Notion'}[id] ?? '');

test('참조한 엔티티 번호를 나온 차례대로, 코드 안의 것은 빼고 읽는다', () => {
  assert.deepEqual(entityIdsIn(`${G} 그리고 \`${N}\` 그리고 ${G}`), [github]);
  assert.deepEqual(entityIdsIn(`\`${N}\`\n\n\`\`\`\n${N}\n\`\`\`\n    ${N}\n\\(${N.slice(1)}`), []);
  assert.deepEqual(entityIdsIn(`${G} ${N}`), [github, notion]);
  // 대문자·잘못된 번호 형태는 엔티티 참조가 아니다
  assert.deepEqual(entityIdsIn(`((ref:${github.toUpperCase()})) ((ref:그냥이름)) ((ref:${github.slice(0, -1)}))`), []);
  // 링크 주소 안의 글자는 세지 않는다
  assert.deepEqual(entityIdsIn(`[링크](https://a.b/${G})`), []);
});

test('한국어 문장 경계에서 문장을 자른다', () => {
  const content = `GitHub에서 배포했다. 다음은 ${G}이다! ${G}를 다시 썼어요? 그리고 끝.`;
  assert.deepEqual(entitySentences(content, github, {nameOf:names}).map(s => s.text), [
    '다음은 GitHub이다!',
    'GitHub를 다시 썼어요?',
  ]);
  const quoted = `그는 "${G}에서 봤다." 다음 문장은 ${N}이다.`;
  assert.deepEqual(entitySentences(quoted, github, {nameOf:names}).map(s => s.text), ['그는 "GitHub에서 봤다."']);
  const ellipsis = `${G}를 썼어요… 다음도 ${G}예요.`;
  assert.deepEqual(entitySentences(ellipsis, github, {nameOf:names}).map(s => s.text), ['GitHub를 썼어요…', '다음도 GitHub예요.']);
});

test('영어 문장 경계: 약어·소수·주소의 마침표는 자르지 않는다', () => {
  const content = `I used ${G} e.g. for CI. Version 3.14 is old! See https://a.b/x.y now? Yes ${G}.`;
  assert.deepEqual(entitySentences(content, github, {nameOf:names}).map(s => s.text), [
    'I used GitHub e.g. for CI.',
    'Yes GitHub.',
  ]);
  const initials = `Mr. Kim wrote ${G}. J. K. Rowling didn't.`;
  assert.deepEqual(entitySentences(initials, github, {nameOf:names}).map(s => s.text), ['Mr. Kim wrote GitHub.']);
  const noSpace = `${G} 3.14kg ${G}.14 ${G}.`;
  assert.deepEqual(entitySentences(noSpace, github, {nameOf:names}).map(s => s.text), ['GitHub 3.14kg GitHub.14 GitHub.']);
});

test('한 문장에 엔티티가 두 번 나오면 한 번만, 다른 자리의 두 문장은 글자가 같아도 각각 남긴다', () => {
  const twice = `${G}와 ${G}를 한 문장에서 썼다.`;
  const one = entitySentences(twice, github, {nameOf:names});
  assert.equal(one.length, 1);
  assert.equal(one[0].text, 'GitHub와 GitHub를 한 문장에서 썼다.');
  const repeated = `${G}를 썼다.\n\n새 문단\n\n${G}를 썼다.`;
  const both = entitySentences(repeated, github, {nameOf:names});
  assert.equal(both.length, 2);
  assert.notEqual(both[0].start, both[1].start);
  assert.deepEqual(both.map(s => s.text), ['GitHub를 썼다.', 'GitHub를 썼다.']);
});

test('코드 상자·인라인 코드·이스케이프 안의 참조는 문장으로 세지 않는다', () => {
  assert.deepEqual(entitySentences(`\`${G}\`를 코드로 썼다.`, github, {nameOf:names}), []);
  assert.deepEqual(entitySentences(`\`\`\`\n${G}\n\`\`\`\n${G}는 밖이다.`, github, {nameOf:names}).map(s => s.text), ['GitHub는 밖이다.']);
  assert.deepEqual(entitySentences(`    ${G} 들여쓴 코드`, github, {nameOf:names}), []);
  assert.deepEqual(entitySentences(`\\${G} 이스케이프`, github, {nameOf:names}), []);
  // 인라인 코드 안의 마침표로 문장을 자르지 않는다
  const code = `\`a.b.c\` ${G}를 썼다. 다음 문장.`;
  assert.deepEqual(entitySentences(code, github, {nameOf:names}).map(s => s.text), ['a.b.c GitHub를 썼다.']);
});

test('마크다운 기호와 공백을 걷어 내고 엔티티를 대표 이름으로 보여 준다', () => {
  const content = `- **${G}**와 [링크](https://a.b/c.d)를 \`코드\`로 *기울임* ==형광== ~~취소~~ [[${notion} 문서 제목]]에 썼다.  `;
  const [sentence] = entitySentences(content, github, {nameOf:names});
  assert.equal(sentence.text, 'GitHub와 링크를 코드로 기울임 형광 취소 문서 제목에 썼다.');
  assert.equal(cleanEntitySentence(`> ## 제목 ${G}`, {nameOf:names}), '제목 GitHub');
  assert.equal(cleanEntitySentence(`| ${G} | 칸 |`, {nameOf:names}), 'GitHub 칸');
  assert.equal(cleanEntitySentence(`${N}은 다른 이름으로도 보인다`, {nameOf:names}), 'Notion은 다른 이름으로도 보인다');
  // 문단 안의 줄바꿈은 줄마다 문장으로 본다
  const lines = `첫 줄 ${G} 언급\n둘째 줄 ${G} 언급`;
  assert.deepEqual(entitySentences(lines, github, {nameOf:names}).map(s => s.text), ['첫 줄 GitHub 언급', '둘째 줄 GitHub 언급']);
  // 원문 위치
  const source = `앞 문장. ${G}가 있는 문장. 뒤 문장.`;
  const hits = entitySentences(source, github, {nameOf:names});
  assert.equal(hits.length, 1);
  assert.equal(source.slice(hits[0].start, hits[0].end), `${G}가 있는 문장.`);
  // 유형 이름
  assert.equal(entityKindName('service'), '서비스');
  assert.equal(entityKindName('unknown'), 'unknown');
});

test('엔티티 참조가 나온 자리(문장 앞의 참조 수)를 셀 수 있다', () => {
  const source = `${G} ${N} ${G}`;
  assert.deepEqual(entityTokenPositions(source, github), [0, source.lastIndexOf(G)]);
  assert.equal(entityTokenPositions(`${G} 그리고 ${G}`, github).length, 2);
});

test('글 읽기 마크다운은 엔티티 참조를 은은한 밑줄 버튼으로, 이름 없이는 열 수 없는 참조로 그린다', () => {
  const draw = (text, env, edit = true) => applyRules(new MarkdownIt({html:false}), 'https://hojinlee.com/', {edit}).render(text, env);
  const entities = new Map([[github, {id:github, name:'GitHub'}]]);
  assert.equal(draw(`배포 실패 원인을 ${G}에서 찾았다.`, {entities}),
    '<p>배포 실패 원인을 <button type="button" class="entity-ref" data-entity="' + github + '">GitHub</button>에서 찾았다.</p>\n');
  assert.equal(draw(`앞 ${N} 뒤`, {entities}), '<p>앞 <span class="entity-ref" data-entity-missing>볼 수 없는 참조</span> 뒤</p>\n');
  // 코드 안은 그대로 글자다
  assert.match(draw(`\`${G}\``, {entities}), /<code>\(\(ref:/);
  assert.equal(draw(`**${G}**`, {entities}).includes('<strong><button'), true);
  // 링크 안쪽은 버튼 대신 글자만
  assert.equal(draw(`[${G}](https://a.b)`, {entities}), '<p><a href="https://a.b"><span class="entity-ref">GitHub</span></a></p>\n');
  // 공개 글에는 엔티티 참조를 그리지 않는다
  assert.equal(draw(`${G}`, {entities}, false), `<p>${G}</p>\n`);
  // 엔티티 표 없이 그리는 글(코드 상자 속 글이나 표가 아닌 곳)은 문서를 글자 그대로 둔다
  assert.equal(draw(`${G}`, {}), `<p>${G}</p>\n`);
  // 코드 상자 속 글은 그대로, 표 칸의 참조는 버튼으로
  assert.match(draw('```note\n' + G + '\n```', {entities}), /\(ref:/);
  assert.match(draw(`| 칸 |\n| --- |\n| ${G} |`, {entities}), new RegExp('<button type="button" class="entity-ref" data-entity="' + github + '">GitHub</button>'));
  assert.match(draw(`| 칸 |\n| --- |\n| \`${G}\` |`, {entities}), /<code>\(\(ref:/);
  // 기존 글 링크는 그대로
  assert.match(draw('[[697d228e-4cb1-543e-8a83-e25e870adc76 제목]]', {entities}), /<a data-post="697d228e-4cb1-543e-8a83-e25e870adc76">제목<\/a>/);
});

test('읽을 수 있는 엔티티 정보에서 보관한 것은 뺀다', async () => {
  const client = fakeClient({
    entities: [
      {id:github, name:'GitHub', kind:'service', description:'코드 저장소', aliases:['깃허브'], archived_at:null},
      {id:notion, name:'Notion', kind:'service', description:'문서', aliases:[], archived_at:'2026-12-30T00:00:00Z'},
    ],
  });
  const map = await readEntities(client, [github, notion, missing]);
  assert.deepEqual([...map.keys()], [github]);
  assert.equal(map.get(github).description, '코드 저장소');
  assert.equal(await readEntities(fakeClient({entities:null, fail:true}), [github]), null);
});

test('출처별 문장: 휴지통 글은 빠지고, 다른 글의 문장은 각각 세며, 건수는 남은 것만 센다', () => {
  const drafts = [
    {id:'d1', title:'배포 이야기', updated_at:'2026-12-30T02:00:00Z', trashed_at:null, draft_paragraphs:[
      {id:'p2', position:2, content:`다음 문장은 ${G} 얘기다.`},
      {id:'p1', position:1, content:`${G}에서 배포했다. ${G}를 다시 썼다.`},
      {id:'p0', position:0, content:`지워진 문단 ${G}`},
    ]},
    {id:'d2', title:'버린 글', updated_at:'2026-12-31T02:00:00Z', trashed_at:'2026-12-31T03:00:00Z', draft_paragraphs:[
      {id:'p3', position:1, content:`${G}를 버렸다.`},
    ]},
    {id:'d3', title:'Notion 글', updated_at:'2026-12-29T02:00:00Z', trashed_at:null, draft_paragraphs:[
      {id:'p4', position:1, content:`${N}만 썼다.`},
    ]},
  ];
  drafts[0].draft_paragraphs[2].position = null;
  const context = buildEntityContext(drafts, github, {nameOf:names});
  assert.equal(context.postCount, 1);
  assert.equal(context.total, 3);
  assert.equal(context.sources[0].title, '배포 이야기');
  assert.deepEqual(context.sources[0].sentences.map(s => [s.position, s.text, s.tokenIndex]), [
    [1, 'GitHub에서 배포했다.', 0],
    [1, 'GitHub를 다시 썼다.', 1],
    [2, '다음 문장은 GitHub 얘기다.', 2],
  ]);
  assert.equal(context.sources[0].sentences[0].paragraphId, 'p1');
});

test('엔티티 문맥 조회: 참조한 글만 읽고, 권한 밖·휴지통 글은 세지 않는다', async () => {
  const visible = {
    id:'d1', title:'배포 이야기', updated_at:'2026-12-30T02:00:00Z', created_at:'2026-12-29T00:00:00Z', trashed_at:null,
    draft_paragraphs:[{id:'p1', position:1, content:`${G}에서 배포했다. ${N}도 있다.`}],
  };
  const trashed = {id:'d2', title:'버린 글', updated_at:'2026-12-31T02:00:00Z', created_at:'2026-12-31T00:00:00Z', trashed_at:'2026-12-31T03:00:00Z',
    draft_paragraphs:[{id:'p2', position:1, content:`${G}를 버렸다.`}]};
  const secret = {id:'d3', title:'권한 밖 글', updated_at:'2026-12-31T04:00:00Z', created_at:'2026-12-31T00:00:00Z', trashed_at:null,
    draft_paragraphs:[{id:'p3', position:1, content:`${G} 비밀 문장.`}]};
  const client = fakeClient({
    refs:[{draft_id:'d1'}, {draft_id:'d2'}], // 권한 밖 글(d3)은 RLS가 view에서 이미 뺀다
    drafts:[visible, trashed, secret], // drafts 조회에서 d3는 RLS로 안 돌아온다고 본다(아래에서 별도 확인)
    entities:[{id:github, name:'GitHub', kind:'service', archived_at:null}, {id:notion, name:'Notion', kind:'service', archived_at:null}],
  });
  // d3는 in 목록에 없으므로 응답에서도 빠진다
  const context = await loadEntityContext(client, github, {name:'GitHub'});
  assert.equal(context.postCount, 1);
  assert.equal(context.total, 1);
  assert.deepEqual(context.sources[0].sentences.map(s => s.text), ['GitHub에서 배포했다.']);
  assert.equal(context.sources[0].title, '배포 이야기');
  // 참조가 없는 엔티티는 빈 결과
  const none = await loadEntityContext(fakeClient({refs:[], drafts:[], entities:[]}), notion, {name:'Notion'});
  assert.deepEqual(none, {sources:[], total:0, postCount:0, tag:null, topics:[], worklog:[]});
  // 못 읽으면 null
  assert.equal(await loadEntityContext(fakeClient({fail:true}), github), null);
});

// Supabase 질의 흉내: select().eq()/in()/is()/order() 체인을 await 할 수 있게 한다.
function fakeClient({refs = [], drafts = [], entities = [], fail = false} = {}) {
  return {schema: () => ({from(table) {
    const state = {ids:null};
    const result = () => {
      if (fail) return {data:null, error:{message:'fail'}};
      if (table === 'draft_entity_refs') return {data:refs, error:null};
      if (table === 'drafts') return {data:drafts.filter(row => !state.ids || state.ids.includes(row.id)), error:null};
      if (table === 'entities') return {data:(entities ?? []).filter(row => !state.ids || state.ids.includes(row.id)), error:null};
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
