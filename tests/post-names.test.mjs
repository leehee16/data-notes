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
