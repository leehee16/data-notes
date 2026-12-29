// 리팩토링하는 동안 지키는 검사 둘.
// 1. 기능 폴더끼리 불러오기: 지금 있는 것만 아래 목록으로 두고, 새로 생기면 실패한다. 목록은 줄이기만 한다.
// 2. 상대 경로: 빌드가 admin/과 app/design/을 public/admin-assets/에 복사한 뒤에도 불러오는 파일이 있어야 한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import {existsSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';
import {posix} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = new URL('../', import.meta.url);
const sources = async dir => (await readdir(new URL(dir, root), {recursive:true}))
  .map(name => dir + name.replaceAll('\\', '/'))
  .filter(path => path.endsWith('.js') && !path.startsWith('admin/vendor/'))
  .sort();
// 줄 전체가 주석인 곳의 예시 import는 세지 않는다
const read = async path => (await readFile(new URL(path, root), 'utf8')).replace(/^\s*\/\/.*$/gm, '');

// 'from "./x"', 'import "./x"', 'import("./x")'의 상대 경로
const imported = /(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)['"](\.{1,2}\/[^'"]+)['"]/gm;
const relativeImports = code => [...code.matchAll(imported)].map(match => match[1]);
const featureOf = path => /^admin\/features\/([^/]+)\//.exec(path)?.[1];

// '불러오는 파일 -> 불리는 파일' (admin/features/ 기준). 옮겨서 없앤 줄은 지운다.
const known = [
  'dashboard/dashboard-layout.js -> tracker/today-checks.js',
  'dashboard/inbox-logic.js -> purchases/purchases-model.js',
  'dashboard/inbox-logic.js -> timeline/timeline-events.js',
  'dashboard/inbox-order.js -> purchases/purchases-api.js',
  'dashboard/inbox-order.js -> purchases/purchases-model.js',
  'dashboard/inbox-order.js -> purchases/receive-icon.js',
  'editor/blocks.js -> schema/erd-layout.js',
  'editor/categories.js -> purchases/product-categories.js',
  'editor/erd-rows.js -> schema/erd-layout.js',
  'editor/erd-rows.js -> schema/flow-layout.js',
  'editor/erd-rows.js -> schema/graph-layout.js',
  'purchases/purchases.js -> editor/categories.js',
  'purchases/purchases.js -> editor/tags.js',
  'purchases/purchases.js -> things/attribute-rows.js',
  'purchases/purchases.js -> things/attributes.js',
  'purchases/purchases.js -> things/category-keys.js',
  'purchases/purchases.js -> things/things-model.js',
  'schema/finder.js -> editor/query-run.js',
  'schema/scope.js -> editor/erd-rows.js',
  'things/things-model.js -> purchases/purchases-model.js',
  'things/things.js -> purchases/category-line.js',
  'things/things.js -> purchases/count-rows.js',
  'things/things.js -> purchases/product-categories.js',
  'things/things.js -> purchases/purchases-api.js',
  'things/things.js -> purchases/purchases-model.js',
  'things/things.js -> purchases/purchases.js',
  'things/things.js -> purchases/thing-aliases.js',
];

test('기능 폴더끼리 불러오는 것은 늘지 않고, 없앤 것은 목록에서도 지운다', async () => {
  const found = new Set();
  for (const path of await sources('admin/features/')) {
    for (const specifier of relativeImports(await read(path))) {
      const target = posix.join(posix.dirname(path), specifier);
      const to = featureOf(target);
      if (to && to !== featureOf(path)) found.add(`${path.slice(15)} -> ${target.slice(15)}`);
    }
  }
  assert.deepEqual([...found].filter(edge => !known.includes(edge)), [], '새로 생긴 기능 간 import. 같이 쓰는 것은 admin/shared/로 옮긴다');
  assert.deepEqual(known.filter(edge => !found.has(edge)), [], '이미 없앤 import가 목록에 남아 있다. 그 줄을 지운다');
});

test('공통 폴더(admin/shared)는 기능 폴더를 불러오지 않는다', async () => {
  if (!existsSync(new URL('admin/shared/', root))) return;
  for (const path of await sources('admin/shared/')) {
    for (const specifier of relativeImports(await read(path))) {
      assert.ok(!featureOf(posix.join(posix.dirname(path), specifier)), `${path} -> ${specifier}`);
    }
  }
});

// 저장소의 파일이 public/admin-assets/에서 놓이는 자리와, 그 거꾸로. scripts/admin-assets.mjs의 복사 규칙과 같다.
const placed = path => path.startsWith('app/design/') ? 'design/' + path.slice(11) : path.slice(6);
const sourceOf = place => (place.startsWith('design/') ? 'app/' : 'admin/') + place;
const made = new Set(['features/registry.js']); // 빌드가 만드는 파일

test('복사한 자리에서도 상대 경로가 모두 있다', async () => {
  const missing = [];
  // markdown-editor.js는 복사하지 않고 따로 묶는다
  const copied = [...await sources('admin/'), ...await sources('app/design/')].filter(path => path !== 'admin/markdown-editor.js');
  for (const path of copied) {
    const code = await read(path);
    const urls = [...code.matchAll(/new URL\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*,\s*import\.meta\.url/g)].map(match => match[1]);
    for (const specifier of [...relativeImports(code), ...urls]) {
      const place = posix.join(posix.dirname(placed(path)), specifier);
      // 복사한 폴더 밖으로 나가는 경로도 배포본에는 없다
      if (place.startsWith('../') || (!made.has(place) && !existsSync(fileURLToPath(new URL(sourceOf(place), root))))) missing.push(`${path} -> ${specifier}`);
    }
  }
  assert.deepEqual(missing, []);
});
