import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { callbackForRequest, googleCallbackUrl } from '../lib/google-login.js';
import { articlePublicUrl } from '../lib/public-url.js';
import config from '../next.config.mjs';

test('Google callback is exact and restricted to the configured host', t => {
  const key = 'BLOG_GOOGLE_CALLBACK_URL';
  const before = process.env[key];
  t.after(() => { if (before === undefined) delete process.env[key]; else process.env[key] = before; });
  const expected = 'https://hojinlee.com/admin/google/callback/';
  process.env[key] = expected;
  assert.equal(googleCallbackUrl(), expected);
  assert.equal(callbackForRequest(new Request(expected, { headers: { host: 'hojinlee.com' } })), expected);
  for (const host of ['leehee16.github.io', 'www.hojinlee.com', 'hojinlee.com:8443']) {
    assert.equal(callbackForRequest(new Request(expected, { headers: { host, 'x-forwarded-host':'hojinlee.com' } })), '');
  }
  for (const candidate of [expected + '?from=1', expected.replace('https:', 'http:'), expected.replace('/admin/', '/data-notes/admin/'), 'https://user@hojinlee.com/admin/google/callback/']) {
    process.env[key] = candidate;
    assert.equal(googleCallbackUrl(), '');
  }
});

test('links are rooted at the domain, legacy paths redirect only inward', async () => {
  assert.equal(config.basePath, undefined);
  assert.equal(new URL(articlePublicUrl('한글 /')).pathname, '/notes/%ED%95%9C%EA%B8%80%20%2F/');
  const rules = await config.redirects();
  assert.equal(rules.find(r => r.source.endsWith('/:path*'))?.destination, '/:path*');
  for (const file of ['app/admin/route.js', 'app/admin/google/callback/route.js', 'lib/site-header.js', 'lib/workspace-shell.js', 'admin/editor.js', 'admin/workspace.js']) {
    assert.doesNotMatch(await readFile(new URL('../' + file, import.meta.url), 'utf8'), /\/data-notes\/|leehee16\.github\.io/);
  }
});
