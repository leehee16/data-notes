// 표가 무엇으로 만들어지고 어디에 쓰이는지(흐름). DOM을 쓰지 않고, 표 이름도 모른다.
//   flows: [[재료, 결과]]. 이름은 '스키마.이름'이면 DB 안의 것이고, 스키마가 없으면 DB 바깥(원천이나 화면)이다.
// 보여 주는 표도 바깥도 아닌 것(함수, 저장소, 다른 스키마)은 지나가는 길이라, 건너뛰고 앞뒤를 바로 잇는다.

const inside = name => /^\w+\./.test(name);

function table(pairs) {
  const next = new Map(), back = new Map();
  const add = (map, key, value) => { if (!map.has(key)) map.set(key, new Set()); map.get(key).add(value); };
  for (const [from, to] of pairs) if (from !== to) { add(next, from, to); add(back, to, from); }
  return {next, back};
}

// 거르는 것(skip)을 지나 닿는 첫 이름들
function beyond(map, start, skip) {
  const found = new Set(), seen = new Set([start]), queue = [...(map.get(start) ?? [])];
  for (const name of queue) {
    if (seen.has(name)) continue;
    seen.add(name);
    if (skip(name)) queue.push(...(map.get(name) ?? [])); else found.add(name);
  }
  return found;
}

function contract(pairs, skip) {
  const {next} = table(pairs);
  return [...next.keys()].filter(name => !skip(name)).flatMap(from => [...beyond(next, from, skip)].map(to => [from, to]));
}

export function readFlow(tables, flows) {
  const shown = new Map(tables.map(table => [table.id, table]));
  const all = contract(flows, name => inside(name) && !shown.has(name));
  // 바깥끼리만 이어진 것은 이 화면의 표와 상관이 없다.
  const pairs = all.filter(([from, to]) => shown.has(from) || shown.has(to));
  const {next, back} = table(pairs);
  // 그림에는 표만 놓는다. 다른 표로 넘어가는 중간 뷰는 길로 보고, 아무 데도 넘기지 않는 뷰는 결과라 남긴다.
  const between = name => Boolean(shown.get(name)?.view) && next.has(name) && back.has(name);
  return {next, back, pairs, between, drawn:contract(pairs, between), isTable:name => shown.has(name)};
}

// 스키마 하나의 흐름: 그 스키마의 표와, 바로 앞뒤에 이어진 다른 스키마의 표와 바깥까지.
export function scopeFlow(flow, tables, schema) {
  const own = new Map(tables.filter(table => table.schema === schema).map(table => [table.id, table]));
  // 뷰만 있는 스키마에서는 뷰가 곧 내용이라 길로 보지 않는다.
  const views = [...own.values()].every(table => table.view);
  const drawn = views ? contract(flow.pairs, name => flow.between(name) && !own.has(name)) : flow.drawn;
  return {...flow, drawn:drawn.filter(([from, to]) => own.has(from) || own.has(to)), kind:name => own.has(name) ? 'own' : flow.isTable(name) ? 'other' : 'outside'};
}

function reach(map, start) {
  const seen = new Set(), queue = [...(map.get(start) ?? [])];
  for (const name of queue) if (!seen.has(name)) { seen.add(name); queue.push(...(map.get(name) ?? [])); }
  seen.delete(start);
  return seen;
}

// 고른 것의 앞(재료의 재료까지)과 뒤(쓰는 곳의 쓰는 곳까지)
export const upstream = (flow, name) => reach(flow.back, name);
export const downstream = (flow, name) => reach(flow.next, name);

// 고른 표 하나의 흐름을 원천부터 차례로: [{label, names, self?}]. 바로 앞뒤는 뷰도 그대로 보이고, 더 먼 곳의 중간 뷰는 뺀다.
export function flowSteps(flow, name) {
  const made = [...(flow.back.get(name) ?? [])], used = [...(flow.next.get(name) ?? [])];
  if (!made.length && !used.length) return [];
  const far = (names, near) => [...names].filter(other => !near.includes(other) && !flow.between(other));
  const before = far(upstream(flow, name), made), after = far(downstream(flow, name), used).filter(other => !before.includes(other) && !made.includes(other));
  const outside = before.filter(other => !flow.isTable(other) && !flow.back.has(other));
  return [
    {label:'원천', names:outside},
    {label:'거치는 테이블', names:before.filter(other => !outside.includes(other))},
    {label:'재료', names:made},
    {label:'', names:[name], self:true},
    {label:'쓰는 곳', names:used},
    {label:'그다음', names:after},
  ].filter(step => step.names.length);
}

// 그림에 놓을 상자와 화살표. 서로가 서로의 재료인 표는 한 상자에 묶고, 들어오고 나가는 곳이 똑같은 것도 묶는다.
// 돌아가는 길이 있으면 바로 가는 선은 뺀다(재료의 재료를 직접도 읽는 경우라 길로 이미 보인다).
export function flowGraph(flow, order = () => 0) {
  const {next} = table(flow.drawn);
  const names = [...new Set(flow.drawn.flat())];
  const after = new Map(names.map(name => [name, reach(next, name)]));
  const both = (a, b) => after.get(a).has(b) && after.get(b).has(a);
  let groups = [];
  for (const name of names) {
    const group = groups.find(group => both(group[0], name));
    if (group) group.push(name); else groups.push([name]);
  }
  const link = (a, b) => a !== b && a.some(from => b.some(to => next.get(from)?.has(to)));
  const further = (a, b) => a !== b && after.get(a[0]).has(b[0]);
  const lines = groups.flatMap(a => groups.filter(b => link(a, b) && !groups.some(c => c !== a && c !== b && further(a, c) && further(c, b))).map(b => [a, b]));
  const sameEnds = new Map();
  for (const group of groups) {
    const key = JSON.stringify([lines.filter(line => line[1] === group).map(line => groups.indexOf(line[0])), lines.filter(line => line[0] === group).map(line => groups.indexOf(line[1])), [...new Set(group.map(flow.kind ?? flow.isTable))]]);
    if (!sameEnds.has(key)) sameEnds.set(key, []);
    sameEnds.get(key).push(group);
  }
  const boxOf = new Map(), boxes = [];
  for (const merged of sameEnds.values()) {
    const box = {id:'box' + boxes.length, names:merged.flat().sort((a, b) => order(a) - order(b))};
    boxes.push(box);
    for (const group of merged) boxOf.set(group, box);
  }
  const seen = new Set(), arrows = [];
  for (const [a, b] of lines) {
    const from = boxOf.get(a), to = boxOf.get(b), key = from.id + to.id;
    if (!seen.has(key)) { seen.add(key); arrows.push({from:from.id, to:to.id}); }
  }
  return {boxes, arrows};
}
