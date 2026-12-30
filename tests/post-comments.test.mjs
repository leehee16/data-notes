import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { anchorAt, askBlock, askName, brief, findQuote, newAskName, oldVersionId, plain, stackCards, stamp, threads } from '../admin/shared/post/comment-logic.js';

test('질문 칸은 이름이 있는 ask 상자만', () => {
  assert.deepEqual(askBlock('```ask 표본\n어떻게\n생각하세요?\n```'), {name:'표본', question:'어떻게\n생각하세요?'});
  assert.deepEqual(askBlock('```ask 표본\n닫지 않은 상자'), {name:'표본', question:'닫지 않은 상자'});
  assert.equal(askBlock('```ask\n이름 없음\n```'), null);
  assert.equal(askBlock('```sql\nselect 1\n```'), null);
  assert.equal(askBlock('ask 표본'), null);
  assert.equal(askName('asking 표본'), null);
  assert.match(newAskName(), /^질문-[0-9a-z]{5}$/);
  assert.equal(newAskName(() => 0), '질문-00000');
});

test('고른 자리는 양 끝 빈칸을 빼고 앞뒤 32자까지 담는다', () => {
  const text = '하나 둘 셋 넷 다섯\n';
  assert.deepEqual(anchorAt(text, 2, 6), {quote:'둘 셋', before_text:'하나 ', after_text:' 넷 다섯'});
  assert.equal(anchorAt(text, 2, 3), null);
  const long = '가'.repeat(50) + '나' + '다'.repeat(50);
  const {before_text, after_text} = anchorAt(long, 50, 51);
  assert.deepEqual([before_text.length, after_text.length], [32, 32]);
  // 이모지를 반으로 자르지 않는다
  const face = anchorAt('😀'.repeat(40) + '나', 80, 81);
  assert.equal(face.before_text, '😀'.repeat(32));
});

test('같은 문구가 여럿이면 앞뒤 글자가 맞는 곳을 찾는다', () => {
  const text = '같은 말 하나. 같은 말 둘. 같은 말 셋.';
  for (const at of [0, 9, 17]) assert.equal(findQuote(text, anchorAt(text, at, at + 4)), at);
  assert.equal(findQuote(text, {quote:'없는 말'}), -1);
  assert.equal(findQuote(text, {quote:null}), -1);
  assert.equal(findQuote('앞에 더한 글. ' + text, anchorAt(text, 9, 13)), 18);
});

test('코멘트 카드는 제 높이에 두고 겹치면 아래로 민다', () => {
  assert.deepEqual(stackCards([{top:0, height:50}, {top:20, height:50}, {top:300, height:50}], 10), [0, 60, 300]);
  assert.deepEqual(stackCards([]), []);
});

test('남긴 때는 한국 시각으로, 올해가 아니면 해를 붙인다', () => {
  const now = new Date('2026-12-24T00:00:00Z');
  assert.equal(stamp('2026-12-24T00:12:00Z', now), '12월 24일 09:12');
  assert.equal(stamp('2026-12-23T15:05:00Z', now), '12월 24일 00:05');
  assert.equal(stamp('2025-01-02T03:04:00Z', now), '2025년 1월 2일 12:04');
});

test('목록에는 마크다운 기호를 빼고 보인다', () => {
  assert.equal(plain('앞의 **[[962c3005-b5c4-5b0c-b5d9-b810a6abd607 물 가설과 검증]]**과 [[없는 글]]'), '앞의 물 가설과 검증과 [[없는 글]]');
  assert.equal(plain('## **굵은** [링크](https://a.b) *기운* `코드`'), '굵은 링크 기운 코드');
  assert.equal(brief('| 표본 | 오차 |\n| --- | :-: |\n| 100 | **5%** |'), '표본 오차 100 5%');
  assert.equal(brief('```sql\nselect 1\n```'), 'select 1');
});

test('답글은 그 위 코멘트 아래에 받은 순서대로 모인다', () => {
  const list = [{id:'a'}, {id:'b', reply_to:null}, {id:'c', reply_to:'a'}, {id:'d', reply_to:'b'}, {id:'e', reply_to:'a'}];
  assert.deepEqual(threads(list).map(root => [root.id, root.replies.map(reply => reply.id)]), [['a', ['c', 'e']], ['b', ['d']]]);
});

test('그때 글 보기는 지금 버전보다 앞선 코멘트에만 붙는다', () => {
  const versions = ['v1', 'v2', 'v3'];
  assert.equal(oldVersionId(versions, {draft_version_id:'v1'}), 'v1');
  assert.equal(oldVersionId(versions, {draft_version_id:'v3'}), null);
  assert.equal(oldVersionId(versions, {draft_version_id:null}), null);
  assert.equal(oldVersionId(versions, {draft_version_id:'unknown'}), null);
});

test('글 읽기 화면은 판과 해결 상태 없이 코멘트를 보인다', async () => {
  const reader = await readFile(new URL('../admin/features/editor/reader.js', import.meta.url), 'utf8');
  assert.doesNotMatch(reader, /새 판|코멘트 판|from\('comment_sets'\)/);
  assert.doesNotMatch(reader, /resolved|reopened|해결|note-state/);
  assert.match(reader, /그때 글 보기/);
});
