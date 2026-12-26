// ERD: 표를 칸으로, 이어짐을 선으로 놓는다. 가리켜지는 표가 왼쪽, 가리키는 표가 오른쪽. 자리 계산은 graph-layout.js가 한다.
// 표 이름이나 구조는 모르고, 받은 표와 이어짐만으로 그린다.
//   tables: [{id, schema, name, key:[칼럼], columns:[{name}]}]
//   links:  [{from, to, fromColumns, toColumns, rule, one}]  from이 to를 가리킨다
import {layoutGraph, roundedPath} from './graph-layout.js';

export const COMPACT_BELOW = 560;
const ROW = 22;
const CHAR = 8.3, CHAR_COMPACT = 7.6; // 고정폭 글자 하나의 폭(--type-small, --type-label)

const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length;

// 이름을 밑줄이나 빈칸 뒤에서 나눠 칸 폭에 맞춘다. size: 글자마다의 폭(고정폭 글자 한 칸 = 1)
export function nameLines(name, max, size = () => 1) {
  const lines = [''];
  const wide = text => [...text].reduce((sum, letter) => sum + size(letter), 0);
  for (const part of name.match(/[^_ ]*[_ ]+|[^_ ]+/g) ?? [name]) {
    if (lines.at(-1) && wide(lines.at(-1) + part.trimEnd()) > max) lines.push('');
    for (const letter of part) {
      if (letter !== ' ' && lines.at(-1) && wide(lines.at(-1) + letter) > max) lines.push('');
      lines[lines.length - 1] += letter;
    }
  }
  return lines.map(line => line.trimEnd());
}

// 이어진 표만 ERD에 놓는다.
export function linkedTables(tables, links) {
  const ids = new Set(links.flatMap(link => [link.from, link.to]));
  return tables.filter(table => ids.has(table.id));
}

// 칸에 적는 칼럼: 기본 키와 이어짐에 쓰인 것
export function keyColumns(table, links) {
  const foreign = new Set(links.filter(link => !link.rule && link.from === table.id).flatMap(link => link.fromColumns));
  const used = new Set(links.flatMap(link => [...(link.from === table.id ? link.fromColumns : []), ...(link.to === table.id ? link.toColumns : [])]));
  return table.columns.filter(column => table.key.includes(column.name) || used.has(column.name))
    .map(column => ({name:column.name, pk:table.key.includes(column.name), fk:foreign.has(column.name)}));
}

// 가장 긴 가리킴이 몇 표를 지나는지. 칸 폭을 화면에 맞추는 데 쓴다.
function depth(ids, links) {
  const seen = new Map();
  const walk = (id, path) => {
    if (seen.has(id)) return seen.get(id);
    if (path.has(id)) return 0;
    path.add(id);
    const value = 1 + Math.max(0, ...links.filter(link => link.from === id && link.to !== id).map(link => walk(link.to, path)));
    path.delete(id);
    seen.set(id, value);
    return value;
  };
  return Math.max(...ids.map(id => walk(id, new Set())));
}

// tight: 칸과 사이를 좁혀 단계가 많은 그림도 폭에 넣는다.
export function layoutErd(tables, links, width, {tight = false} = {}) {
  const compact = width < COMPACT_BELOW;
  const shown = linkedTables(tables, links), ids = new Set(shown.map(table => table.id));
  if (!ids.size) return {width:0, height:0, compact, nodes:[], edges:[]};
  const own = links.filter(link => ids.has(link.from) && ids.has(link.to));
  const columns = depth([...ids], own);
  const w = compact ? 92 : tight ? 132 : Math.floor(Math.max(168, Math.min(250, (width - 84 * (columns - 1)) / columns)));
  const nodes = new Map(shown.map(table => {
    const lines = nameLines(table.name, Math.floor((w - (compact ? 8 : 26)) / (compact ? CHAR_COMPACT : CHAR)));
    const rows = compact ? [] : keyColumns(table, own);
    const head = compact ? 28 + lines.length * 16 : 34 + lines.length * 18; // 높이는 schema.css의 줄 높이·여백과 맞춘다
    return [table.id, {id:table.id, table, lines, rows, head, w, h:head + (rows.length ? rows.length * ROW + 7 : 0)}];
  }));
  const rowAt = (id, names) => {
    const node = nodes.get(id);
    return compact || !node.rows.length ? undefined : mean(names.map(name => node.head + (node.rows.findIndex(row => row.name === name) + .5) * ROW));
  };
  const plan = layoutGraph([...nodes.values()], own.filter(link => link.from !== link.to).map((link, i) => ({
    link, from:link.to, to:link.from,
    fromKey:link.toColumns.join() + link.rule, fromAt:rowAt(link.to, link.toColumns),
    toKey:compact ? i : link.fromColumns.join() + link.rule, toAt:rowAt(link.from, link.fromColumns),
  })), {width, gap:compact ? 14 : 18, laneGap:compact ? 6 : tight ? 7 : 10, least:compact ? 16 : tight ? 34 : 56, most:compact ? 24 : 110, room:compact ? 7 : tight ? 12 : 16});

  const at = new Map(plan.boxes.map(box => [box.id, box]));
  const edges = plan.edges.map(({edge, back, points}) => ({link:edge.link, points, d:roundedPath(points),
    ends:ends(edge.link, back ? points.at(-1) : points[0], back ? points[0] : points.at(-1), back ? 1 : -1, compact)}));
  const selves = own.filter(link => link.from === link.to).map(link => {
    const box = at.get(link.from), right = box.x + w;
    const a = box.y + (rowAt(link.to, link.toColumns) ?? box.h * .3), b = box.y + (rowAt(link.from, link.fromColumns) ?? box.h * .7);
    const points = [[right, a], [right + 11, a], [right + 11, b], [right, b]];
    return {link, points, d:roundedPath(points), ends:''};
  });
  return {width:plan.width + (selves.length ? 12 : 0), height:plan.height, compact, nodes:plan.boxes, edges:[...edges, ...selves]};
}

const n = value => Math.round(value * 10) / 10;

// 끝 모양: 한 줄인 쪽은 짧은 막대, 여러 줄이 올 수 있는 쪽은 세 갈래. side: 가리키는 쪽 끝에서 선이 뻗는 방향
function ends(link, one, many, side, compact) {
  const size = compact ? 5 : 8, half = compact ? 3.5 : 5;
  const bar = ([px, py], direction) => `M${n(px + direction * (size - 1))},${n(py - half)}v${half * 2}`;
  const [mx, my] = many;
  return bar(one, -side) + (link.one ? bar(many, side) : `M${n(mx)},${n(my - half)}L${n(mx + side * size)},${n(my)}L${n(mx)},${n(my + half)}`);
}
