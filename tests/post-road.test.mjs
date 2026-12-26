import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { jamLevels, lettersIn, minutesLeft, nearness, readingLine, roadFor, roadParts, roadTicks } from '../admin/features/editor/road-logic.js';

const long = '가나다 '.repeat(300);

test('길이 필요한 글: 2분 넘게 읽을 글에 제목이 둘 이상이거나 코멘트가 있을 때', () => {
  assert.equal(roadFor(['짧은 글', '## 하나', '## 둘'], 9).kind, null);
  assert.equal(roadFor([long, '## 하나', long, '## 둘'], 0).kind, 'names');
  assert.equal(roadFor([long, '## 하나'], 0).kind, null);
  assert.equal(roadFor([long, '## 하나'], 1).kind, 'bare');
  assert.equal(roadFor([long, '```query\n# 아님\n```'], 0).kind, null);
});

test('읽는 시간: 한글은 글자, 영어와 숫자는 낱말로 센다', () => {
  assert.equal(lettersIn('표 10개, event_log'), 4);
  assert.equal(minutesLeft(1200, 0), 3);
  assert.equal(minutesLeft(1200, .5), 2);
  assert.equal(minutesLeft(1200, 1), 0);
});

test('막히는 정도는 바로 앞뒤 문단까지 더해 정하고, 코멘트 없는 문단은 칠하지 않는다', () => {
  assert.deepEqual(jamLevels([1, 0, 0, 1, 1, 0, 3, 1, 0, 4]), [1, 0, 0, 2, 2, 0, 3, 3, 0, 3]);
});

const text = (top, bottom, notes = 0) => ({top, bottom, notes, head:null});
const head = (top, name, level = 2) => ({top, bottom:top + 40, notes:0, head:{name, level}});

test('제목마다 구간을 나누고, 코멘트 자리는 다음 문단까지 이어 칠한다', () => {
  const parts = roadParts([text(0, 100), head(120, '하나'), text(160, 300, 1), text(320, 400), head(420, '둘'), head(460, '둘의 안', 3), text(500, 900, 2)], 1000, 'names');
  assert.deepEqual(parts.map(({name, top, bottom, sub, notes, place}) => [name, top, bottom, sub, notes, place]),
    [['처음', 0, 120, false, 0, -1], ['하나', 120, 420, false, 1, 1], ['둘', 420, 460, false, 0, 4], ['둘의 안', 460, 1000, true, 2, 5]]);
  assert.deepEqual(parts[1].jams, [{top:160, bottom:320, level:1, place:2}]);
  assert.deepEqual(parts[3].jams, [{top:500, bottom:900, level:2, place:6}]);
});

test('구간은 8px쯤마다 눈금이 되고, 코멘트 자리에 걸친 눈금만 색이 든다', () => {
  const part = {top:100, bottom:500, jams:[{top:150, bottom:210, level:1}, {top:200, bottom:260, level:3}]};
  const ticks = roadTicks(part, 64);
  assert.deepEqual(ticks.map(tick => tick.y), [4, 12, 20, 28, 36, 44, 52, 60]);
  assert.deepEqual(ticks.map(tick => tick.level), [0, 1, 3, 3, 0, 0, 0, 0]);
  assert.deepEqual(roadTicks({top:0, bottom:20, jams:[{top:0, bottom:20, level:2}]}, 3), [{y:1.5, level:2}]);
  assert.equal(nearness(0), 1);
  assert.ok(nearness(8) > nearness(16) && nearness(40) < .01);
});

test('제목으로 시작하면 처음 구간이 없고, 아주 작은 제목은 구간이 되지 않는다', () => {
  const parts = roadParts([head(5, '하나'), text(50, 90), head(100, '깊은 제목', 4), head(200, '둘')], 300, 'names');
  assert.deepEqual(parts.map(part => [part.name, part.top]), [['하나', 0], ['둘', 200]]);
});

test('제목이 없어도 코멘트 자리는 보인다', () => {
  const parts = roadParts([text(0, 500), text(500, 900, 1)], 1000, 'bare');
  assert.equal(parts.length, 1);
  assert.equal(parts[0].bottom, 1000);
  assert.deepEqual(parts[0].jams.map(jam => jam.place), [1]);
});

test('읽는 줄은 뒤로 가지 않고, 다 내리면 글 끝에 닿는다', () => {
  const height = 3000, view = 800, from = 100, lines = [];
  for (let scroll = 0; scroll <= height - view; scroll += 50) lines.push(readingLine({top:-scroll, height, view, from}));
  assert.ok(lines.every((line, i) => !i || line >= lines[i - 1]));
  assert.equal(lines[0], 100);
  assert.equal(lines.at(-1), height);
  assert.equal(readingLine({top:400, height, view, from}), 0);
});

test('휴대폰: 길 높이는 주소창이 접혀도 그대로이고, 길이 있는 글에서는 브라우저 스크롤바를 숨긴다', async () => {
  const css = await readFile(new URL('../app/design/road.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /dvh - (var|17rem)/);
  assert.match(css, /html:has\(:is\(\.reading\[data-road\], \.road:not\(\[hidden\]\)\)\) \{ scrollbar-width:none; \}/);
});
