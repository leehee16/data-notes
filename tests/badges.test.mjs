import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { badgeDrawing } from '../app/design/badges.js';

test('배지: 표에 적은 이름의 그림을 돌려주고, 빈칸이나 없는 이름이면 이름만 보인다', () => {
  const used = [...readFileSync(new URL('../supabase/migrations/20261228084843_writer_badge.sql', import.meta.url), 'utf8').matchAll(/set badge = '(\w+)'/g)].map(([, name]) => name);
  assert.deepEqual(used, ['toby', 'wave']);
  for (const name of used) assert.match(badgeDrawing(name), /^<rect/);
  for (const name of ['muse', 'pickle', 'dot', 'gemini']) assert.match(badgeDrawing(name), /^<rect/);
  for (const name of [null, undefined, '', '없는 이름', 'toString']) assert.equal(badgeDrawing(name), '');
});
