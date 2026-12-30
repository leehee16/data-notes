import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isResolved, oldVersionId, resolvedCount, visibleComments } from '../admin/features/editor/comment-state.js';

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
  assert.doesNotMatch(reader, /note-state|set_comment_resolved|threadAction/);
  assert.match(reader, /그때 글 보기/);
});
