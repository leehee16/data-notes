// 글에 넣는 요소: 본문 글자 → HTML. DOM을 쓰지 않아 편집 미리보기·글 읽기(브라우저)와 공개 글(서버)이 같이 쓴다.
// 어떤 데이터인지는 모르고 열·줄·종류만 본다. 모양은 app/design/blocks.css, 누르는 동작은 blocks-view.js.
//   ```종류 제목          종류: key·note·warn(콜아웃), schema·query(DB), data(DB에서 읽은 값), table·chart·number(데이터), math(수식), image(이미지)
//   내용
//   ```
// 이미 공개한 글도 글자로 저장돼 있다. 문법은 더하기만 하고 뜻을 바꾸지 않는다.
import { COMPACT_BELOW, layoutErd } from '../schema/erd-layout.js';
import { layoutRows } from './erd-rows.js';
import { linkPattern } from './post-link.js';

export const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
// 칸과 제목에 쓰는 짧은 글: 코드, 굵게, 링크, 글 링크만
export const inline = value => esc(value).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*(\S|\S[^*]*\S)\*\*/g, '<b>$1</b>')
  .replace(/\[([^\][]+)\]\((https?:[^()\s]+)\)/g, '<a href="$2">$1</a>').replace(linkPattern('g'), '<a data-post="$1">$2</a>');
const NULL = '<span class="blk-null">null</span>';

// ---- 표 읽기. null은 값이 없는 칸, 빈칸은 빈 글자다.
const cut = line => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(cell => cell.trim().replaceAll('\\|', '|'));
const NUMBER = /^[-+−]?[₩$€]?\d[\d,]*(\.\d+)?\s?([^\d\s.:~/-][^\d\s]{0,3})?$/;
const DATE = /^(\d{4}([-./]\d{1,2}){0,2}|\d{1,2}(월|시|주|일|년)|\d{1,2}:\d{2})$/;
const RULE = /^[\s|:-]*-[\s|:-]*$/;
export const strong = cell => /^\*\*([^*]+)\*\*$/.exec(cell ?? '')?.[1];
export const numberOf = value => value === null || !NUMBER.test(value) ? null : Number(value.replace('−', '-').replace(/[^\d.-]/g, ''));

export function readTable(text) {
  const bad = [], lines = text.split('\n').filter(line => line.trim());
  if (!lines.length) return {cols:[], rows:[], bad:['내용이 비어 있어요.']};
  const head = cut(lines.shift());
  const align = lines[0] && RULE.test(lines[0]) ? cut(lines.shift()).map(cell => /^:-+:$/.test(cell) ? 'center' : /-:$/.test(cell) ? 'end' : '') : [];
  const rows = lines.map((line, i) => {
    const cells = cut(line);
    if (cells.length !== head.length) bad.push(`${i + 1}째 줄의 칸이 ${cells.length}개예요. 제목 줄은 ${head.length}개예요.`);
    const row = head.map((_, k) => k < cells.length && !/^null$/i.test(cells[k]) ? cells[k] : null);
    row.strong = Boolean(strong(row[0]));
    return row;
  });
  const plain = value => strong(value) ?? value;
  const cols = head.map((name, k) => {
    const values = rows.map(row => row[k]).filter(value => value !== null && value !== '').map(plain);
    return {name:plain(name), strong:Boolean(strong(name)), align:align[k] ?? '', size:Math.max(0, ...values.map(value => value.length)),
      kind:!values.length ? 'text' : values.every(value => DATE.test(value)) ? 'date' : values.every(value => NUMBER.test(value)) ? 'number' : 'text'};
  });
  return {cols, rows, bad};
}

// ---- 표 그리기
const FEW = 8, MANY = 10; // 열 줄까지는 다 보이고, 넘으면 여덟 줄만
const count = n => n.toLocaleString('ko-KR') + '줄';
const wide = text => [...text.replaceAll('**', '')].reduce((sum, letter) => sum + (letter < '\u0100' ? .6 : 1), 0); // 글자 폭 어림(em)
const tone = (col, k) => col.kind === 'number' && k ? 'num' : col.kind !== 'text' ? 'fix' : col.size > 14 ? 'long' : 'word';
const more = (what, label) => `<button class="button button-small" type="button" data-open="${what}">${label}</button>`;
const foot = buttons => buttons ? `<div class="blk-foot">${buttons}</div>` : '';

export function grid(table, rows = table.rows) {
  const at = (col, k) => `class="blk-${tone(col, k)}"` + (col.align ? ` style="text-align:${col.align}"` : '');
  const first = table.cols[0] ? Math.min(12, Math.max(...[table.cols[0].name, ...table.rows.map(row => row[0] ?? '')].map(wide)) + .5).toFixed(1) : 0;
  return `<div class="blk-scroll" tabindex="-1"${table.cols.length > 3 ? ' data-wide' : ''}><table class="blk-table" style="--blk-first:${first}em"><thead><tr>` +
    table.cols.map((col, k) => `<th scope="col" ${at(col, k)}>${inline(col.name)}</th>`).join('') + '</tr></thead><tbody>' +
    rows.map(row => `<tr${row.strong ? ' data-strong' : ''}>${row.map((value, k) => `<td ${at(table.cols[k], k)}>${value === null ? NULL : `<span>${inline(value)}</span>`}</td>`).join('')}</tr>`).join('') +
    '</tbody></table></div>';
}
export const record = (table, row) => `<dl class="blk-record">${row.map((value, k) => `<div><dt>${inline(table.cols[k].name)}</dt><dd>${value === null ? NULL : inline(value)}</dd></div>`).join('')}</dl>`;

function tableBody(table, buttons = '') {
  const n = table.rows.length, short = n > MANY ? table.rows.slice(0, FEW) : table.rows;
  return (n === 1 && table.cols.length > 2 ? record(table, table.rows[0]) : grid(table, short)) + (n ? '' : '<p class="blk-none">나온 줄이 없어요.</p>') +
    foot(buttons + (short.length < n ? more('table', count(n) + ' 모두 보기') : ''));
}

// 팝업은 이 상자에 함께 실린 본문 글자(data-text)를 다시 읽어 그린다. 그래서 서버가 그린 글에서도 똑같이 열린다.
const figure = (kind, title, text, html) => `<figure class="blk" data-blk="${kind}" data-title="${esc(title)}" data-text="${esc(text)}">` +
  (title ? `<figcaption>${inline(title)}</figcaption>` : '') + html + '</figure>\n';

// ---- 콜아웃
const icons = {note:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.1"/>', warn:'<path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17v.1"/>'};
const callout = (kind, word) => (title, text, md) => ({bad:text.trim() ? [] : ['내용이 비어 있어요.'],
  html:`<aside class="blk-call" data-call="${kind}">` + (kind === 'key' ? '' : '<p class="blk-call-title"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    `${icons[kind]}</svg><span>${inline(title || word)}</span></p>`) + `<div class="blk-call-text">${md(text)}</div></aside>\n`});

// ---- 쿼리: SQL, --- 한 줄, 결과 표. 결과가 있고 SQL이 열 줄을 넘으면 SQL은 팝업에 둔다.
const WORDS = /\b(with|recursive|select|distinct|from|join|left|right|inner|outer|full|cross|lateral|on|using|where|and|or|not|in|is|null|as|case|when|then|else|end|group|by|having|order|asc|desc|limit|offset|union|all|insert|into|values|update|set|delete|create|alter|add|constraint|table|view|index|primary|foreign|key|references|unique|check|default|returning|over|partition|window|filter|between|exists|like|interval|conflict|do|nothing|if)\b/gi;
export const paintSql = sql => '<pre class="blk-sql" tabindex="0">' + sql.split(/(--[^\n]*|'(?:[^']|'')*')/)
  .map((part, i) => i % 2 ? (part.startsWith('--') ? `<i>${esc(part)}</i>` : esc(part)) : esc(part).replace(WORDS, '<b>$1</b>')).join('') + '</pre>';
export function readQuery(text) {
  const lines = text.split('\n'), at = lines.findIndex(line => /^---+\s*$/.test(line));
  const sql = (at < 0 ? text : lines.slice(0, at).join('\n')).replace(/^\s*\n|\s+$/g, '');
  return {sql, lines:sql.split('\n').length, table:at < 0 ? null : readTable(lines.slice(at + 1).join('\n'))};
}
function query(title, text) {
  const {sql, lines, table} = readQuery(text), hidden = table && lines > MANY;
  return {bad:[...(sql ? [] : ['SQL이 비어 있어요.']), ...(table?.bad ?? [])],
    html:figure('query', title, text, (hidden || !sql ? '' : paintSql(sql)) + (table ? tableBody(table, hidden ? more('sql', `SQL ${lines}줄 보기`) : '') : ''))};
}

// ---- 데이터: 쿼리만 적고, 보이는 것은 그 결과다. 글 관리에서는 blocks-view.js가 실행한 결과를 넣고, 공개한 글에서는 공개할 때 저장한 결과(result)를 그린다.
// 글 맨 바깥에 혼자 한 문단으로 둔다. 공개본에서 쿼리를 빼는 일(blog.split_query)이 문단마다 이루어지기 때문이다.
export const isData = info => /^data(\s|$)/.test(info.trim());
// 문단 하나의 쿼리. 데이터 상자로 시작하지 않으면 null. DB의 blog.split_query와 같은 규칙이다.
export function dataQuery(content) {
  const lines = content.replaceAll('\r\n', '\n').trimEnd().split('\n'), mark = /^ {0,3}(`{3,}|~{3,})[ \t]*data(?:[ \t]|$)/.exec(lines[0])?.[1];
  if (!mark) return null;
  const end = lines.findIndex((line, i) => i && line.trim().length >= mark.length && [...line.trim()].every(letter => letter === mark[0]));
  if (end > 0 && end < lines.length - 1) return null; // 상자 밖에 다른 글이 붙어 있으면 보통 코드로 보인다
  return lines.slice(1, end < 0 ? undefined : end).join('\n').trim();
}
const cellText = value => value === null ? 'null' : String(value).replace(/\s*\n\s*/g, ' ').replaceAll('|', '\\|');
const tableText = ({columns, rows}) => [columns, columns.map(() => '---'), ...rows].map(row => `| ${row.map(cellText).join(' | ')} |`).join('\n');
export const dataTable = (title, result) => table(title, tableText(result)).html;
const data = (title, text, md, edit, images, tones, result) => {
  const sql = text.trim();
  if (result) return {html:dataTable(title, result), bad:[]};
  if (!edit) return {html:'', bad:[]};
  return sql ? {html:figure('data', title, sql, '<p class="blk-none">불러오는 중…</p>'), bad:[]} : {html:'', bad:['쿼리가 비어 있어요.']};
};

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
function schema(title, text) {
  const read = readSchema(text), {tables, bad} = read;
  if (tables.length !== 1) return {bad, html:tables.length ? figure('schema', title, text, `<div class="blk-erd">${drawErd(read, 320)}</div>`) : ''};
  const [{id, note, columns}] = tables, short = columns.length > MANY ? columns.slice(0, FEW) : columns;
  return {bad, html:figure('schema', title, text, `<p class="blk-entity"><b>${esc(id)}</b>${note ? ' ' + inline(note) : ''}</p>` + columnList(short) +
    foot(short.length < columns.length ? more('columns', `칼럼 ${columns.length}개 모두 보기`) : ''))};
}

// ---- 그래프: 표와 똑같이 적는다. 첫 열이 날짜나 시각이면 선, 아니면 막대. 굵은 열이나 줄이 강조된다.
// 표 위에 한 줄로 가로축을 정할 수 있다. x: number 첫 열의 숫자를 실제 거리대로 놓은 선 / x: log 같은 배수를 같은 거리로 놓은 선
export function readChart(text) {
  const lines = text.split('\n'), first = lines.findIndex(line => line.trim()), wanted = /^\s*x\s*:\s*([^|]*?)\s*$/i.exec(lines[first] ?? '')?.[1].toLowerCase();
  if (wanted === undefined) return {table:readTable(text), axis:null, bad:[]};
  const table = readTable(lines.slice(first + 1).join('\n')), values = table.rows.map(row => numberOf(strong(row[0]) ?? row[0])), bad = [];
  let axis = ['number', 'log'].includes(wanted) ? wanted : null;
  if (!axis) bad.push('x: 뒤에는 number나 log를 적어요.');
  else if (values.includes(null)) { axis = null; bad.push('가로축이 될 첫 열에 숫자가 아닌 칸이 있어요.'); }
  else if (axis === 'log' && values.some(value => value <= 0)) { axis = 'number'; bad.push('log에는 0보다 큰 숫자만 쓸 수 있어서 실제 거리대로 그렸어요.'); }
  if (axis && new Set(values).size < 2) axis = null;
  return {table, axis, bad};
}
// 이름이 둘 이상이면 앞의 두 이름에 색을 준다. table.tones(이름 → 1·2)가 있으면 글 전체에서 정한 색을 따른다.
export const seriesOf = table => table.cols.map((col, k) => ({...col, k})).filter(col => col.k && col.kind === 'number')
  .map((col, i, all) => ({...col, tone:all.length < 2 ? 0 : table.tones ? table.tones.get(col.name) ?? 0 : i < 2 ? i + 1 : 0}));
// 글에 있는 그래프들(본문 글자) → 이름마다의 색. 색은 둘뿐이고 먼저 나온 이름이 갖는다.
export function tonesOf(charts) {
  const tones = new Map();
  for (const text of charts) {
    const names = seriesOf(readChart(text).table).map(col => col.name);
    if (names.length > 1) for (const name of names) if (tones.size < 2 && !tones.has(name)) tones.set(name, tones.size + 1);
  }
  return tones;
}
// 그려 둔 HTML에서 그 이름을 찾아 감싼다. 글자는 그대로 두므로 코멘트 자리도 그대로다.
// 제목, 코드, 그래프, 링크, 버튼 안은 두고, 다른 낱말의 일부도 두되 뒤에 붙은 조사는 허용한다.
const JOSA = '(?:은|는|이|가|을|를|의|에|에서|에게|도|만|과|와|로|으로|부터|까지|보다|처럼|마다|이나|나|이다|다|였다|이었다|인|이라|라){0,2}';
const LEAVE = /^<(h[1-6]|code|pre|a|button|figcaption|svg)[\s>]|^<figure class="blk" data-blk="(?:chart|schema|math|image)"|^<span class="(?:tone|katex)/;
export function paintNames(html, tones) {
  const names = [...(tones?.keys() ?? [])].filter(name => name.length > 1).sort((a, b) => b.length - a.length);
  if (!names.length) return html;
  const find = new RegExp(`(?<![가-힣A-Za-z0-9])(${names.map(name => esc(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=${JOSA}(?![가-힣A-Za-z0-9]))`, 'g');
  const tone = new Map(names.map(name => [esc(name), tones.get(name)]));
  let leaving = null, deep = 0;
  return html.split(/(<[^>]*>)/).map((part, i) => {
    if (i % 2) {
      const name = /^<\/?([a-z0-9]+)/i.exec(part)?.[1];
      if (leaving) { if (name === leaving) deep += part[1] === '/' ? -1 : 1; if (!deep) leaving = null; }
      else if (LEAVE.test(part)) { leaving = name; deep = 1; }
      return part;
    }
    return leaving ? part : part.replace(find, found => `<span class="tone" data-tone="${tone.get(found)}">${found}</span>`);
  }).join('');
}
export const shade = (series, i) => {
  if (series[i].tone) return `var(--tone-${series[i].tone})`;
  const strongest = series.some(item => item.strong);
  if (strongest && series[i].strong) return 'var(--accent)';
  const place = strongest ? 1 + series.slice(0, i).filter(item => !item.strong).length : i;
  return `var(--blk-shade-${Math.min(4, place + 1)})`;
};
const key = (series, i) => `<i style="background:${shade(series, i)}"></i>`;

const nice = x => { const p = 10 ** Math.floor(Math.log10(x)), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };
const short = v => { const a = Math.abs(v); return a && a < 1e-5 ? v.toExponential(0) : a >= 1e8 ? +(v / 1e8).toFixed(1) + '억' : a >= 1e4 ? +(v / 1e4).toFixed(1) + '만' : (+v.toFixed(6)).toLocaleString('en-US'); };
export const day = value => { const [y, m = 1, d = 1] = value.split(/[-./]/).map(Number); return Date.UTC(y, m - 1, d); };
const LINE_HEIGHT = 220;

// 숫자 가로축: 값의 자리와 눈금. log는 열 배마다, 폭이 좁은 범위면 1·2·5에도 눈금을 둔다.
function numberAxis(values, texts, log, left, right) {
  const to = log ? Math.log10 : value => value, high = Math.max(...values), least = Math.min(...values), low = !log && least > 0 && least < high * .2 ? 0 : least;
  const x = value => left + (right - left) * (to(value) - to(low)) / (to(high) - to(low)), most = Math.max(2, Math.floor((right - left) / 64));
  let ticks = [];
  if (log) {
    const from = Math.floor(Math.log10(low)), until = Math.ceil(Math.log10(high)), tens = Array.from({length:until - from + 1}, (_, i) => from + i);
    const inside = list => list.filter(value => value >= low * .999 && value <= high * 1.001);
    ticks = inside(tens.map(power => Number('1e' + power)));
    if (ticks.length < 3) ticks = inside(tens.flatMap(power => [1, 2, 5].map(part => Number(part + 'e' + power))));
    if (ticks.length > most) ticks = ticks.filter((_, i) => i % Math.ceil(ticks.length / most) === 0);
    if (ticks.length < 2) ticks = [low, high];
  } else {
    const step = nice((high - low) / most);
    for (let i = Math.ceil(low / step - 1e-9); i * step <= high + step * 1e-9; i++) ticks.push(i * step);
  }
  const same = read => { const all = new Set(texts.map(text => read.exec(text)?.[0].trim() ?? '')); return all.size === 1 ? [...all][0] : ''; };
  const before = same(/^[₩$€]/), after = same(/[^\d.,\s]+$/);
  return {x, ticks:ticks.map(value => ({at:x(value), text:before + short(value) + after}))};
}

// pick: 짚은 줄. 없으면 마지막 줄의 값을 위에 적는다. xs: 줄마다의 가로 자리(누른 곳에서 가장 가까운 줄을 찾는 데 쓴다)
export function drawLine(table, width, pick = null, axis = null) {
  const first = row => strong(row[0]) ?? row[0];
  const series = seriesOf(table), rows = axis ? [...table.rows].sort((a, b) => numberOf(first(a)) - numberOf(first(b))) : table.rows, last = rows.length - 1, top = 10, bottom = LINE_HEIGHT - 26;
  const name = i => strong(rows[i][0]) ?? rows[i][0] ?? 'null';
  const values = rows.map(row => series.map(({k}) => numberOf(strong(row[k]) ?? row[k])));
  const all = values.flat().filter(value => value !== null);
  let low = Math.min(...all), high = Math.max(...all);
  if (low > 0 && low < high * .6) low = 0;
  if (low === high) { low -= 1; high += 1; }
  const step = nice((high - low) / 3.2), ticks = [];
  low = Math.floor(low / step) * step;
  high = Math.ceil(high / step) * step;
  for (let value = low; value <= high + step / 1000; value += step) ticks.push(value);
  const left = Math.max(...ticks.map(tick => short(tick).length)) * 7.2 + 10, right = width - 8;
  const timed = rows.every(row => /^\d{4}[-./]\d/.test(strong(row[0]) ?? row[0] ?? '')), days = timed ? rows.map((_, i) => day(name(i))) : null;
  const spread = timed && days.every((value, i) => !i || value > days[i - 1]);
  const scale = axis ? numberAxis(rows.map(row => numberOf(first(row))), rows.map(first), axis === 'log', left, right) : null;
  const x = i => scale ? scale.x(numberOf(first(rows[i]))) : left + (right - left) * (spread ? (days[i] - days[0]) / (days[last] - days[0]) : i / last);
  const y = value => top + (bottom - top) * (1 - (value - low) / (high - low));
  const n = value => Math.round(value * 10) / 10;
  const path = s => { let pen = false; return values.map((row, i) => { if (row[s] === null) { pen = false; return ''; } const move = pen ? 'L' : 'M'; pen = true; return `${move}${n(x(i))},${n(y(row[s]))}`; }).join(''); };
  // 가운데 날짜는 양 끝 글자와 겹치지 않을 때만 적는다.
  const half = i => name(i).length * 3.8, middle = rows.reduce((best, _, i) => Math.abs(x(i) - (left + right) / 2) < Math.abs(x(best) - (left + right) / 2) ? i : best, 0);
  const fits = middle > 0 && middle < last && x(middle) - half(middle) > left + 2 * half(0) + 10 && x(middle) + half(middle) < right - 2 * half(last) - 10;
  const at = pick ?? last, alone = (i, s) => (i === 0 || values[i - 1][s] === null) && (i === last || values[i + 1][s] === null);
  const label = (i, px, anchor) => `<text x="${n(px)}" y="${LINE_HEIGHT - 6}" text-anchor="${anchor}">${esc(name(i))}</text>`;
  // 눈금 글자는 양 끝을 넘지 않게 당기고, 앞 글자와 겹치면 뺀다.
  const numbers = () => {
    let end = -Infinity;
    return scale.ticks.map(({at, text}) => {
      const half = [...text].reduce((sum, letter) => sum + (letter < 'Ā' ? 3.8 : 6), 0), center = Math.min(right + 8 - half, Math.max(half, at)), shown = center - half > end + 8;
      if (shown) end = center + half;
      return `<path class="blk-axis" data-zero d="M${n(at)},${bottom}v5"/>` + (shown ? `<text x="${n(center)}" y="${LINE_HEIGHT - 6}" text-anchor="middle">${esc(text)}</text>` : '');
    }).join('');
  };
  const order = series.map((_, s) => s).sort((a, b) => series[a].strong - series[b].strong || b - a);
  return {at, xs:rows.map((_, i) => x(i)),
    svg:ticks.map(tick => `<path class="blk-axis"${Math.abs(tick) < step / 1000 ? ' data-zero' : ''} d="M${n(left)},${n(y(tick))}H${n(right)}"/><text x="${n(left - 8)}" y="${n(y(tick) + 4)}" text-anchor="end">${short(tick)}</text>`).join('') +
      (scale ? numbers() : label(0, left, 'start') + (fits ? label(middle, x(middle), 'middle') : '') + label(last, right, 'end')) +
      (pick === null ? '' : `<path class="blk-cursor" d="M${n(x(at))},${top}V${bottom}"/>`) +
      order.map(s => `<path class="blk-line"${series[s].strong ? ' data-strong' : ''} style="stroke:${shade(series, s)}" d="${path(s)}"/>` +
        values.map((row, i) => row[s] !== null && (i === at || alone(i, s) || (scale && rows.length <= 24)) ? `<circle class="blk-dot" style="fill:${shade(series, s)}" cx="${n(x(i))}" cy="${n(y(row[s]))}" r="${i === at || alone(i, s) ? 4.5 : 3.5}"/>` : '').join('')).join(''),
    read:`<span>${scale ? inline(table.cols[0].name) + ' ' : ''}${esc(name(at))}</span>` + series.map((item, s) => `<span>${key(series, s)}${inline(item.name)} <b>${rows[at][item.k] === null ? 'null' : inline(strong(rows[at][item.k]) ?? rows[at][item.k])}</b></span>`).join('')};
}

function bars(table, series) {
  const rows = table.rows.length > 14 ? table.rows.slice(0, 12) : table.rows, read = value => strong(value) ?? value;
  const values = rows.flatMap(row => series.map(({k}) => numberOf(read(row[k])) ?? 0)), high = Math.max(0, ...values), low = Math.min(0, ...values), scale = 70 / (high - low || 1); // 나머지 30%는 값 글자 자리
  const label = Math.min(9, Math.max(2.5, ...rows.map(row => [...(read(row[0]) ?? 'null')].length * .98)));
  const bar = (row, item, s) => {
    const text = read(row[item.k]), value = numberOf(text);
    if (value === null) return `<div class="blk-bar"><span style="padding-inline-start:calc(${-low * scale}% + .3rem)">${NULL}</span></div>`;
    return `<div class="blk-bar"${value < 0 ? ' data-minus' : ''}>${low < 0 ? `<s style="left:${-low * scale}%"></s>` : ''}<i style="margin-inline-start:${(Math.min(0, value) - low) * scale}%;width:${value ? `max(2px, ${Math.abs(value) * scale}%)` : 0}${series.length > 1 ? `;background:${shade(series, s)}` : ''}"></i><span>${inline(text)}</span></div>`;
  };
  return (series.length > 1 ? `<div class="blk-read">${series.map((item, s) => `<span>${key(series, s)}${inline(item.name)}</span>`).join('')}</div>` : '') +
    `<div class="blk-bars"${rows.some(row => row.strong) ? ' data-strong' : ''} style="--blk-label:min(${label.toFixed(1)}rem, 36%)">` +
    rows.map(row => `<div class="blk-bar-row"${row.strong ? ' data-strong' : ''}><span>${row[0] === null ? NULL : inline(read(row[0]))}</span><div>${series.map((item, s) => bar(row, item, s)).join('')}</div></div>`).join('') + '</div>' +
    foot(rows.length < table.rows.length ? more('table', count(table.rows.length) + ' 모두 보기') : '');
}
function chart(title, text, md, edit, images, tones) {
  const {table, axis, bad} = readChart(text);
  table.tones = tones;
  const series = seriesOf(table);
  table.bad.push(...bad);
  if (!series.length || !table.rows.length) return {html:figure('table', title, text, tableBody(table)), bad:[...table.bad, ...(table.rows.length ? ['숫자 열이 없어서 표로 그렸어요.'] : [])]};
  if (!axis && (table.cols[0].kind !== 'date' || table.rows.length < 2)) return {html:figure('chart', title, text, bars(table, series)), bad:table.bad};
  const {svg, read} = drawLine(table, 640, null, axis);
  return {bad:table.bad, html:figure('chart', title, text, `<div class="blk-read"${tones ? ` data-tones="${esc(JSON.stringify([...tones]))}"` : ''}>${read}</div><svg class="blk-plot" viewBox="0 0 640 ${LINE_HEIGHT}" tabindex="0" role="img" aria-label="${esc(title || series.map(item => item.name).join(', '))}">${svg}</svg>` +
    (axis ? `<p class="blk-scale">가로축: ${inline(table.cols[0].name)}${axis === 'log' ? ' · 로그 눈금이라 같은 거리가 같은 배수예요' : ''}</p>` : '') + foot(more('table', '표로 보기')))};
}

// ---- 숫자: 한 줄에 값 | 이름 | 덧붙일 말
function number(title, text) {
  const rows = text.split('\n').filter(line => line.trim()).map(cut);
  return {bad:rows.length ? [] : ['내용이 비어 있어요.'], html:figure('number', title, text, `<div class="blk-numbers"${rows.length === 1 ? ' data-one' : ''}>` +
    rows.map(([value, name, extra]) => `<div><strong>${inline(value)}</strong>${name ? `<span>${inline(name)}</span>` : ''}${extra ? `<small>${inline(extra)}</small>` : ''}</div>`).join('') + '</div>')};
}

// ---- 수식: LaTeX로 적는다. 빈 줄로 나누면 식 여러 개. 한글과 %는 그대로 써도 된다.
// 그리는 코드(KaTeX)는 무거워서 수식이 있는 글에서만 부르는 쪽이 불러와 useTex로 넘긴다. 그 전이나 잘못 적은 식은 적은 글자 그대로 보인다.
let tex = null;
export const useTex = renderer => { tex = renderer; };
export const hasMath = text => /^ {0,3}```math(\s|$)/m.test(text);
const HANGUL = /[ㄱ-ㅎㅏ-ㅣ가-힣]+(?: +[ㄱ-ㅎㅏ-ㅣ가-힣]+)*/g;
export const plainWords = text => text.split(/(\\(?:text[a-z]*|mathrm|mbox|operatorname\*?|tag\*?)\s*\{[^{}]*\})/)
  .map((part, i) => i % 2 ? part : part.replace(HANGUL, words => `\\text{${words}}`)).join('').replace(/(?<!\\)%/g, '\\%');
function math(title, text, md, edit) {
  const bad = [], list = text.split(/\n\s*\n/).map(part => part.trim()).filter(Boolean);
  const html = list.map((part, i) => {
    const raw = `<pre class="blk-tex-raw">${esc(part)}</pre>`, source = plainWords(part);
    if (!tex) return raw;
    try { return `<div class="blk-tex" tabindex="-1">${tex.renderToString(source, {displayMode:true, strict:false, trust:false, maxSize:20, maxExpand:200})}</div>`; }
    catch (error) {
      const near = Number.isInteger(error?.position) ? source.slice(Math.max(0, error.position - 10), error.position + 10) : '';
      bad.push(`${list.length > 1 ? i + 1 + '째 식' : '식'}을 읽지 못해 글자 그대로 보여요.${near ? ` '${near}' 근처를 봐 주세요.` : ''}`);
      return raw;
    }
  }).join('');
  const box = figure('math', title, text, html);
  return {bad:list.length ? bad : ['내용이 비어 있어요.'], html:tex || !list.length ? box : box.replace('<figure ', `<figure data-wait="${edit ? 'edit' : ''}" `)};
}

// ---- 이미지: 이미지 번호 한 줄. 공개 글은 부르는 쪽이 images(번호 → {src, width, height})를 넘기고, 작업공간은 비워 두면 blocks-view가 주소를 넣는다.
const IMAGE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function image(title, text, md, edit, images) {
  const id = text.trim().toLowerCase(), found = images?.get(id);
  if (!IMAGE.test(id)) return {html:'', bad:[id ? '이미지 번호 하나만 적어요. 위의 이미지 버튼으로 넣으면 저절로 적혀요.' : '내용이 비어 있어요.']};
  if (images && !found) return {html:'', bad:[]};
  const size = found?.width ? ` width="${found.width}" height="${found.height}"` : '';
  return {bad:[], html:figure('image', title, id, `<img class="blk-image" data-image="${id}" alt="${esc(title.replace(/\*\*|`/g, ''))}"${size} decoding="async"${found ? ` loading="lazy" src="${esc(found.src)}"` : ''}>`)};
}

const table = (title, text) => { const read = readTable(text); return {html:figure('table', title, text, tableBody(read)), bad:read.bad}; };
const kinds = {key:callout('key'), note:callout('note', '참고'), warn:callout('warn', '주의'), schema, query, data, table, chart, number, math, image};
const words = {key:'요점', note:'참고', warn:'주의', schema:'구조', query:'쿼리', data:'데이터', table:'표', chart:'그래프', number:'숫자', math:'수식', image:'이미지'};

// 한 글자 다르거나 이웃한 두 글자가 바뀐 이름
function almost(a, b) {
  if (a.length === b.length) {
    const off = [...a].flatMap((letter, i) => letter === b[i] ? [] : [i]);
    return off.length === 1 || (off.length === 2 && off[1] === off[0] + 1 && a[off[0]] === b[off[1]] && a[off[1]] === b[off[0]]);
  }
  const [long, less] = a.length > b.length ? [a, b] : [b, a];
  return long.length === less.length + 1 && [...long].some((_, i) => long.slice(0, i) + long.slice(i + 1) === less);
}
const hint = bad => bad.length ? `<p class="blk-hint">${esc(bad.slice(0, 3).join(' '))}</p>\n` : '';

export const plainTable = (text, {edit = false} = {}) => { const {html, bad} = table('', text); return html + (edit ? hint(bad) : ''); };
// 요소가 아니면 null. edit이면 무엇이 틀렸는지 아래에 적는다(글 관리에서만). md: 콜아웃 안의 글을 그리는 함수
export function renderBlock(info, text, {edit = false, md = inline, images, tones, result} = {}) {
  const [, name, title] = /^(\S*)\s*(.*)$/.exec(info.trim());
  if (!Object.hasOwn(kinds, name)) {
    const known = edit && name.length > 2 && Object.keys(kinds).find(kind => almost(name, kind));
    return known ? {code:true, hint:hint([`모르는 이름이에요: ${name}. ${known}를 쓰려던 건가요?`])} : null;
  }
  const {html, bad} = kinds[name](title.trim(), text.replace(/\n$/, ''), md, edit, images, tones, result);
  return {html:html + (edit ? hint(bad) : '')};
}
// 코멘트 목록처럼 한 줄로 부를 때: '표 · 제목'
export function blockLabel(content) {
  const [, name, title] = /^```(\S+)[^\S\n]*(.*)/.exec(content) ?? [];
  return name && Object.hasOwn(words, name) && !['key', 'note', 'warn'].includes(name) ? [words[name], title.trim()].filter(Boolean).join(' · ') : null;
}
