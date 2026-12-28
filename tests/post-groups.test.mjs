import test from 'node:test';
import assert from 'node:assert/strict';
import { groupPosts } from '../admin/features/editor/group-logic.js';

test('묶음에 든 글: 먼저 쓴 글부터 놓이고, 휴지통의 글은 빠지고, 한 글이 여러 묶음에 든다', () => {
  const drafts = [['c', 3], ['a', 1], ['b', 2], ['지운 글', 4], ['밖', 5]].map(([id, day]) => ({id, created_at:`2026-12-0${day}T00:00:00Z`, trashed_at:id === '지운 글' ? '2026-12-09T00:00:00Z' : null}));
  const links = [...['a', 'b', 'c', '지운 글', '모르는 글'].map(draft_id => ({group_id:'g', draft_id})), {group_id:'다른 묶음', draft_id:'밖'}, {group_id:'다른 묶음', draft_id:'a'}];
  assert.deepEqual(groupPosts({id:'g'}, links, drafts).map(post => post.id), ['a', 'b', 'c']);
  assert.deepEqual(groupPosts({id:'다른 묶음'}, links, drafts).map(post => post.id), ['a', '밖']);
});

