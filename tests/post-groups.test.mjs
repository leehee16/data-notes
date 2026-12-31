import test from 'node:test';
import assert from 'node:assert/strict';
import { groupPosts, moved, positionRows } from '../admin/features/editor/group-logic.js';

test('묶음에 든 글: 먼저 쓴 글부터 놓이고, 휴지통의 글은 빠지고, 한 글이 여러 묶음에 든다', () => {
  const drafts = [['c', 3], ['a', 1], ['b', 2], ['지운 글', 4], ['밖', 5]].map(([id, day]) => ({id, created_at:`2026-12-0${day}T00:00:00Z`, trashed_at:id === '지운 글' ? '2026-12-09T00:00:00Z' : null}));
  const links = [...['a', 'b', 'c', '지운 글', '모르는 글'].map(draft_id => ({group_id:'g', draft_id})), {group_id:'다른 묶음', draft_id:'밖'}, {group_id:'다른 묶음', draft_id:'a'}];
  assert.deepEqual(groupPosts({id:'g'}, links, drafts).map(post => post.id), ['a', 'b', 'c']);
  assert.deepEqual(groupPosts({id:'다른 묶음'}, links, drafts).map(post => post.id), ['a', '밖']);
});


test('묶음의 차례: 정한 자리부터 놓고, 자리가 없는 새 글은 맨 뒤에 먼저 쓴 글부터', () => {
  const drafts = [['a', 1], ['b', 2], ['새 글 뒤', 4], ['새 글 앞', 3]].map(([id, day]) => ({id, created_at:`2026-12-0${day}T00:00:00Z`, trashed_at:null}));
  const links = drafts.map(draft => ({group_id:'g', draft_id:draft.id}));
  const positions = [{group_id:'g', draft_id:'b', position:1}, {group_id:'g', draft_id:'a', position:2}, {group_id:'다른 묶음', draft_id:'새 글 뒤', position:1}];
  assert.deepEqual(groupPosts({id:'g'}, links, drafts, positions).map(post => post.id), ['b', 'a', '새 글 앞', '새 글 뒤']);
});

test('순서 바꾸기: 한 칸씩 옮기고, 1부터 번호를 매겨 저장한다', () => {
  assert.deepEqual(moved(['a', 'b', 'c'], 'c', -1), ['a', 'c', 'b']);
  assert.deepEqual(moved(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
  assert.deepEqual(positionRows('g', ['b', 'a']), [{group_id:'g', draft_id:'b', position:1}, {group_id:'g', draft_id:'a', position:2}]);
});
