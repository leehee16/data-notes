import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('Next 화면의 Pretendard 주소 버전은 package.json과 같다', async () => {
  const version = JSON.parse(await read('package.json')).dependencies.pretendard;
  assert.ok((await read('app/layout.jsx')).includes(`/admin-assets/vendor/pretendard-${version}/pretendard.css`));
});

test('CSP가 있는 화면은 글꼴을 허용한다', async () => {
  for (const path of ['lib/face-login.js', 'lib/oauth-consent.js']) assert.ok((await read(path)).includes("font-src 'self'"), path);
});
