// 흐름 그림: 재료가 위, 결과가 아래. 폭에 들어가면 위에서 아래로 퍼지는 그림, 안 들어가면 한 줄에 하나씩 놓고 왼쪽에 화살표가 지나간다.
import {crowding, layoutGraph, roundedPath} from './graph-layout.js';
import {COMPACT_BELOW, nameLines} from './erd-layout.js';

const LETTER = 7.6, PAD = 4, SPACE = 4; // PAD·SPACE: 묶음 상자의 안쪽 여백과 칸 사이
const BOX = 132, BOX_LEAST = 100, GAP = 10, LANE = 7, ROW_GAP = 12;
const n = value => Math.round(value * 10) / 10;
// 한글은 고정폭 글자 한 칸보다 넓다.
const size = letter => /[ᄀ-ᇿ㄰-㆏가-힣]/.test(letter) ? 1.65 : 1;

function boxOf({id, names}, tables, w, oneLine) {
  const many = names.length > 1, inner = w - (many ? PAD * 2 : 0);
  let y = many ? PAD : 0;
  const cells = names.map(name => {
    const table = tables.get(name);
    const lines = oneLine ? [table?.name ?? name] : nameLines(table?.name ?? name, (inner - 10) / LETTER, size);
    const h = table ? 28 + lines.length * 16 : Math.max(36, 18 + lines.length * 16); // schema.css의 줄 높이·여백과 맞춘다
    const cell = {id:name, table, lines, x:many ? PAD : 0, y, w:inner, h};
    y += h + SPACE;
    return cell;
  });
  return {id, names, cells, group:many, w, h:y - SPACE + (many ? PAD : 0)};
}

const head = ([x, y], down) => down ? `M${n(x - 4)},${n(y - 7)}L${n(x)},${n(y)}L${n(x + 4)},${n(y - 7)}Z` : `M${n(x - 7)},${n(y - 4)}L${n(x)},${n(y)}L${n(x - 7)},${n(y + 4)}Z`;

// 재료가 늘 위에 오는 차례 가운데, 화살표가 짧은 것
export function rowOrder(boxes, arrows) {
  const list = [], left = [...boxes];
  while (left.length) {
    const at = left.findIndex(box => !arrows.some(arrow => arrow.to === box.id && left.some(other => other.id === arrow.from)));
    list.push(...left.splice(Math.max(0, at), 1));
  }
  const total = () => {
    const place = new Map(list.map((box, i) => [box.id, i]));
    return list.reduce((sum, box) => sum + Math.max(0, ...arrows.filter(arrow => arrow.from === box.id).map(arrow => place.get(arrow.to) - place.get(box.id))), 0);
  };
  let best = total();
  for (let round = 0, better = true; better && round < 20; round++) {
    better = false;
    for (const box of [...list]) {
      const start = list.indexOf(box);
      const above = Math.max(-1, ...arrows.filter(arrow => arrow.to === box.id).map(arrow => list.findIndex(other => other.id === arrow.from)));
      const below = Math.min(list.length, ...arrows.filter(arrow => arrow.from === box.id).map(arrow => list.findIndex(other => other.id === arrow.to)));
      let at = start;
      const move = to => { list.splice(list.indexOf(box), 1); list.splice(to, 0, box); };
      for (let to = above + 1; to < below; to++) {
        move(to);
        const now = total();
        if (now < best) { best = now; at = to; better = true; }
      }
      move(at);
    }
  }
  return list;
}

function narrow(boxes, arrows, tables, width) {
  const rows = rowOrder(boxes, arrows), place = new Map(rows.map((box, i) => [box.id, i]));
  // 상자마다 왼쪽에 세로줄 하나. 안 겹치는 것끼리는 같은 자리를 쓰고, 긴 줄이 바깥에 온다.
  const trunks = rows.map(box => ({id:box.id, from:place.get(box.id), to:Math.max(-1, ...arrows.filter(arrow => arrow.from === box.id).map(arrow => place.get(arrow.to)))})).filter(trunk => trunk.to >= 0);
  const lanes = [];
  for (const trunk of [...trunks].sort((a, b) => (a.to - a.from) - (b.to - b.from))) {
    let lane = lanes.findIndex(list => list.every(other => other.to < trunk.from || other.from > trunk.to));
    if (lane < 0) lane = lanes.push([]) - 1;
    lanes[lane].push(trunk);
    trunk.lane = lane;
  }
  const x = lanes.length * LANE + 16;
  let y = 0;
  const placed = new Map(rows.map(row => {
    const box = {...boxOf(row, tables, width - x, true), x, y};
    y += box.h + ROW_GAP;
    return [row.id, box];
  }));
  const laneOf = new Map(trunks.map(trunk => [trunk.id, x - 14 - trunk.lane * LANE - .5]));
  const edges = arrows.map(arrow => {
    const from = placed.get(arrow.from), to = placed.get(arrow.to), lane = laneOf.get(arrow.from);
    const incoming = arrows.some(other => other.to === arrow.from), outgoing = arrows.some(other => other.from === arrow.to);
    const start = from.y + from.h * (incoming ? .72 : .5), end = to.y + to.h * (outgoing ? .28 : .5);
    const points = [[x, start], [lane, start], [lane, end], [x, end]];
    return {...arrow, points, d:roundedPath([...points.slice(0, 3), [x - 5, end]]), head:head([x, end], false)};
  });
  return {width, height:y - ROW_GAP, boxes:[...placed.values()], edges};
}

export function layoutFlow({boxes, arrows}, tables, width) {
  const byId = new Map(tables.map(table => [table.id, table]));
  if (!boxes.length) return {width:0, height:0, compact:false, boxes:[], edges:[]};
  // 붐비는 줄이 폭에 들어가게 칸을 좁힌다. 너무 좁아지면 한 줄에 하나씩 놓는다.
  const w = Math.min(BOX, ...crowding(boxes, arrows).map(({boxes, passes}) => Math.floor((width + GAP - passes * (GAP + 2)) / boxes) - GAP));
  let plan = null;
  for (const size of width < COMPACT_BELOW || w < BOX_LEAST ? [] : new Set([w, Math.max(BOX_LEAST, w - 24)])) {
    if (!(plan?.width <= width)) plan = layoutGraph(boxes.map(box => boxOf(box, byId, size, false)), arrows, {width, vertical:true, gap:GAP, laneGap:8, least:30, most:30, room:14});
  }
  if (!plan || plan.width > width) return {compact:true, ...narrow(boxes, arrows, byId, Math.min(width, 480))};
  return {...plan, compact:false, edges:plan.edges.map(({edge, points}) => {
    const [x, y] = points.at(-1);
    return {...edge, points, d:roundedPath([...points.slice(0, -1), [x, y - 5]]), head:head([x, y], true)};
  })};
}
