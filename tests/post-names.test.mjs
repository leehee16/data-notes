import test from 'node:test';
import assert from 'node:assert/strict';
import { mergePostNames } from '../lib/post-names.js';

test('글 이름 목록: 저장소 글과 공개한 글을 최신순으로 합치고 slug·title만 남긴다', () => {
  const local = [{slug:'old', title:'옛 글', at:1000}];
  const published = [{slug:'published-1', title:'새 글', at:3000}, {slug:'published-2', title:'같은 날 글', at:1000}];
  assert.deepEqual(mergePostNames(local, published), [
    {slug:'published-1', title:'새 글'},
    {slug:'old', title:'옛 글'},
    {slug:'published-2', title:'같은 날 글'},
  ]);
  assert.deepEqual(mergePostNames([], []), []);
});

import { collectPublishedNames } from '../lib/post-names.js';

test('공개 글 이름 조회: 페이지를 이어 읽고 다 읽으면 complete', async () => {
  const page = offset => Promise.resolve(Array.from({length: offset < 200 ? 100 : 3}, (_, i) => ({slug:'p' + (offset + i), title:'글', at:offset + i})));
  const {published, complete} = await collectPublishedNames(page);
  assert.equal(published.length, 203);
  assert.equal(complete, true);
});

test('공개 글 이름 조회: 중간 페이지에서 실패하면 읽은 만큼만, complete는 false', async () => {
  let calls = 0;
  const page = () => ++calls === 1
    ? Promise.resolve(Array.from({length:100}, (_, i) => ({slug:'p' + i, title:'글', at:i})))
    : Promise.reject(new Error('timeout'));
  const {published, complete} = await collectPublishedNames(page);
  assert.equal(published.length, 100);
  assert.equal(complete, false);
});

test('공개 글 이름 조회: 첫 페이지부터 실패하면 빈 목록, complete는 false', async () => {
  const {published, complete} = await collectPublishedNames(() => Promise.reject(new Error('timeout')));
  assert.deepEqual(published, []);
  assert.equal(complete, false);
});
