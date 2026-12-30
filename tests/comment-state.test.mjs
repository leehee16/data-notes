import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { canChangeThread, isResolved, oldVersionId, resolvedCount, threadStateText, visibleComments } from '../admin/features/editor/comment-state.js';

const comments = [
  {id:'open', writer:'pickle', resolved_at:null},
  {id:'done', writer:'pickle', resolved_at:'2026-12-30T01:00:00Z', resolved_by:'hojin'},
  {id:'reply-open', reply_to:'open', writer:'hojin'},
  {id:'reply-done', reply_to:'done', writer:'hojin'},
];

test('해결된 루트와 그 답글은 기본으로 접는다', () => {
  assert.deepEqual(visibleComments(comments, false).map(comment => comment.id), ['open', 'reply-open']);
  assert.deepEqual(visibleComments(comments, true), comments);
  assert.equal(isResolved(comments[1]), true);
  assert.equal(isResolved(comments[3]), false);
  assert.equal(resolvedCount([{ask:null, comments}, {ask:{}, comments}]), 1);
});

test('상태는 미해결과 해결됨으로만 적고 처리한 사람을 보인다', () => {
  const names = new Map([['hojin', '호진'], ['pickle', '피클']]);
  assert.equal(threadStateText(comments[0], names), '미해결');
  assert.match(threadStateText(comments[1], names), /^해결됨 · 호진 · /);
  assert.match(threadStateText({id:'again', reopened_at:'2026-12-30T02:00:00Z', reopened_by:'pickle'}, names), /^미해결 · 다시 열림 · 피클 · /);
});

test('글쓴이와 요청자만 정해진 방향으로 상태를 바꿀 수 있다', () => {
  assert.equal(canChangeThread({comment:comments[0], me:'hojin', writer:'hojin'}), true);
  assert.equal(canChangeThread({comment:comments[1], me:'hojin', writer:'hojin'}), true);
  assert.equal(canChangeThread({comment:comments[0], me:'pickle', writer:'hojin'}), false);
  assert.equal(canChangeThread({comment:comments[1], me:'pickle', writer:'hojin'}), true);
  assert.equal(canChangeThread({comment:comments[1], me:'dot', writer:'hojin'}), false);
  assert.equal(canChangeThread({comment:{id:'mine', writer:'hojin'}, me:'hojin', writer:'hojin'}), false);
  assert.equal(canChangeThread({comment:comments[3], me:'hojin', writer:'hojin'}), false);
  assert.equal(canChangeThread({comment:comments[1], me:null, writer:'hojin'}), false);
});

test('그때 글 보기는 지금 버전보다 앞선 코멘트에만 붙는다', () => {
  const versions = ['v1', 'v2', 'v3'];
  assert.equal(oldVersionId(versions, {draft_version_id:'v1'}), 'v1');
  assert.equal(oldVersionId(versions, {draft_version_id:'v3'}), null);
  assert.equal(oldVersionId(versions, {draft_version_id:null}), null);
  assert.equal(oldVersionId(versions, {draft_version_id:'unknown'}), null);
});

test('글 읽기 화면은 판 UI 없이 해결 상태 칼럼을 읽는다', async () => {
  const reader = await readFile(new URL('../admin/features/editor/reader.js', import.meta.url), 'utf8');
  for (const field of ['resolved_at', 'resolved_by', 'reopened_at', 'reopened_by']) assert.match(reader, new RegExp(field));
  assert.doesNotMatch(reader, /새 판|코멘트 판|from\('comment_sets'\)/);
  assert.match(reader, /해결됨 \$\{count\}개/);
  assert.match(reader, /그때 글 보기/);
});
