// 칼럼 찾기: 두 프로젝트의 구조에서 이름과 설명으로 칼럼과 테이블을 찾고, 테이블 사이를 잇는 길을 고른다.
// DOM을 쓰지 않고, 스키마 이름도 테이블 이름도 모른다(Postgres의 기본 스키마 public만 안다).

const keyOf = (project, id) => project + ':' + id;

// projects: [{key, tables, links, flow}] (flow는 flow-logic.js의 readFlow)
export function buildIndex(projects) {
  const index = {tables:new Map(), columns:[], links:new Map(), order:projects.map(({key}) => key)};
  for (const {key, tables, links, flow} of projects) {
    const byId = new Map(tables.map(table => [table.id, table])), old = oldNames(tables), rank = ranks(tables, flow);
    for (const table of tables) {
      if (old.has(table.id)) continue;
      const entry = {...table, project:key, rank:rank(table.schema)};
      entry.columns = table.columns.map(column => {
        const made = {...column, table:entry};
        if (!column.note && table.view) { const from = noteFrom(flow, byId, table.id, column.name); if (from) Object.assign(made, from); }
        return made;
      });
      index.tables.set(keyOf(key, table.id), entry);
      index.columns.push(...entry.columns);
    }
    const kept = links.filter(link => !old.has(link.from) && !old.has(link.to)).map(link => ({...link, one:link.one ?? isOne(byId.get(link.from), link.fromColumns)}));
    index.links.set(key, [...kept, ...viewLinks(tables.filter(table => !old.has(table.id)), kept)]);
  }
  return index;
}
export const tableOf = (index, project, id) => index.tables.get(keyOf(project, id));
export const columnOf = (index, project, id, name) => tableOf(index, project, id)?.columns.find(column => column.name === name);

const isOne = (table, columns) => Boolean(table?.key.length) && table.key.every(name => columns.includes(name));

// 이름을 바꾼 테이블을 옛 이름으로 다시 보여 주는 뷰. 같은 칼럼이 두 번 나오지 않게 뺀다.
function oldNames(tables) {
  const sets = tables.map(table => [table, new Set(table.columns.map(column => column.name))]);
  return new Set(tables.filter(view => view.view && view.schema === 'public'
    && sets.some(([table, names]) => table !== view && !(table.view && table.schema === 'public') && view.columns.every(column => names.has(column.name)))).map(view => view.id));
}

// 재료에서 결과로 이어진 스키마들은 결과 쪽일수록 앞에 보인다. 따로 떨어진 스키마는 그 뒤.
function ranks(tables, flow) {
  const home = new Map(tables.map(table => [table.id, table.schema])), next = new Map(), size = new Map();
  for (const {schema} of tables) size.set(schema, (size.get(schema) ?? 0) + 1);
  for (const [from, to] of flow.pairs) {
    const a = home.get(from), b = home.get(to);
    if (a && b && a !== b) next.set(a + ' ' + b, (next.get(a + ' ' + b) ?? 0) + 1);
  }
  const flows = (a, b) => next.get(a + ' ' + b) ?? 0;
  let main = [];
  for (const start of size.keys()) {
    const group = [start];
    for (const at of group) for (const other of size.keys()) if (!group.includes(other) && (flows(at, other) || flows(other, at))) group.push(other);
    const total = names => names.reduce((sum, name) => sum + size.get(name), 0);
    if (group.length > 1 && total(group) > total(main)) main = group;
  }
  // 받는 것이 주는 것보다 많을수록 결과다
  const score = name => { let into = 0, out = 0; for (const other of main) { into += flows(other, name); out += flows(name, other); } return (into - out) / (into + out || 1); };
  const sorted = [...main].sort((a, b) => score(a) - score(b));
  return schema => sorted.includes(schema) ? sorted.indexOf(schema) + 3 : schema === 'public' ? 0 : 1;
}

// 뷰의 칼럼에 설명이 없으면 흐름에서 가장 가까운 테이블의 같은 이름 칼럼 설명을 보인다. 재료 쪽이 먼저.
function noteFrom(flow, byId, id, name) {
  for (const way of [flow.back, flow.next]) {
    const seen = new Set([id]);
    for (let level = [id]; level.length;) {
      level = [...new Set(level.flatMap(at => [...(way.get(at) ?? [])]))].filter(at => !seen.has(at)).sort();
      for (const at of level) seen.add(at);
      for (const at of level) {
        const column = byId.get(at)?.columns.find(one => one.name === name && one.note);
        if (column) return {note:column.note, from:at};
      }
    }
  }
  return null;
}

// 뷰에는 외래 키가 없다. 다른 테이블이 외래 키로 가리키는 기본 키를 이름과 형식까지 똑같이 가진 뷰는 그 테이블에 잇는다.
function viewLinks(tables, links) {
  const byId = new Map(tables.map(table => [table.id, table])), sign = columns => [...columns].sort().join(' ');
  const pointed = [...new Set(links.map(link => link.to))].map(id => byId.get(id)).filter(table => table?.key.length);
  const foreign = new Set(links.map(link => link.from + ' ' + sign(link.fromColumns)));
  // 기본 키가 id처럼 흔한 이름 하나이거나, 같은 이름의 기본 키를 가진 테이블이 둘이면 어느 테이블의 것인지 모른다.
  const owners = pointed.filter(table => !foreign.has(table.id + ' ' + sign(table.key)) && !(table.key.length === 1 && ['id', 'key', 'name'].includes(table.key[0]))
    && pointed.filter(other => sign(other.key) === sign(table.key)).length === 1);
  const typeIn = (table, name) => table.columns.find(column => column.name === name)?.type;
  return tables.filter(table => table.view).flatMap(view => {
    const mine = owners.filter(table => table.key.every(name => typeIn(view, name) !== undefined && typeIn(view, name) === typeIn(table, name)));
    return mine.filter(table => !mine.some(other => other !== table && table.key.length < other.key.length && table.key.every(name => other.key.includes(name))))
      .map(table => ({from:view.id, to:table.id, fromColumns:table.key, toColumns:table.key, rule:true, one:false}));
  });
}

function hit(word, column) {
  const name = column.name.toLowerCase(), at = (column.note ?? '').toLowerCase().indexOf(word);
  return Math.max(name === word ? 12 : name.startsWith(word) ? 8 : name.includes(word) ? 6 : 0, at < 0 ? 0 : at === 0 ? 10 : at < 14 ? 7 : 4);
}
const onTable = (word, table) => table.name.toLowerCase().includes(word) || table.schema === word ? 4 : (table.note ?? '').toLowerCase().includes(word) ? 2 : 0;
const place = table => (table.view ? 0 : 2) + table.rank * .4;

// 낱말로 찾기. near: 쿼리에 든 테이블 {project, ids}. 그 테이블과 가까이 이어진 칼럼이 앞에 온다.
export function find(index, text, near = null) {
  const words = text.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return {columns:[], tables:[]};
  const bonus = new Map(near?.ids.map(id => [id, 7]));
  let at = near?.ids ?? [];
  for (const more of [4, 3, 1]) at = (index.links.get(near?.project) ?? []).flatMap(link => at.includes(link.from) ? [link.to] : at.includes(link.to) ? [link.from] : []).filter(id => !bonus.has(id) && Boolean(bonus.set(id, more)));
  const columns = [];
  for (const column of index.columns) {
    let sum = 0, own = false;
    for (const word of words) {
      const mine = hit(word, column), around = onTable(word, column.table);
      if (!mine && !around) { own = false; sum = -1; break; }
      if (mine) own = true;
      sum += Math.max(mine, around);
    }
    if (sum > 0 && own) columns.push([sum + place(column.table) - (column.from ? 1.5 : 0) + (near?.project === column.table.project ? bonus.get(column.table.id) ?? 0 : 0), column]);
  }
  const tables = [...index.tables.values()].filter(table => words.every(word => onTable(word, table)))
    .map(table => [words.reduce((sum, word) => sum + onTable(word, table), 0) + place(table), table]);
  const sorted = list => list.sort((a, b) => b[0] - a[0]).map(([, one]) => one);
  return {columns:sorted(columns), tables:sorted(tables)};
}

// 찾는 말이 없을 때: 프로젝트마다 결과 스키마부터 모두
export function everything(index) {
  const tables = [...index.tables.values()].sort((a, b) => index.order.indexOf(a.project) - index.order.indexOf(b.project) || b.rank - a.rank || a.schema.localeCompare(b.schema) || a.name.localeCompare(b.name));
  return {tables, columns:tables.flatMap(table => table.columns)};
}

// 쿼리에 든 테이블과 바로 이어진 테이블. many: 조인하면 줄이 늘 수 있다(뷰는 기본 키가 없어 모른다).
export function neighbors(index, project, ids) {
  const found = new Map();
  for (const link of index.links.get(project) ?? []) {
    if (ids.includes(link.from) === ids.includes(link.to)) continue;
    const id = ids.includes(link.from) ? link.to : link.from, table = tableOf(index, project, id);
    if (table && !found.has(id)) found.set(id, {table, many:id === link.from && !link.one && !table.view});
  }
  return [...found.values()];
}

// 테이블들을 잇는 길. 줄이 늘어나지 않는 이어짐을 먼저 고른다. steps: [{to, from, link}], apart: 길이 없는 것
export function joinPath(index, project, ids) {
  const links = index.links.get(project) ?? [];
  const near = id => links.flatMap(link => link.from === id ? [[link.to, link]] : link.to === id ? [[link.from, link]] : []);
  const cost = (to, link) => {
    const table = tableOf(index, project, to), asked = ids.includes(to);
    return 1 + (link.one || link.to === to ? 0 : .5) + (asked ? 0 : (table.view ? 1 : 0) + (table.rank < 2 ? 2 : 0));
  };
  const tree = [ids[0]], steps = [], left = new Set(ids.slice(1)), apart = [];
  while (left.size) {
    const best = new Map(tree.map(id => [id, 0])), prev = new Map(), open = new Set(tree);
    let goal = null;
    while (open.size) {
      const at = [...open].sort((a, b) => best.get(a) - best.get(b))[0];
      open.delete(at);
      if (left.has(at)) { goal = at; break; }
      for (const [to, link] of near(at)) {
        const sum = best.get(at) + cost(to, link);
        if (sum < (best.get(to) ?? Infinity)) { best.set(to, sum); prev.set(to, [at, link]); open.add(to); }
      }
    }
    if (!goal) { apart.push(...left); break; }
    const way = [];
    for (let at = goal; prev.has(at); at = prev.get(at)[0]) way.unshift([at, ...prev.get(at)]);
    for (const [to, from, link] of way) if (!tree.includes(to)) { tree.push(to); steps.push({to, from, link}); left.delete(to); }
  }
  return {steps, apart};
}

// 설명에 적힌 값의 뜻: 'durable = 내구재, consumable = 소모품' → [['durable', '내구재'], …]
export const meanings = note => [...(note ?? '').matchAll(/(?:^|[\s,(.])([a-z][a-z_]{2,})\s*=\s*([^,.]+)/g)].map(match => [match[1], match[2].trim()]).filter(([, meaning]) => /[가-힣]/.test(meaning));
