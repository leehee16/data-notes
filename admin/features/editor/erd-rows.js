// 폭에 안 들어가는 구조 그림: 표를 한 줄에 하나씩 놓고 이어짐은 왼쪽에 세로줄로 지나간다. 몇 단계로 이어지든, 표가 몇 개든 옆으로 넘치지 않는다.
// 가리켜지는 표가 위, 가리키는 표가 아래. 표 하나를 여럿이 가리키면 세로줄 하나를 같이 쓴다. 'DB 구조' 화면의 흐름과 같은 모양이다.
//   tables: [{id, schema, name, note}]   links: [{from, to, one}]  from이 to를 가리킨다
import { linkedTables, nameLines } from '../schema/erd-layout.js';
import { rowOrder } from '../schema/flow-layout.js';
import { roundedPath } from '../schema/graph-layout.js';

const LANE = 8, END = 14, GAP = 10, PORT = 12; // 세로줄 사이, 줄 끝 모양 자리, 칸 사이, 한 칸에 들어오는 선 사이
const NAME = 8.3, HANGUL = 1.65;               // 고정폭 이름(--type-small)
const n = value => Math.round(value * 10) / 10;
const size = letter => /[ᄀ-ᇿ㄰-㆏가-힣]/.test(letter) ? HANGUL : 1;
const noteWidth = text => [...text.replace(/[*`]/g, '')].reduce((sum, letter) => sum + (letter < 'Ā' ? 7.4 : 13.4), 0);

export function layoutRows(tables, links, width) {
  const shown = linkedTables(tables, links), ids = new Set(shown.map(table => table.id));
  // 칼럼 여럿으로 이어진 한 쌍은 선 하나로
  const pairs = new Map(), selves = new Set();
  for (const {from, to, one} of links) {
    if (!ids.has(from) || !ids.has(to)) continue;
    if (from === to) { selves.add(from); continue; }
    const key = JSON.stringify([from, to]);
    pairs.set(key, {child:from, parent:to, one:one || Boolean(pairs.get(key)?.one)});
  }
  const lines = [...pairs.values()], order = rowOrder(shown, lines.map(({parent, child}) => ({from:parent, to:child})));
  const at = new Map(order.map((table, i) => [table.id, i]));

  // 세로줄은 가리켜지는 표마다 하나. 안 겹치는 것끼리는 같은 자리를 쓰고, 긴 줄이 바깥에 온다.
  const trunks = new Map();
  for (const {parent, child} of lines) {
    const trunk = trunks.get(parent) ?? {first:at.get(parent), last:at.get(parent)};
    trunks.set(parent, {first:Math.min(trunk.first, at.get(child)), last:Math.max(trunk.last, at.get(child))});
  }
  const lanes = [];
  for (const trunk of [...trunks.values()].sort((a, b) => (a.last - a.first) - (b.last - b.first))) {
    let lane = lanes.findIndex(list => list.every(other => other.last < trunk.first || other.first > trunk.last));
    if (lane < 0) lane = lanes.push([]) - 1;
    lanes[lane].push(trunk);
    trunk.lane = lane;
  }
  const step = Math.min(LANE, width * .3 / Math.max(1, lanes.length)), x = Math.ceil(lanes.length * step + END), w = Math.floor(width - x - (selves.size ? 12 : 0));
  const laneX = id => Math.round(x - END - trunks.get(id).lane * step) + .5;

  let y = 0;
  const nodes = new Map(order.map(table => {
    const names = nameLines(table.name, (w - 26) / NAME, size), note = table.note ? Math.min(2, Math.ceil(noteWidth(table.note) / (w - 26))) : 0;
    // 위로 가는 선이 위에, 아래로 가는 선이 아래에. 가까운 세로줄이 안쪽이어야 덜 엇갈린다.
    const ports = [...(trunks.has(table.id) ? [table.id] : []), ...lines.filter(line => line.child === table.id).map(line => line.parent)]
      .map(id => ({id, down:id === table.id || at.get(id) > at.get(table.id), lane:trunks.get(id).lane}))
      .sort((a, b) => a.down - b.down || (a.down ? b.lane - a.lane : a.lane - b.lane));
    const h = Math.max(44, 20 + (table.schema ? 16 : 0) + names.length * 18 + note * 19, (ports.length + 1) * PORT);
    const node = {id:table.id, table, lines:names, note, x, y, w, h, ports:new Map(ports.map(({id}, i) => [id, y + h * (i + 1) / (ports.length + 1)]))};
    y += h + GAP;
    return [table.id, node];
  }));

  const edges = lines.map(({parent, child, one}) => {
    const start = nodes.get(parent).ports.get(parent), end = nodes.get(child).ports.get(parent), lane = laneX(parent);
    const bar = py => `M${x - 6},${n(py - 4)}v8`;
    return {from:child, to:parent, d:roundedPath([[x, start], [lane, start], [lane, end], [x, end]]), ends:bar(start) + (one ? bar(end) : `M${x},${n(end - 4)}L${x - 7},${n(end)}L${x},${n(end + 4)}`)};
  });
  for (const id of selves) {
    const {y:top, h} = nodes.get(id), right = x + w;
    edges.push({from:id, to:id, d:roundedPath([[right, top + h * .3], [right + 10, top + h * .3], [right + 10, top + h * .7], [right, top + h * .7]]), ends:''});
  }
  return {rows:true, width, height:Math.max(0, y - GAP), nodes:[...nodes.values()], edges};
}
