import test from 'node:test';
import assert from 'node:assert/strict';
import { siteHeader } from '../lib/site-header.js';

test('로고는 현재 영역의 첫 화면으로 이동한다', () => {
  for (const active of ['홈', '전체 글', '로그인', undefined])
    assert.ok(siteHeader(active).includes('class="brand" aria-label="홈" href="/"'));
  for (const active of ['작업공간', '글', '작업일지'])
    assert.ok(siteHeader(active).includes('class="brand" aria-label="작업공간" href="/workspace/"'));
});
