import test from 'node:test';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { featureFolders, featureGroups } from '../scripts/workspace-features.mjs';

test('작업공간 기능은 각자 폴더에서 등록되고 서로 겹치지 않는다', async () => {
  const features = await featureFolders();
  assert.ok(features.length >= 7);
  const keys = new Set(), hrefs = new Set(), orders = new Set();
  for (const f of features) {
    assert.equal(f.key, f.folder, `${f.folder}: key는 폴더 이름과 같아야 함`);
    assert.ok(f.label, `${f.folder}: label`);
    assert.ok(/^M[\d\s.,a-zA-Z-]+$/.test(f.icon ?? ''), `${f.folder}: 사이드바 아이콘 경로`);
    assert.ok(f.group === null || featureGroups.includes(f.group), `${f.folder}: group ${f.group}`);
    assert.equal(typeof f.module, 'function', `${f.folder}: module`);
    assert.equal(typeof f.mount, 'function', `${f.folder}: mount`);
    assert.ok(/^\/[\w/-]*\/(\?[\w=&]+)?$/.test(f.href), `${f.folder}: href ${f.href}`);
    assert.ok(!keys.has(f.key) && !hrefs.has(f.href) && !orders.has(f.order), `${f.folder}: 겹치는 key/href/order`);
    keys.add(f.key); hrefs.add(f.href); orders.add(f.order);
  }
});

test('주소가 있는 기능은 Next 라우트가 있다', async () => {
  for (const f of await featureFolders()) {
    if (f.match) continue;
    const route = 'app' + f.href.replace(/\/$/, '') + '/route.js';
    await stat(route).catch(() => assert.fail(`${f.folder}: ${route} 없음`));
  }
});

