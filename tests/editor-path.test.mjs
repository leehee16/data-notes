import test from 'node:test';
import assert from 'node:assert/strict';
import { legacyEditorPath } from '../lib/editor-path.js';

test('이전 글 주소의 목록·읽기·편집·새 글과 로그인 경로를 구분한다', () => {
  const path = query => legacyEditorPath(new URLSearchParams(query));
  assert.equal(path('view=editor'), '/editor/');
  assert.equal(path('view=new'), '/editor/new/');
  assert.equal(path('view=editor&read=7&session=once'), '/editor/?read=7');
  assert.equal(path('edit=8&view=editor'), '/editor/?edit=8');
  assert.equal(path('method=google'), null);
  assert.equal(path(''), null);
});
