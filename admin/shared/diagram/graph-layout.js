// 상자와 선의 자리를 정하는 계산. DOM을 쓰지 않는다. ERD(왼쪽 → 오른쪽)와 흐름(위 → 아래)이 같이 쓴다.
// 상자를 줄(rank)로 나누고, 줄 안의 순서는 선이 덜 겹치고 짧아지게 고른다. 선은 상자 사이 빈 곳으로만 지나간다.
//   boxes: [{id, w, h}]
//   edges: [{from, to, fromKey?, toKey?, fromAt?, toAt?}]  from이 앞줄. *Key가 같은 선은 한 자리에서 같이 나가고(들어오고),
//          *At은 그 자리(상자 안에서 줄과 나란한 방향의 거리). 없으면 한 변에 고르게 벌린다.
//   돌려주는 것: {width, height, boxes:[{…, x, y}], edges:[{edge, points, back}]}  back이면 순환이라 거꾸로 놓인 선

const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length;

function components(boxes, edges) {
  const next = new Map(boxes.map(box => [box.id, []]));
  for (const {from, to} of edges) { next.get(from).push(to); next.get(to).push(from); }
  const seen = new Set(), groups = [];
  for (const {id} of boxes) {
    if (seen.has(id)) continue;
    const group = [id];
    seen.add(id);
    for (const at of group) for (const other of next.get(at)) if (!seen.has(other)) { seen.add(other); group.push(other); }
    groups.push(new Set(group));
  }
  return groups.sort((a, b) => b.size - a.size);
}

// 돌아오는 선(순환)은 자리를 정할 때만 방향을 뒤집는다. 선마다 left(앞줄 상자)와 right(뒷줄 상자)를 정한다.
function directed(boxes, edges) {
  const out = new Map(boxes.map(box => [box.id, edges.filter(edge => edge.from === box.id)]));
  const state = new Map(), found = [];
  const visit = id => {
    state.set(id, 1);
    for (const edge of out.get(id)) {
      const back = state.get(edge.to) === 1;
      found.push({edge, back, left:back ? edge.to : edge.from, right:back ? edge.from : edge.to});
      if (!state.has(edge.to)) visit(edge.to);
    }
    state.set(id, 2);
  };
  const reached = new Set(edges.map(edge => edge.to));
  for (const {id} of [...boxes.filter(box => !reached.has(box.id)), ...boxes]) if (!state.has(id)) visit(id);
  return found;
}

function ranks(boxes, lines) {
  const rank = new Map(boxes.map(box => [box.id, 0]));
  for (let round = 0, moved = true; moved && round <= boxes.length; round++) {
    moved = false;
    for (const {left, right} of lines) if (rank.get(right) <= rank.get(left)) { rank.set(right, rank.get(left) + 1); moved = true; }
  }
  // 앞이 없는 상자는 바로 뒤 상자의 앞줄로 당겨 선을 짧게 한다.
  for (const {id} of boxes) {
    if (lines.some(line => line.right === id)) continue;
    const after = lines.filter(line => line.left === id).map(line => rank.get(line.right));
    if (after.length) rank.set(id, Math.min(...after) - 1);
  }
  const first = Math.min(...rank.values());
  for (const {id} of boxes) rank.set(id, rank.get(id) - first);
  return rank;
}

// 한 줄 안의 자리: 바라는 자리에서 가장 덜 벗어나면서 서로 겹치지 않게(순서 유지)
function settle(items, wanted, gap) {
  let offset = 0;
  const blocks = [];
  for (const item of items) {
    const {value, weight} = wanted(item);
    blocks.push({sum:(value - offset) * weight, weight, items:[[item, offset]]});
    offset += item.size + gap;
    while (blocks.length > 1 && blocks.at(-2).sum / blocks.at(-2).weight > blocks.at(-1).sum / blocks.at(-1).weight) {
      const last = blocks.pop(), before = blocks.at(-1);
      before.sum += last.sum; before.weight += last.weight; before.items.push(...last.items);
    }
  }
  for (const block of blocks) for (const [item, shift] of block.items) item.at = block.sum / block.weight + shift;
}

function arrange(layers, hops, gap, sweeps = 30) {
  for (const layer of layers) { let at = 0; for (const item of layer) { item.at = at; at += item.size + gap; } }
  const near = new Map(layers.flat().map(item => [item, []]));
  for (const hop of hops) {
    near.get(hop.a).push([hop.portA, hop.b, hop.portB]);
    near.get(hop.b).push([hop.portB, hop.a, hop.portA]);
  }
  const wanted = item => {
    const list = near.get(item);
    return list.length ? {value:mean(list.map(([port, other, otherPort]) => other.at + otherPort - port)), weight:list.length} : {value:item.at, weight:.01};
  };
  for (let sweep = 0; sweep < sweeps; sweep++) for (const layer of sweep % 2 ? [...layers].reverse() : layers) settle(layer, wanted, gap);
}

// limit: 넘으면 화면 밖으로 나가는 폭. 넘친 만큼 나쁘게 친다.
function cost(layers, hops, gap, limit) {
  arrange(layers, hops, gap, 8);
  let crossings = 0, length = 0;
  for (const [i, one] of hops.entries()) {
    const a = one.a.at + one.portA, b = one.b.at + one.portB;
    length += Math.abs(a - b);
    for (let k = i + 1; k < hops.length; k++) {
      const two = hops[k];
      if (one.a.rank === two.a.rank && (a - two.a.at - two.portA) * (b - two.b.at - two.portB) < -.01) crossings++;
    }
  }
  let first = Infinity, last = 0;
  for (const layer of layers) if (layer.length) { first = Math.min(first, layer[0].at); last = Math.max(last, layer.at(-1).at + layer.at(-1).size); }
  return crossings * 10000 + length + Math.max(0, last - first - limit) * 2000;
}

// 한 칸씩 다른 자리로 옮겨 보며 더 나아질 때만 받아들인다.
function improve(layers, hops, gap, limit) {
  let best = cost(layers, hops, gap, limit);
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
          const now = cost(layers, hops, gap, limit);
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
function order(layers, hops, gap, limit) {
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
    const place = new Map([...met].map((item, k) => [item, k]));
    for (const layer of layers) layer.sort((a, b) => place.get(a) - place.get(b));
    const now = improve(layers, hops, gap, limit);
    if (now < best) { best = now; kept = layers.map(layer => [...layer]); }
  }
  layers.forEach((layer, i) => layer.splice(0, layer.length, ...kept[i]));
  arrange(layers, hops, gap);
}

// 두 줄 사이에서 옆으로 가는 줄기의 자리. 한 자리에서 나가는 선은 줄기 하나를 같이 쓴다.
function lanes(trunks) {
  const bent = trunks.filter(trunk => trunk.ends.some(end => Math.abs(end - trunk.at) > 1));
  for (const trunk of bent) { trunk.first = Math.min(trunk.at, ...trunk.ends); trunk.last = Math.max(trunk.at, ...trunk.ends); }
  const inside = (at, trunk) => at > trunk.first - 5 && at < trunk.last + 5;
  // a가 앞, b가 뒤일 때 서로 지나가는 횟수. 한 줄로 겹쳐 보이는 것은 더 나쁘게 친다.
  const clash = (a, b) => (inside(b.at, a) ? 1 : 0) + a.ends.filter(end => inside(end, b)).length + (a.ends.some(end => Math.abs(end - b.at) < 4) ? 5 : 0);
  const total = list => list.reduce((sum, a, i) => sum + list.slice(i + 1).reduce((s, b) => s + clash(a, b), 0), 0);
  let list = [...bent].sort((a, b) => a.at - b.at), best = total(list);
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
    const before = list.slice(0, i).filter(other => other.first - 6 < trunk.last && other.last + 6 > trunk.first);
    trunk.lane = Math.max(-1, ...before.map(other => other.lane)) + 1;
    count = Math.max(count, trunk.lane + 1);
  }
  return count;
}

// 이어진 상자 한 무리. 줄이 놓이는 방향은 along, 줄 안의 방향은 at으로 계산하고 끝에서 x, y로 바꾼다.
function one(boxes, lines, rank, {width, vertical, gap, laneGap, least, most, room}) {
  const count = Math.max(...rank.values()) + 1;
  const items = new Map(boxes.map(box => [box.id, {box, size:vertical ? box.w : box.h, depth:vertical ? box.h : box.w, rank:rank.get(box.id), at:0}]));
  const layers = Array.from({length:count}, () => []);
  for (const item of items.values()) layers[item.rank].push(item);

  const ports = new Map();
  const port = (id, side, key, at) => {
    const name = JSON.stringify([id, side, key]);
    if (!ports.has(name)) ports.set(name, {item:items.get(id), side, at:at ?? items.get(id).size / 2, fixed:at !== undefined, far:[]});
    return ports.get(name);
  };
  const passes = new Map(), hopOf = new Map(), hops = [];
  for (const [i, line] of lines.entries()) {
    const {edge, back, left, right} = line;
    const ends = [[edge.fromKey ?? '', edge.fromAt], [edge.toKey ?? i, edge.toAt]];
    if (back) ends.reverse();
    line.start = port(left, 'out', ...ends[0]);
    line.end = port(right, 'in', ...ends[1]);
    // 줄을 건너뛰는 선은 사이 줄에 빈 자리를 얻어 상자 뒤로 지나가지 않는다. 한 자리에서 나간 선은 그 자리도 같이 쓴다.
    const stops = [line.start.item];
    for (let r = rank.get(left) + 1; r < rank.get(right); r++) {
      const key = [...ports.values()].indexOf(line.start) + '/' + r;
      if (!passes.has(key)) { const pass = {pass:true, size:2, rank:r, at:0}; passes.set(key, pass); layers[r].push(pass); }
      stops.push(passes.get(key));
    }
    stops.push(line.end.item);
    line.hops = stops.slice(1).map((b, k) => {
      const a = stops[k], start = k ? null : line.start, end = b.pass ? null : line.end;
      const key = [start ? 'p' + [...ports.values()].indexOf(start) : 'i' + [...passes.values()].indexOf(a), end ? 'p' + [...ports.values()].indexOf(end) : 'i' + [...passes.values()].indexOf(b)].join('>');
      if (!hopOf.has(key)) { const hop = {a, b, start, end, get portA() { return start ? start.at : 1; }, get portB() { return end ? end.at : 1; }}; hopOf.set(key, hop); hops.push(hop); }
      return hopOf.get(key);
    });
  }
  // 계산을 자주 하므로 자리를 값으로 굳힌 짧은 목록을 쓴다.
  const plain = () => hops.map(hop => ({a:hop.a, b:hop.b, portA:hop.portA, portB:hop.portB}));
  order(layers, plain(), gap, vertical ? width : Infinity);
  // 자리를 정하지 않은 선이 한 변에 여럿이면 고르게 벌린다.
  for (const item of items.values()) for (const side of ['out', 'in']) {
    const mine = [...ports.values()].filter(p => p.item === item && p.side === side && !p.fixed);
    const far = p => mean(hops.filter(hop => (side === 'out' ? hop.start : hop.end) === p).map(hop => side === 'out' ? hop.b.at + hop.portB : hop.a.at + hop.portA));
    const sorted = mine.map(p => [far(p), p]).sort((a, b) => a[0] - b[0]);
    sorted.forEach(([, p], i) => { p.at = item.size * (i + 1) / (sorted.length + 1); });
  }
  arrange(layers, plain(), gap);
  const all = layers.flat(), lift = Math.min(...all.map(item => item.at));
  for (const item of all) item.at = Math.round((item.at - lift) * 2) / 2;

  const gaps = Array.from({length:count - 1}, () => new Map());
  for (const hop of hops) {
    const trunks = gaps[hop.a.rank], key = hop.start ?? hop.a;
    if (!trunks.has(key)) trunks.set(key, {at:hop.a.at + hop.portA, ends:[]});
    hop.trunk = trunks.get(key);
    hop.trunk.ends.push(hop.b.at + hop.portB);
  }
  const counts = gaps.map(trunks => lanes([...trunks.values()]));
  const depth = layers.map(layer => Math.max(...layer.map(item => item.depth ?? 0)));
  const need = counts.map(n => Math.max(least, room * 2 + (n - 1) * laneGap));
  const spare = vertical || count < 2 ? 0 : Math.max(0, (width - [...depth, ...need].reduce((sum, value) => sum + value, 0)) / (count - 1));
  const along = [0];
  for (const [i, value] of need.entries()) along.push(Math.round(along[i] + depth[i] + Math.min(value + spare, Math.max(value, most))));

  const flip = ([a, b]) => vertical ? [b, a] : [a, b];
  const drawn = lines.map(({edge, back, hops}) => {
    const first = hops[0].a;
    const points = [[along[first.rank] + first.depth, first.at + hops[0].portA]];
    for (const hop of hops) {
      const from = hop.a.at + hop.portA, to = hop.b.at + hop.portB, r = hop.a.rank;
      if (hop.trunk.lane !== undefined) {
        const lane = Math.round((along[r] + depth[r] + along[r + 1]) / 2 + (hop.trunk.lane - (counts[r] - 1) / 2) * laneGap) + .5;
        points.push([lane, from], [lane, to]);
      }
      points.push([along[r + 1], to]);
    }
    return {edge, back, points:points.map(flip)};
  });
  const placed = [...items.values()].map(item => { const [x, y] = flip([along[item.rank], item.at]); return {...item.box, x, y}; });
  const across = Math.max(...all.map(item => item.at + item.size)), length = along.at(-1) + depth.at(-1);
  const [w, h] = flip([length, across]);
  return {w, h, boxes:placed, edges:drawn};
}

export function layoutGraph(boxes, edges, options) {
  const {width, apart = 36} = options;
  const parts = components(boxes, edges).map(ids => {
    const mine = boxes.filter(box => ids.has(box.id)), lines = directed(mine, edges.filter(edge => ids.has(edge.from) && edge.from !== edge.to));
    return one(mine, lines, ranks(mine, lines), options);
  });
  // 서로 안 이어진 무리는 옆에 자리가 있으면 옆에, 없으면 아래에 놓는다.
  let x = 0, y = 0, row = 0, right = 0;
  const placed = {boxes:[], edges:[]};
  for (const part of parts) {
    if (x && x + part.w > width) { x = 0; y += row + apart; row = 0; }
    for (const box of part.boxes) placed.boxes.push({...box, x:box.x + x, y:box.y + y});
    for (const edge of part.edges) placed.edges.push({...edge, points:edge.points.map(([px, py]) => [px + x, py + y])});
    right = Math.max(right, x + part.w);
    row = Math.max(row, part.h);
    x += part.w + apart;
  }
  return {width:Math.ceil(right), height:Math.ceil(y + row), ...placed};
}

// 가장 붐비는 줄에 상자가 몇 개, 지나가는 선이 몇 개 놓이는지. 자리를 다 정하기 전에 상자 폭을 고르는 데 쓴다.
export function crowding(boxes, edges) {
  return components(boxes, edges).flatMap(ids => {
    const mine = boxes.filter(box => ids.has(box.id)), lines = directed(mine, edges.filter(edge => ids.has(edge.from) && edge.from !== edge.to)), rank = ranks(mine, lines);
    return Array.from({length:Math.max(...rank.values()) + 1}, (_, r) => ({boxes:mine.filter(box => rank.get(box.id) === r).length,
      passes:mine.filter(box => rank.get(box.id) < r && lines.some(line => line.left === box.id && rank.get(line.right) > r)).length}));
  });
}

const n = value => Math.round(value * 10) / 10;

// 꺾이는 곳을 둥글린 선
export function roundedPath(points, radius = 6) {
  const path = points.filter((p, i) => !i || Math.abs(p[0] - points[i - 1][0]) + Math.abs(p[1] - points[i - 1][1]) > .5);
  let d = `M${n(path[0][0])},${n(path[0][1])}`;
  for (let i = 1; i < path.length - 1; i++) {
    const [before, corner, after] = [path[i - 1], path[i], path[i + 1]];
    const size = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
    const r = Math.min(radius, size(before, corner) / 2, size(corner, after) / 2);
    const toward = target => corner.map((value, k) => n(value + Math.sign(target[k] - value) * r));
    d += `L${toward(before)}Q${n(corner[0])},${n(corner[1])} ${toward(after)}`;
  }
  return d + `L${n(path.at(-1)[0])},${n(path.at(-1)[1])}`;
}
