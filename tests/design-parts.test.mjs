import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

const featureCss = async () => {
  const files = [];
  for (const folder of await readdir('admin/features')) {
    for (const name of (await readdir('admin/features/' + folder).catch(() => []))) {
      if (name.endsWith('.css')) files.push(`admin/features/${folder}/${name}`);
    }
  }
  return files;
};

test('기능 CSS는 색을 직접 적지 않고 토큰을 쓴다(그림자의 검정만 예외)', async () => {
  for (const file of await featureCss()) {
    const css = await readFile(file, 'utf8');
    const colors = [...css.matchAll(/#[0-9a-f]{3,8}\b/gi)].map(m => m[0]).filter(c => !/^#0{3,6}[0-9a-f]?$/i.test(c));
    assert.deepEqual(colors, [], `${file}: ${colors.join(', ')}`);
  }
});

test('작업공간 CSS가 쓰는 토큰은 모두 정의돼 있다', async () => {
  const sources = ['app/design/tokens.css', 'app/design/parts.css', 'app/design/primitives.css', 'app/design/controls.css', 'admin/workspace.css', ...await featureCss()];
  const texts = await Promise.all(sources.map(f => readFile(f, 'utf8')));
  const defined = new Set(texts.flatMap(t => [...t.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1])));
  for (const [i, text] of texts.entries()) {
    const missing = [...text.matchAll(/var\((--[\w-]+)\s*\)/g)].map(m => m[1]).filter(name => !defined.has(name));
    assert.deepEqual([...new Set(missing)], [], `${sources[i]}: 정의 안 된 토큰`);
  }
});
