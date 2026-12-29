// 스키마 하나를 떼어 보는 계산. DOM을 쓰지 않고, 스키마 이름도 표 이름도 모른다.
import {COMPACT_BELOW, layoutErd, linkedTables} from '../../shared/diagram/erd-layout.js';
import {layoutRows} from '../../shared/diagram/erd-rows.js';

// 스키마를 고르는 차례: 재료가 앞, 결과가 뒤. 서로 상관없는 무리는 표가 많은 쪽부터.
export function schemaOrder(tables, flow) {
  const size = new Map();
  for (const {schema} of tables) size.set(schema, (size.get(schema) ?? 0) + 1);
  const home = new Map(tables.map(table => [table.id, table.schema]));
  const count = new Map(), key = (a, b) => a + '.' + b;
  for (const [from, to] of flow.pairs) {
    const a = home.get(from), b = home.get(to);
    if (a && b && a !== b) count.set(key(a, b), (count.get(key(a, b)) ?? 0) + 1);
  }
  const flows = (a, b) => count.get(key(a, b)) ?? 0;
  const bySize = names => names.sort((a, b) => size.get(b) - size.get(a) || a.localeCompare(b));
  const groups = [];
  for (const name of bySize([...size.keys()])) {
    if (groups.some(group => group.includes(name))) continue;
    const group = [name];
    for (const at of group) for (const other of size.keys()) if (!group.includes(other) && (flows(at, other) || flows(other, at))) group.push(other);
    groups.push(group);
  }
  const total = group => group.reduce((sum, name) => sum + size.get(name), 0);
  return groups.sort((a, b) => total(b) - total(a)).flatMap(group => {
    const left = bySize(group), sorted = [];
    // 서로 오가면 더 많이 흐르는 쪽을 따른다.
    while (left.length) {
      const at = left.findIndex(name => !left.some(other => flows(other, name) > flows(name, other)));
      sorted.push(...left.splice(Math.max(0, at), 1));
    }
    return sorted;
  });
}

// 스키마 하나의 이어짐: 그 스키마의 표에서 나가거나 들어오는 것. 다른 스키마의 표는 이름만 남긴다.
export function scopeLinks({tables, links}, schema) {
  const own = new Set(tables.filter(table => table.schema === schema).map(table => table.id));
  const near = links.filter(link => own.has(link.from) || own.has(link.to));
  return {links:near, tables:linkedTables(tables, near).map(table => own.has(table.id) ? table : {...table, other:true, key:[], columns:[]})};
}

// 폭에 맞는 ERD: 보통 → 칸을 좁힌 것 → 한 줄에 하나씩
export function planErd({tables, links}, width) {
  const room = links.some(link => link.from === link.to) ? 14 : 2; // 자기를 가리키는 선은 칸 오른쪽으로 돌아 나온다
  for (const tight of width < COMPACT_BELOW ? [false] : [false, true]) {
    const plan = layoutErd(tables, links, width - room, {tight});
    if (plan.width <= width) return plan;
  }
  const plan = layoutRows(tables.map(table => ({...table, schema:table.other ? table.schema : '', note:''})), links, Math.min(width, 520));
  return {...plan, compact:false, nodes:plan.nodes.map(node => ({...node, rows:[]})),
    edges:plan.edges.map(edge => ({...edge, link:{from:edge.from, to:edge.to, rule:links.filter(link => link.from === edge.from && link.to === edge.to).every(link => link.rule)}}))};
}
