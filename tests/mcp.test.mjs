import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { askBlock } from '../admin/shared/post/comment-logic.js';
import { guideFile } from '../scripts/mcp-guide.mjs';
import { addComment, allowed, createPost, groupPost, plain, planPost, korean, like, listComments, listPosts, moment, postId, question, Refusal, updatePost } from '../supabase/functions/mcp/posts.ts';
import { listTasks, logTask } from '../supabase/functions/mcp/worklog.ts';

// 부른 순서를 적고, 준비한 답을 차례로 돌려주는 DB
function fakeDb(...answers) {
  const calls = [];
  const chain = () => new Proxy({}, {get:(_, name) => name === 'then'
    ? (done, fail) => Promise.resolve(answers.shift()).then(done, fail)
    : (...args) => { calls.push([name, ...args]); return chain(); }});
  return {db:chain(), calls, has:(...call) => calls.some(made => JSON.stringify(made) === JSON.stringify(call))};
}
const row = {id:'p1', title:'제목', category:'통계', topics:['표본'], writer:'claude', revision:2, created_at:'2026-12-28T15:30:00Z', updated_at:'2026-12-28T15:30:00Z', publications:null};

test('같은 key는 SQL로 쓴 글과 같은 번호다', async () => {
  assert.equal(await postId('claude', 'post-2026-12-28-apps-input'), '1130ab3c-b71c-5a9b-9942-9f5d1eb6588f');
});
test('때는 한국 시간으로 주고받는다', () => {
  assert.equal(korean('2026-12-28T15:30:00.123+00:00'), '2026-12-29T00:30:00+09:00');
  assert.equal(moment('2026-12-28'), '2026-12-27T15:00:00.000Z');
  assert.equal(moment('2026-12-28T09:00:00'), '2026-12-28T00:00:00.000Z');
  assert.equal(moment('2026-12-28T09:00:00Z'), '2026-12-28T09:00:00.000Z');
  assert.throws(() => moment('어제'), Refusal);
});
test('찾는 낱말의 특별한 글자는 글자 그대로 찾는다', () => {
  assert.equal(like('100%'), '"%100\\\\%%"');
  assert.equal(like('a"b,c)'), '"%a\\"b,c)%"');
});
test('질문 칸은 화면과 같은 규칙으로 읽는다', () => {
  for (const text of ['```ask 표본\n어느 쪽을 믿으시겠어요?\n```', '```ask 표본\n첫 줄\n둘째 줄', '```sql\nselect 1\n```', '```ask\n이름 없음\n```', '보통 문단']) {
    assert.equal(question(text), askBlock(text)?.question ?? null);
  }
});
test('글 쓰는 법은 문서와 같다', async () => {
  assert.equal(await readFile(new URL('../supabase/functions/mcp/guide.ts', import.meta.url), 'utf8'), await guideFile(), 'node scripts/mcp-guide.mjs를 돌리고 함수 mcp를 다시 올린다');
});
test('목록은 휴지통을 빼고, 낱말이 모두 든 글만 찾는다', async () => {
  const {db, calls, has} = fakeDb({data:'claude'}, {data:[row, {...row, publications:{comments_public:true, revision:1, published_at:'2026-12-28T16:00:00Z'}}], count:2});
  const {total, posts} = await listPosts(db, {query:'표본 크기', limit:20});
  assert.equal(total, 2);
  assert.deepEqual(posts.map(post => [post.state, post.published_revision]), [['private', undefined], ['post_and_comments', 1]]);
  assert.ok(has('is', 'trashed_at', null));
  assert.equal(calls.filter(([name]) => name === 'or').length, 2);
});
test('코멘트와 답을 가른다', async () => {
  const place = {position:3, draft_id:'p1', drafts:{title:'제목'}}, at = {id:'c1', created_at:'2026-12-28T08:30:00Z', writer:'hojin', content:'이거는 다른게 좋을듯'};
  const on = {...at, draft_id:place.draft_id, drafts:place.drafts};
  const {db} = fakeDb({data:'claude'}, {count:3, data:[{...on, quote:'문구', draft_paragraphs:{position:3, content:'문단'}}, {...on, quote:null, draft_paragraphs:{position:null, content:'```ask 표본\n어느 쪽?\n```'}}, {...on, quote:null, draft_paragraphs:null}]});
  const {comments} = await listComments(db, {limit:50});
  assert.deepEqual(comments[0], {id:'c1', post_id:'p1', post_title:'제목', writer:'hojin', created_at:'2026-12-28T17:30:00+09:00', in_post:true, kind:'comment', paragraph:'문단', quote:'문구', content:at.content});
  assert.deepEqual([comments[1].kind, comments[1].question, comments[1].in_post], ['answer', '어느 쪽?', false]);
  assert.deepEqual([comments[2].kind, comments[2].whole_post, comments[2].in_post, comments[2].paragraph], ['comment', true, true, undefined]);
});
test('같은 key로 다시 부르면 이미 있는 글을 알려 준다', async () => {
  const again = fakeDb({data:'claude'}, {error:{code:'23505'}}, {data:{...row, trashed_at:null}});
  assert.equal((await createPost(again.db, {key:'sample-size', title:'제목', body:'본문', category:'통계', tags:[]})).created, false);
  const trashed = fakeDb({data:'claude'}, {error:{code:'23505'}}, {data:{...row, trashed_at:'2026-12-28T00:00:00Z'}});
  await assert.rejects(createPost(trashed.db, {key:'sample-size', title:'제목', body:'본문', category:'통계', tags:[]}), /휴지통/);
  const reader = fakeDb({data:'claude'}, {error:{code:'42501'}});
  await assert.rejects(createPost(reader.db, {key:'sample-size', title:'제목', body:'본문', category:'통계', tags:[]}), /권한/);
});
test('고칠 때는 적은 칸만 보내고, 읽은 뒤에 바뀐 글은 덮어쓰지 않는다', async () => {
  const {db, has} = fakeDb({data:'claude'}, {data:{...row, revision:3}});
  assert.equal((await updatePost(db, {id:'p1', revision:2, tags:['표본', '추정']})).revision, 3);
  assert.ok(has('update', {topics:['표본', '추정']}) && has('eq', 'revision', 2) && has('eq', 'writer', 'claude'));
  const refused = (now, why) => assert.rejects(updatePost(fakeDb({data:'claude'}, {data:null}, {data:now}).db, {id:'p1', revision:2, title:'새 제목'}), why);
  await refused({writer:'claude', revision:5, trashed_at:null}, /revision 5/);
  await refused({writer:'hojin', revision:2, trashed_at:null}, /쓴 계정\(hojin\)/);
  await refused(null, /없어요/);
  await assert.rejects(updatePost(fakeDb().db, {id:'p1', revision:2}), /하나는/);
});
test('본문의 [[제목]]은 저장하기 전에 글 링크로 바꾼다', async () => {
  const body = '앞 글 [[표본 크기]]', link = '앞 글 [[1130ab3c-b71c-5a9b-9942-9f5d1eb6588f 표본 크기]]';
  const made = fakeDb({data:'claude'}, {data:link}, {data:row});
  await createPost(made.db, {key:'next', title:'제목', body, category:'통계', tags:[]});
  assert.ok(made.has('rpc', 'link_titles', {p_body:body}) && made.calls.some(([name, sent]) => name === 'insert' && sent.body === link));
  const changed = fakeDb({data:'claude'}, {data:link}, {data:row});
  await updatePost(changed.db, {id:'p1', revision:2, body});
  assert.ok(changed.has('update', {body:link}));
});
test('작업공간에 없는 계정은 아무것도 읽지 못한다', async () => {
  await assert.rejects(listPosts(fakeDb({data:null}).db, {limit:20}), /쓸 수 없어요/);
});
test('도구는 DB가 써도 된다고 할 때만 돌고, 아니면 까닭을 알려 준다', async () => {
  const on = fakeDb({data:true});
  await allowed(on.db, 'create_post');
  assert.ok(on.has('rpc', 'tool_allowed', {p_tool:'create_post'}));
  await assert.rejects(allowed(fakeDb({data:false}).db, 'create_post'), Refusal);
  await assert.rejects(allowed(fakeDb({data:null, error:{code:'X', message:'down'}}).db, 'create_post'), /down/);
});
test('예약글 쓰기는 내 예약글만 보통 글로 바꾼다', async () => {
  const done = fakeDb({data:'claude'}, {data:{...row, is_planned:false}});
  assert.equal((await planPost(done.db, {id:'p1', revision:1, body:'본문'})).planned, undefined);
  assert.ok(done.has('update', {body:'본문', is_planned:false}) && done.has('eq', 'is_planned', true) && done.has('eq', 'writer', 'claude'));
  await assert.rejects(planPost(fakeDb({data:'claude'}, {data:null}, {data:{writer:'claude', revision:1, is_planned:false, trashed_at:null}}).db, {id:'p1', revision:1, body:'본문'}), /이미 쓴 글/);
});
test('DB가 한국어로 적은 까닭은 그대로 알려 준다', async () => {
  const no = fakeDb({error:{code:'22023', message:'그 이름의 묶음이 없어요. 있는 묶음: SQL 공부'}});
  await assert.rejects(groupPost(no.db, {post_id:'p1', group:'x'}), /SQL 공부/);
});
test('코멘트는 문구가 든 문단 하나에, 앞뒤 글자와 함께 남긴다', async () => {
  assert.equal(plain('## **표본**이 [크면](/a) ==믿어도 될까=='), '표본이 크면 믿어도 될까');
  const made = fakeDb({data:'claude'}, {data:[{id:'a', content:'**표본**이 크면 믿어도 될까'}, {id:'b', content:'다른 문단'}]}, {data:{id:'c1'}});
  assert.deepEqual(await addComment(made.db, {post_id:'p1', quote:'크면', content:'왜?'}), {id:'c1'});
  assert.ok(made.has('insert', {paragraph_id:'a', quote:'크면', before_text:'표본이 ', after_text:' 믿어도 될까', content:'왜?'}));
  await assert.rejects(addComment(fakeDb({data:'claude'}, {data:[{id:'a', content:'x x'}, {id:'b', content:'x'}]}).db, {post_id:'p1', quote:'x', content:'y'}), /2곳/);
  await assert.rejects(addComment(fakeDb({data:'claude'}).db, {content:'y'}), /reply_to/);
  // 문구를 비우면 글 전체에 남긴다
  const whole = fakeDb({data:'claude'}, {data:{id:'p1'}}, {data:{id:'c2'}});
  assert.deepEqual(await addComment(whole.db, {post_id:'p1', content:'전체'}), {id:'c2'});
  assert.ok(whole.has('insert', {draft_id:'p1', content:'전체'}));
  await assert.rejects(addComment(fakeDb({data:'claude'}, {data:null}).db, {post_id:'p9', content:'y'}), /없어요/);
});
test('작업일지는 DB 함수 하나로 적고, 권한이 없으면 까닭을 알려 준다', async () => {
  const task = {key:'deadline', title:'마감 확인', result:'3월 14일', log_date:'2026-12-29', requests:[], facts:[]};
  const done = fakeDb({data:{id:'t1', created:true}});
  assert.equal((await logTask(done.db, task)).created, true);
  assert.ok(done.has('schema', 'work') && done.has('rpc', 'log_task', {p_task:task}));
  // 옛 설정대로 epic 을 보내도 거절하지 않고 빼고 적는다
  const old = fakeDb({data:{id:'t1', created:false}});
  await logTask(old.db, {...task, epic:'build'});
  assert.ok(old.has('rpc', 'log_task', {p_task:task}));
  await assert.rejects(logTask(fakeDb({error:{code:'42501'}}).db, task), /작업일지 권한/);
  await assert.rejects(logTask(fakeDb({error:{code:'22023', message:'corrects 9: 같은 호출의 앞 줄에 그 ref가 없어요'}}).db, task), /corrects 9/);
});
test('작업일지 찾기는 낱말을 나눠 보내고 때는 한국 시간으로 알려 준다', async () => {
  const found = fakeDb({data:{total:1, last_recorded_at:'2026-12-28T15:30:00+00:00', tasks:[{title:'마감', epic:'build', recorded_at:'2026-12-28T15:30:00+00:00'}]}});
  const list = await listTasks(found.db, {query:' 마감  공지 ', writer:'claude', limit:20});
  assert.ok(found.has('rpc', 'list_tasks', {p_writer:'claude', p_from:null, p_to:null, p_words:['마감', '공지'], p_limit:20}));
  const narrowed = fakeDb({data:{last_recorded_at:null, total:0, tasks:[]}});
  await listTasks(narrowed.db, {tag:'택배', limit:5});
  assert.ok(narrowed.has('rpc', 'list_tasks', {p_writer:null, p_from:null, p_to:null, p_words:null, p_limit:5, p_tag:'택배'}));
  assert.equal('epic' in list.tasks[0], false);
  assert.deepEqual([list.last_recorded_at, list.tasks[0].recorded_at], ['2026-12-29T00:30:00+09:00', '2026-12-29T00:30:00+09:00']);
});
