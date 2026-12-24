// ERD의 자리와 선을 정하는 계산. DOM을 쓰지 않는다. 표 이름이나 구조는 모르고, 받은 표와 이어짐만으로 그린다.
// 가리켜지는 표가 왼쪽, 가리키는 표가 오른쪽 열에 온다. 열 안의 순서는 선이 덜 겹치고 짧아지게 고른다.
//   tables: [{id, schema, name, key:[칼럼], columns:[{name}]}]
//   links:  [{from, to, fromColumns, toColumns, rule, one}]  from이 to를 가리킨다

const COMPACT_BELOW = 560;
const ROW = 22, GAP_Y = 18, GAP_Y_COMPACT = 14, LANE = 10, LANE_COMPACT = 6;
const CHAR = 8.3, CHAR_COMPACT = 7.6; // 고정폭 글자 하나의 폭(--type-small, --type-label)

const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length;

// 이름을 밑줄 뒤에서 나눠 칸 폭에 맞춘다.
export function nameLines(name, max) {
  const lines = [''];
  for (const part of name.match(/[^_]*_+|[^_]+/g) ?? [name]) {
    if (lines.at(-1) && lines.at(-1).length + part.length > max) lines.push('');
    let rest = part;
    while (rest.length > max) { lines[lines.length - 1] = rest.slice(0, max); rest = rest.slice(max); lines.push(''); }
    lines[lines.length - 1] += rest;
  }
  return lines;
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

function components(ids, edges) {
  const next = new Map(ids.map(id => [id, []]));
  for (const {left, right} of edges) { next.get(left).push(right); next.get(right).push(left); }
  const seen = new Set(), groups = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    const group = [id];
    seen.add(id);
    for (const at of group) for (const other of next.get(at)) if (!seen.has(other)) { seen.add(other); group.push(other); }
    groups.push(group);
  }
  return groups.sort((a, b) => b.length - a.length);
}

// 돌아오는 이어짐(순환)은 자리를 정할 때만 방향을 뒤집는다.
function directed(ids, links) {
  const out = new Map(ids.map(id => [id, links.filter(link => link.to === id && link.from !== id)]));
  const state = new Map(), edges = [];
  const visit = id => {
    state.set(id, 1);
    for (const link of out.get(id)) {
      const back = state.get(link.from) === 1;
      edges.push({link, back, left:back ? link.from : link.to, right:back ? link.to : link.from});
      if (!state.has(link.from)) visit(link.from);
    }
    state.set(id, 2);
  };
  const points = new Set(links.filter(link => link.from !== link.to).map(link => link.from));
  for (const id of [...ids.filter(id => !points.has(id)), ...ids]) if (!state.has(id)) visit(id);
  return edges;
}

function ranks(ids, edges) {
  const rank = new Map(ids.map(id => [id, 0]));
  for (let round = 0, moved = true; moved && round <= ids.length; round++) {
    moved = false;
    for (const {left, right} of edges) if (rank.get(right) <= rank.get(left)) { rank.set(right, rank.get(left) + 1); moved = true; }
  }
  // 아무것도 가리키지 않는 표는 자기를 가리키는 표 바로 앞 열로 당겨 선을 짧게 한다.
  for (const id of ids) {
    if (edges.some(edge => edge.right === id)) continue;
    const after = edges.filter(edge => edge.left === id).map(edge => rank.get(edge.right));
    if (after.length) rank.set(id, Math.min(...after) - 1);
  }
  const first = Math.min(...rank.values());
  for (const id of ids) rank.set(id, rank.get(id) - first);
  return rank;
}

// 한 열의 세로 자리: 바라는 자리에서 가장 덜 벗어나면서 서로 겹치지 않게(순서 유지)
function settle(items, wanted, gap) {
  let offset = 0;
  const blocks = [];
  for (const item of items) {
    const {value, weight} = wanted(item);
    blocks.push({sum:(value - offset) * weight, weight, items:[[item, offset]]});
    offset += item.h + gap;
    while (blocks.length > 1 && blocks.at(-2).sum / blocks.at(-2).weight > blocks.at(-1).sum / blocks.at(-1).weight) {
      const last = blocks.pop(), before = blocks.at(-1);
      before.sum += last.sum; before.weight += last.weight; before.items.push(...last.items);
    }
  }
  for (const block of blocks) for (const [item, shift] of block.items) item.y = block.sum / block.weight + shift;
}

function arrange(layers, hops, gap, sweeps = 30) {
  for (const layer of layers) { let y = 0; for (const item of layer) { item.y = y; y += item.h + gap; } }
  const near = new Map(layers.flat().map(item => [item, []]));
  for (const hop of hops) {
    near.get(hop.a).push([hop.portA, hop.b, hop.portB]);
    near.get(hop.b).push([hop.portB, hop.a, hop.portA]);
  }
  const wanted = item => {
    const list = near.get(item);
    return list.length ? {value:mean(list.map(([port, other, otherPort]) => other.y + otherPort - port)), weight:list.length} : {value:item.y, weight:.01};
  };
  for (let sweep = 0; sweep < sweeps; sweep++) {
    const order = sweep % 2 ? [...layers].reverse() : layers;
    for (const layer of order) settle(layer, wanted, gap);
  }
}

function cost(layers, hops, gap) {
  arrange(layers, hops, gap, 8);
  let crossings = 0, length = 0;
  for (const [i, one] of hops.entries()) {
    const a = one.a.y + one.portA, b = one.b.y + one.portB;
    length += Math.abs(a - b);
    for (const two of hops.slice(i + 1)) {
      if (one.a.rank !== two.a.rank) continue;
      if ((a - two.a.y - two.portA) * (b - two.b.y - two.portB) < -.01) crossings++;
    }
  }
  return crossings * 10000 + length;
}

// 한 칸씩 다른 자리로 옮겨 보며 더 나아질 때만 받아들인다.
function improve(layers, hops, gap) {
  let best = cost(layers, hops, gap);
  for (let round = 0, better = true; better && round < 12; round++) {
    better = false;
    for (const layer of layers) {
      for (const item of [...layer]) {
        const reach = layer.length > 12 ? 2 : layer.length;
        const from = layer.indexOf(item);
        const move = to => { layer.splice(layer.indexOf(item), 1); layer.splice(to, 0, item); };
        let at = from;
        for (let to = Math.max(0, from - reach); to <= Math.min(layer.length - 1, from + reach); to++) {
          if (to === from) continue;
          move(to);
          const now = cost(layers, hops, gap);
          if (now < best - .5) { best = now; at = to; better = true; }
        }
        move(at);
      }
    }
  }
  return best;
}

// 처음 순서에 따라 덜 좋은 자리에 멈출 수 있어, 선을 따라가며 만나는 차례로 놓는 일을 길을 바꿔 여러 번 하고 가장 나은 것을 쓴다.
// 길을 고르는 차례는 정해져 있어 같은 구조는 늘 같은 그림이 된다.
function order(layers, hops, gap) {
  const items = layers.flat(), tries = Math.max(2, Math.min(40, Math.floor(320 / items.length)));
  const near = new Map(items.map(item => [item, []]));
  for (const {a, b} of hops) { near.get(a).push(b); near.get(b).push(a); }
  let seed = 7, best = Infinity, kept;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const mixed = list => list.map(item => [random(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
  for (let i = 0; i < tries; i++) {
    const met = new Set();
    const walk = item => { if (!met.has(item)) { met.add(item); mixed(near.get(item)).forEach(walk); } };
    mixed(items).forEach(walk);
    const place = [...met];
    for (const layer of layers) layer.sort((a, b) => place.indexOf(a) - place.indexOf(b));
    const now = improve(layers, hops, gap);
    if (now < best) { best = now; kept = layers.map(layer => [...layer]); }
  }
  layers.forEach((layer, i) => layer.splice(0, layer.length, ...kept[i]));
  arrange(layers, hops, gap);
}

// 두 열 사이의 세로선 자리. 한 칸에서 같은 칼럼으로 나가는 선은 줄기 하나를 같이 쓴다.
function lanes(trunks) {
  const bent = trunks.filter(trunk => trunk.ends.some(y => Math.abs(y - trunk.y) > 1));
  for (const trunk of bent) { trunk.top = Math.min(trunk.y, ...trunk.ends); trunk.bottom = Math.max(trunk.y, ...trunk.ends); }
  const inside = (y, trunk) => y > trunk.top - 5 && y < trunk.bottom + 5;
  // a가 왼쪽, b가 오른쪽일 때 서로 지나가는 횟수. 한 줄로 겹쳐 보이는 것은 더 나쁘게 친다.
  const clash = (a, b) => (inside(b.y, a) ? 1 : 0) + a.ends.filter(y => inside(y, b)).length + (a.ends.some(y => Math.abs(y - b.y) < 4) ? 5 : 0);
  const total = list => list.reduce((sum, a, i) => sum + list.slice(i + 1).reduce((s, b) => s + clash(a, b), 0), 0);
  let list = [...bent].sort((a, b) => a.y - b.y), best = total(list);
  for (let better = true; better;) {
    better = false;
    for (let i = 0; i < list.length; i++) for (let j = 0; j < list.length; j++) {
      const next = list.filter((_, k) => k !== i);
      next.splice(j, 0, list[i]);
      const now = total(next);
      if (now < best) { best = now; list = next; better = true; }
    }
  }
  let count = 0;
  for (const [i, trunk] of list.entries()) {
    const before = list.slice(0, i).filter(other => other.top - 6 < trunk.bottom && other.bottom + 6 > trunk.top);
    trunk.lane = Math.max(-1, ...before.map(other => other.lane)) + 1;
    count = Math.max(count, trunk.lane + 1);
  }
  return count;
}

const n = value => Math.round(value * 10) / 10;
function rounded(points) {
  const path = points.filter((p, i) => !i || Math.abs(p[0] - points[i - 1][0]) + Math.abs(p[1] - points[i - 1][1]) > .5);
  let d = `M${n(path[0][0])},${n(path[0][1])}`;
  for (let i = 1; i < path.length - 1; i++) {
    const [before, corner, after] = [path[i - 1], path[i], path[i + 1]];
    const size = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
    const r = Math.min(6, size(before, corner) / 2, size(corner, after) / 2);
    const toward = target => corner.map((value, k) => n(value + Math.sign(target[k] - value) * r));
    d += `L${toward(before)}Q${n(corner[0])},${n(corner[1])} ${toward(after)}`;
  }
  return d + `L${n(path.at(-1)[0])},${n(path.at(-1)[1])}`;
}

export function layoutErd(tables, links, width) {
  const compact = width < COMPACT_BELOW;
  const shown = linkedTables(tables, links), ids = shown.map(table => table.id);
  if (!ids.length) return {width:0, height:0, compact, nodes:[], edges:[]};
  const gapY = compact ? GAP_Y_COMPACT : GAP_Y, laneGap = compact ? LANE_COMPACT : LANE;
  const own = links.filter(link => ids.includes(link.from) && ids.includes(link.to));
  const edges = directed(ids, own);
  const rank = ranks(ids, edges);
  const columns = Math.max(...rank.values()) + 1;
  const least = compact ? 16 : 56;
  const w = compact ? 92 : Math.floor(Math.max(168, Math.min(250, (width - 84 * (columns - 1)) / columns)));

  const nodes = new Map(shown.map(table => {
    const lines = nameLines(table.name, Math.floor((w - (compact ? 8 : 26)) / (compact ? CHAR_COMPACT : CHAR)));
    const rows = compact ? [] : keyColumns(table, own);
    const head = compact ? 28 + lines.length * 16 : 34 + lines.length * 18; // 높이는 schema.css의 줄 높이·여백과 맞춘다
    const h = head + (rows.length ? rows.length * ROW + 7 : 0);
    return [table.id, {id:table.id, table, lines, rows, head, w, h, rank:rank.get(table.id), y:0}];
  }));
  const rowY = (node, names) => mean(names.map(name => node.head + (node.rows.findIndex(row => row.name === name) + .5) * ROW));
  const portKey = (id, side, names, rule) => `${id}|${side}|${names}|${rule}`;
  const ports = new Map();
  for (const edge of edges) {
    const leftNames = edge.back ? edge.link.fromColumns : edge.link.toColumns, rightNames = edge.back ? edge.link.toColumns : edge.link.fromColumns;
    edge.leftPort = portKey(edge.left, 'right', leftNames, edge.link.rule);
    edge.rightPort = compact ? portKey(edge.right, 'left', rightNames, edge.link.rule + edge.left) : portKey(edge.right, 'left', rightNames, edge.link.rule);
    for (const [key, id, names] of [[edge.leftPort, edge.left, leftNames], [edge.rightPort, edge.right, rightNames]]) {
      const node = nodes.get(id);
      ports.set(key, {node, side:key.split('|')[1], y:compact ? node.h / 2 : rowY(node, names)});
    }
  }

  let top = 0;
  const hopsAll = [], chains = new Map();
  for (const group of components(ids, edges)) {
    const layers = Array.from({length:columns}, () => []);
    for (const id of group) layers[rank.get(id)].push(nodes.get(id));
    const hops = [];
    for (const edge of edges.filter(edge => group.includes(edge.left))) {
      // 열을 건너뛰는 선은 사이 열에 빈 자리를 얻어 칸 뒤로 지나가지 않는다.
      const stops = [nodes.get(edge.left)];
      for (let r = rank.get(edge.left) + 1; r < rank.get(edge.right); r++) {
        const pass = {pass:true, h:4, rank:r, y:0};
        layers[r].push(pass);
        stops.push(pass);
      }
      stops.push(nodes.get(edge.right));
      chains.set(edge, stops);
      for (let i = 0; i + 1 < stops.length; i++) hops.push({edge, a:stops[i], b:stops[i + 1],
        portA:i ? 2 : ports.get(edge.leftPort).y, portB:i + 2 < stops.length ? 2 : ports.get(edge.rightPort).y});
    }
    order(layers, hops, gapY);
    if (compact) {
      // 좁은 화면은 칼럼 줄이 없으니, 한 변에 닿는 선이 여럿이면 위아래로 고르게 벌린다.
      for (const id of group) for (const side of ['left', 'right']) {
        const node = nodes.get(id);
        const mine = [...ports].filter(([, port]) => port.node === node && port.side === side);
        const far = key => mean(hops.filter(hop => (side === 'right' ? hop.a : hop.b) === node && (side === 'right' ? hop.edge.leftPort : hop.edge.rightPort) === key)
          .map(hop => side === 'right' ? hop.b.y + hop.portB : hop.a.y + hop.portA));
        mine.sort((a, b) => far(a[0]) - far(b[0]));
        mine.forEach(([, port], i) => { port.y = node.h * (i + 1) / (mine.length + 1); });
      }
      for (const hop of hops) {
        if (!hop.a.pass) hop.portA = ports.get(hop.edge.leftPort).y;
        if (!hop.b.pass) hop.portB = ports.get(hop.edge.rightPort).y;
      }
      arrange(layers, hops, gapY);
    }
    const items = layers.flat(), lift = top - Math.min(...items.map(item => item.y));
    for (const item of items) item.y = Math.round((item.y + lift) * 2) / 2;
    top = Math.max(...items.map(item => item.y + item.h)) + gapY * 2;
    hopsAll.push(...hops);
  }

  // 열 사이마다 줄기를 놓고, 줄기 수에 맞춰 사이를 벌린다.
  const gaps = Array.from({length:columns - 1}, () => new Map());
  for (const hop of hopsAll) {
    const trunks = gaps[hop.a.rank], key = hop.a.pass ? hop.a : hop.edge.leftPort;
    if (!trunks.has(key)) trunks.set(key, {y:hop.a.y + hop.portA, ends:[]});
    hop.trunk = trunks.get(key);
    hop.trunk.ends.push(hop.b.y + hop.portB);
  }
  const counts = gaps.map(trunks => lanes([...trunks.values()]));
  const edgeRoom = compact ? 7 : 16;
  const need = counts.map(count => Math.max(least, edgeRoom * 2 + (count - 1) * laneGap));
  const spare = columns > 1 ? Math.max(0, (width - w * columns - need.reduce((sum, gap) => sum + gap, 0)) / (columns - 1)) : 0;
  const x = [0];
  for (const [i, gap] of need.entries()) x.push(x[i] + w + Math.min(gap + spare, Math.max(gap, compact ? 24 : 110)));
  for (const node of nodes.values()) node.x = Math.round(x[node.rank]);
  const laneX = hop => {
    const left = x[hop.a.rank] + w, right = x[hop.a.rank + 1], count = counts[hop.a.rank];
    return Math.round((left + right) / 2 + (hop.trunk.lane - (count - 1) / 2) * laneGap) + .5;
  };

  const drawn = [];
  for (const [edge, stops] of chains) {
    const hops = hopsAll.filter(hop => hop.edge === edge);
    const points = [[x[stops[0].rank] + w, hops[0].a.y + hops[0].portA]];
    for (const hop of hops) {
      const from = hop.a.y + hop.portA, to = hop.b.y + hop.portB;
      if (hop.trunk.lane !== undefined) points.push([laneX(hop), from], [laneX(hop), to]);
      points.push([x[hop.b.rank], to]);
    }
    drawn.push({link:edge.link, d:rounded(points), ends:ends(edge.link, edge.back ? points.at(-1) : points[0], edge.back ? points[0] : points.at(-1), edge.back ? 1 : -1, compact)});
  }
  for (const link of own.filter(link => link.from === link.to)) {
    const node = nodes.get(link.from), right = node.x + w;
    const a = node.y + (compact ? node.h * .3 : rowY(node, link.toColumns)), b = node.y + (compact ? node.h * .7 : rowY(node, link.fromColumns));
    drawn.push({link, d:rounded([[right, a], [right + 11, a], [right + 11, b], [right, b]]), ends:''});
  }
  const right = Math.max(...[...nodes.values()].map(node => node.x + w)) + (own.some(link => link.from === link.to) ? 12 : 0);
  return {width:right, height:Math.ceil(top - gapY * 2), compact, nodes:[...nodes.values()], edges:drawn};
}

// 끝 모양: 한 줄인 쪽은 짧은 막대, 여러 줄이 올 수 있는 쪽은 세 갈래. side: 가리키는 쪽 끝에서 선이 뻗는 방향
function ends(link, one, many, side, compact) {
  const size = compact ? 5 : 8, half = compact ? 3.5 : 5;
  const bar = ([px, py], direction) => `M${n(px + direction * (size - 1))},${n(py - half)}v${half * 2}`;
  const [mx, my] = many;
  return bar(one, -side) + (link.one ? bar(many, side) : `M${n(mx)},${n(my - half)}L${n(mx + side * size)},${n(my)}L${n(mx)},${n(my + half)}`);
}
