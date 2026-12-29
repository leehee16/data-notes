// 글에 넣는 요소 중 구조(schema): 표와 칼럼 읽기, 칼럼 목록, 폭에 맞춘 ERD.
import { COMPACT_BELOW, layoutErd } from '../diagram/erd-layout.js';
import { layoutRows } from '../diagram/erd-rows.js';
import { esc, figure, foot, inline, more } from './block-text.js';
import { FEW, MANY } from './block-table.js';

// ---- 구조
//   표이름: 뜻
//   - 칼럼 종류 [pk] [unique] [null] [> 다른표.칼럼]: 뜻
export function readSchema(text) {
  const tables = [], links = [], bad = [];
  text.split('\n').forEach((line, i) => {
    if (!line.trim()) return;
    const column = /^\s*-\s*([^\s:]+)\s*([^:]*?)\s*(?::(?!:)\s*(.*))?$/.exec(line), name = /^\s*([^\s:-][^\s:]*)\s*(?::\s*(.*))?$/.exec(line);
    if (column && !tables.length) bad.push(`${i + 1}째 줄: 표 이름이 먼저 와야 해요.`);
    else if (column) {
      const to = />\s*(\S+)\.([^\s.]+)/.exec(column[2]), words = column[2].replace(/>\s*\S+/, '').trim().split(/\s+/), has = word => words.includes(word);
      tables.at(-1).columns.push({name:column[1], type:words.filter(word => !['pk', 'null', 'unique'].includes(word)).join(' '), pk:has('pk'), empty:has('null'), unique:has('unique'),
        to:to ? {table:to[1], column:to[2]} : null, note:column[3] ?? ''});
    } else if (name) tables.push({id:name[1], note:name[2] ?? '', columns:[]});
    else bad.push(`${i + 1}째 줄을 읽지 못했어요.`);
  });
  if (!tables.length) bad.push('표가 없어요.');
  for (const table of tables) {
    const at = table.id.lastIndexOf('.');
    table.schema = at > 0 ? table.id.slice(0, at) : '';
    table.name = table.id.slice(at + 1);
    table.key = table.columns.filter(column => column.pk).map(column => column.name);
    for (const {name, pk, unique, to} of table.columns) {
      if (!to) continue;
      const other = tables.find(item => item.id === to.table);
      if (!other) bad.push(`${table.id}.${name}: 가리키는 표 ${to.table}이(가) 없어요.`);
      else if (!other.columns.some(column => column.name === to.column)) bad.push(`${table.id}.${name}: ${to.table}에 ${to.column} 칼럼이 없어요.`);
      else links.push({from:table.id, to:to.table, fromColumns:[name], toColumns:[to.column], one:unique || (pk && table.key.length === 1)});
    }
  }
  return {tables, links, bad};
}
const tag = text => `<span class="blk-tag">${text}</span>`;
export const columnList = (columns, links = false) => `<ul class="blk-columns">${columns.map(column => {
  const note = [inline(column.note), links && column.to ? `→ <code>${esc(column.to.table)}.${esc(column.to.column)}</code>` : ''].filter(Boolean).join(' ');
  return `<li><span class="blk-column">${esc(column.name)}${column.pk ? tag('PK') : ''}${column.to ? tag('FK') : ''}${column.unique ? tag('하나뿐') : ''}</span>` +
    `<span class="blk-type">${esc(column.type)}${column.empty ? ' · 비어도 됨' : ''}</span>${note ? `<p>${note}</p>` : ''}</li>`;
}).join('')}</ul>`;

// 가리킴이 가장 길게 몇 표를 지나는지. 돌고 도는 곳에서는 멈춘다.
function chain(links) {
  const next = new Map(), seen = new Map();
  for (const {from, to} of links) if (from !== to) next.set(from, [...(next.get(from) ?? []), to]);
  const walk = id => {
    if (seen.has(id)) return seen.get(id);
    seen.set(id, 0);
    const value = 1 + Math.max(0, ...(next.get(id) ?? []).map(walk));
    seen.set(id, value);
    return value;
  };
  return Math.max(0, ...links.map(link => walk(link.from)));
}
// 폭에 들어가는 그림을 고른다: 옆으로 펼친 그림, 칸을 줄인 그림, 그래도 넘치면 한 줄에 하나씩. 옆으로 밀 일이 없다.
// 자리 계산이 무거워서, 넘칠 것이 뻔하거나 너무 얽힌 구조는 펼쳐 보지 않는다.
export function fitErd(tables, links, width) {
  const steps = chain(links), busy = links.length > 60;
  for (const [at, box, gap] of [[width, width < COMPACT_BELOW ? 92 : 168, width < COMPACT_BELOW ? 16 : 56], [COMPACT_BELOW - 1, 92, 16]]) {
    if (busy || at > width || steps * box + (steps - 1) * gap > width) continue;
    const plan = layoutErd(tables, links, at);
    if (plan.width <= width) return plan;
  }
  return layoutRows(tables, links, Math.min(width, 520));
}
// 폭에 맞춘 ERD. 서버는 휴대폰 폭으로 그려 두고, 화면에서 실제 폭으로 다시 그린다.
export function drawErd({tables, links}, width) {
  const plan = fitErd(tables, links, width), shown = new Set(plan.nodes.map(node => node.id));
  const button = (id, attributes, html) => `<button type="button" data-entity="${esc(id)}" ${attributes}>${html}</button>`;
  const nodes = plan.nodes.map(({id, table, x, y, w, h, lines, rows = [], note}) => button(id, `class="blk-node"${table.schema ? '' : ' data-alone'} style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"`,
    (table.schema ? `<span class="blk-node-place">${esc(table.schema)}</span>` : '') + lines.map(line => `<span class="blk-node-name">${esc(line)}</span>`).join('') +
    (note ? `<span class="blk-node-note" style="-webkit-line-clamp:${note}">${inline(table.note)}</span>` : '') +
    (rows.length ? `<span class="blk-node-rows">${rows.map(row => `<span class="blk-node-row"><span>${esc(row.name)}</span><span>${row.pk ? 'PK' : 'FK'}</span></span>`).join('')}</span>` : '')));
  const lonely = tables.filter(table => !shown.has(table.id));
  return (nodes.length ? `<div class="blk-board"${plan.compact ? ' data-compact' : ''}${plan.rows ? ' data-rows' : ''} style="width:${plan.width}px;height:${plan.height}px"><svg width="${plan.width}" height="${plan.height}" aria-hidden="true">` +
    plan.edges.map(edge => `<path d="${edge.d}"/>` + (edge.ends ? `<path d="${edge.ends}"/>` : '')).join('') + `</svg>${nodes.join('')}</div>` : '') +
    (lonely.length ? `<div class="blk-lonely">${lonely.map(table => button(table.id, 'class="blk-lonely-table"', `<b>${esc(table.id)}</b>${table.note ? `<span>${inline(table.note)}</span>` : ''}`)).join('')}</div>` : '');
}
export function schema(title, text) {
  const read = readSchema(text), {tables, bad} = read;
  if (tables.length !== 1) return {bad, html:tables.length ? figure('schema', title, text, `<div class="blk-erd">${drawErd(read, 320)}</div>`) : ''};
  const [{id, note, columns}] = tables, short = columns.length > MANY ? columns.slice(0, FEW) : columns;
  return {bad, html:figure('schema', title, text, `<p class="blk-entity"><b>${esc(id)}</b>${note ? ' ' + inline(note) : ''}</p>` + columnList(short) +
    foot(short.length < columns.length ? more('columns', `칼럼 ${columns.length}개 모두 보기`) : ''))};
}
