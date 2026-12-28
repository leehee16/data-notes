import test from 'node:test';
import assert from 'node:assert/strict';
import {postTags, replaceTag, sameTag} from '../admin/features/editor/tags.js';

test('대소문자와 전각만 다르면 같은 태그다', () => {
  assert.ok(sameTag('PostgreSQL', ' postgresql'));
  assert.ok(sameTag('ＳＱＬ', 'sql'));
  assert.ok(!sameTag('평가', 'AI 평가'));
});

test('글에 적힌 태그 바꾸기: 자리는 그대로, 이미 있으면 한 번만, 비면 뺀다', () => {
  assert.deepEqual(replaceTag(['a', 'SQL', 'b'], 'sql', '디비'), ['a', '디비', 'b']);
  assert.deepEqual(replaceTag(['평가', 'p값', 'AI 평가'], '평가', 'AI 평가'), ['AI 평가', 'p값']);
  assert.deepEqual(replaceTag(['a', 'b'], 'a', null), ['b']);
});

test('태그는 글이 많은 순서이고 휴지통의 글은 세지 않으며, 적은 이름은 있는 표기로 맞춘다', async () => {
  const on = {drafts:{trashed_at:null}}, off = {drafts:{trashed_at:'2026-12-28'}};
  const data = [{id:'1', name:'나', draft_tags:[on]}, {id:'2', name:'SQL', draft_tags:[on, on, off]}, {id:'3', name:'가', draft_tags:[on, off]}];
  const tags = postTags({schema:() => ({from:() => ({select:async () => ({data, error:null})})})});
  await tags.read();
  assert.deepEqual(tags.names.items().map(({name, count}) => name + count), ['SQL2', '가1', '나1']);
  assert.deepEqual(tags.known(['sql', '새것']), ['SQL', '새것']);
});
