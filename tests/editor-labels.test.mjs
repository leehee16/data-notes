import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Liquid } from 'liquidjs';
import { publicLabel } from '../admin/features/editor/public-logic.js';

test('작업공간 편집기에는 예전 목록 제목을 넣지 않는다', async () => {
  const template = await readFile('admin/index.html', 'utf8');
  const panel = template.split('<!--draft-panel-start-->')[1].split('<!--draft-panel-end-->')[0];
  const render = workspace_panel => new Liquid().parseAndRender(panel, {site:{workspace_panel}});
  assert.doesNotMatch(await render(true), /draft-list-title|임시글/);
  assert.match(await render(false), /id="draft-list-title">내 글/);
  assert.doesNotMatch(template + await readFile('lib/site-header.js', 'utf8'), /임시글/);
  assert.deepEqual([null, {comments_public:false}, {comments_public:true}].map(publicLabel),
    ['나만 보기', '글만 공개', '글과 코멘트 공개']);
});
