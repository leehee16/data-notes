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
  const sources = ['app/design/tokens.css', 'app/design/parts.css', 'app/design/widget.css', 'app/design/primitives.css', 'app/design/controls.css', 'app/design/reader.css', 'admin/workspace.css', ...await featureCss()];
  const texts = await Promise.all(sources.map(f => readFile(f, 'utf8')));
  const defined = new Set(texts.flatMap(t => [...t.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1])));
  for (const [i, text] of texts.entries()) {
    const missing = [...text.matchAll(/var\((--[\w-]+)\s*\)/g)].map(m => m[1]).filter(name => !defined.has(name));
    assert.deepEqual([...new Set(missing)], [], `${sources[i]}: 정의 안 된 토큰`);
  }
});

test('사이드바 미읽음 점은 빨간 표시 색 토큰으로 메뉴 오른쪽 끝에 둔다', async () => {
  const css = await readFile('admin/workspace.css', 'utf8');
  const rule = css.match(/\.workspace-nav \[data-unread\]::after \{[^}]*\}/)?.[0] ?? '';
  assert.match(rule, /background:\s*var\(--bad(-mark)?\)/);
  assert.match(rule, /margin-inline-start:\s*auto/);
});

// 다시 설계하는 중이라 아직 공통 부품으로 옮기지 않은 화면. 옮기면 여기서 뺀다.
const waiting = new Set(['timeline']);
const featureJs = async () => {
  const files = ['admin/workspace.js', 'admin/compose.js'];
  for (const folder of await readdir('admin/features')) {
    if (waiting.has(folder)) continue;
    for (const name of (await readdir('admin/features/' + folder).catch(() => []))) if (name.endsWith('.js')) files.push(`admin/features/${folder}/${name}`);
  }
  for (const name of await readdir('admin/shared', {recursive:true})) if (name.endsWith('.js')) files.push(`admin/shared/${name}`);
  return Promise.all(files.map(async file => [file, await readFile(file, 'utf8')]));
};

test('팝업과 되묻기는 공통 부품(design/popup.js)으로만 만든다', async () => {
  for (const [file, text] of await featureJs()) {
    assert.doesNotMatch(text, /showModal\(|<dialog|(?<![.\w])confirm\(|window\.confirm|(?<![.\w])alert\(/, file);
  }
});

test('안내 말투는 했어요 하나다', async () => {
  for (const [file, text] of await featureJs()) {
    const words = text.split('\n').filter(line => !line.trim().startsWith('//')).join('\n').match(/[가-힣]*(습니다|입니다|합니다|습니까)/g);
    assert.equal(words, null, `${file}: ${words}`);
  }
});

const rootBlock = (css, selector) => Object.fromEntries([...css.slice(css.indexOf(selector + ' {')).split('\n}')[0].matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6});/gi)].map(m => [m[1], m[2]]));
const luminance = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };

test('밝은 화면은 쓰는 색을 빠짐없이 정하고, 글자는 어두운 화면처럼 바탕에서 읽힌다', async () => {
  for (const file of ['app/design/tokens.css', 'app/design/parts.css']) {
    const css = await readFile(file, 'utf8');
    const dark = rootBlock(css, ':root'), light = rootBlock(css, ':root[data-theme="light"]');
    assert.deepEqual(Object.keys(dark).filter(name => !name.startsWith('--featured') && !light[name]), [], file);
  }
  const css = await readFile('app/design/tokens.css', 'utf8');
  for (const theme of [':root', ':root[data-theme="light"]']) {
    const color = rootBlock(css, theme);
    for (const text of ['--ink', '--quiet', '--accent', '--ok', '--warn', '--bad', '--info', '--tone-1', '--tone-2'])
      for (const ground of ['--bg', '--panel', '--field']) assert.ok(contrast(color[text], color[ground]) >= 4.5, `${theme} ${text} / ${ground}`);
  }
});

test('쿼리 편집기 실행 결과는 상자 안에서만 스크롤하고 머리글을 고정한다', async () => {
  const css = await readFile('admin/features/schema/schema.css', 'utf8');
  const rule = selector => css.match(new RegExp(selector.replace(/\./g, '\\.') + ' \\{([^}]*)\\}'))?.[1] ?? '';
  const box = rule('.schema-result-box'), scroll = rule('.schema-result-scroll'), cell = rule('.schema-result td'), head = rule('.schema-result th');
  for (const [name, text] of Object.entries({box, scroll, cell, head})) assert.ok(text, `${name} 규칙이 있어야`);
  assert.match(box, /min-width:\s*0/);
  assert.match(box, /max-width:\s*100%/);
  assert.match(scroll, /min-width:\s*0/);
  assert.match(scroll, /max-width:\s*100%/);
  assert.match(scroll, /overflow:\s*auto/);
  assert.match(scroll, /max-height:\s*min\([^)]*vh[^)]*\)/);
  assert.match(cell, /min-width:/, '칼럼이 많아도 한 글자 폭까지 눌리지 않게');
  assert.match(cell, /max-width:/);
  assert.match(head, /position:\s*sticky/);
  assert.match(head, /top:\s*0/);
  const js = await readFile('admin/features/schema/finder.js', 'utf8');
  assert.match(js, /'실행 결과'/, '결과 영역에 머리줄을 둔다');
  assert.match(js, /칼럼/, '머리줄에 줄·칼럼 수를 적는다');
});
