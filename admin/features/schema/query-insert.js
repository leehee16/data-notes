// 쿼리 칸의 커서 자리에 칼럼·값·테이블을 넣는다. DOM을 쓰지 않는다.
// 칼럼은 커서 자리로(목록이면 쉼표까지), 값은 where로 간다. 쿼리에 없는 테이블은 외래 키를 따라 join으로 잇는다.
import {joinPath, tableOf} from './column-index.js';

// 쿼리에 든 테이블: [{id, alias}]
export function tablesIn(sql) {
  return [...sql.matchAll(/\b(?:from|join)\s+([a-z_][a-z_0-9]*\.[a-z_0-9]+)(?:\s+(?:as\s+)?(?!(?:on|where|join|inner|left|right|full|cross|natural|using|group|having|order|limit|offset|union|except|intersect|window|fetch|for)\b)([a-z_][a-z_0-9]*))?/gi)].map(match => ({id:match[1], alias:match[2] ?? match[1]}));
}
// 이 칼럼이 쿼리에 쓰였는지
export function usesColumn(sql, id, name) {
  return tablesIn(sql).some(table => table.id === id && new RegExp(`(^|[^\\w.])${table.alias.replace('.', '\\.')}\\.${name}(?!\\w)`).test(sql));
}

const RESERVED = ['as', 'in', 'on', 'or', 'by', 'is', 'to', 'do', 'end', 'any', 'all', 'and', 'asc', 'not', 'for'];
function freeAlias(id, used) {
  const base = id.split('.')[1].split('_').map(word => word[0]).join('') || 't';
  let alias = base, n = 2;
  while (used.includes(alias) || RESERVED.includes(alias)) alias = base + n++;
  return alias;
}
function joinLine(link, to, alias, from) {
  const [mine, theirs] = link.from === to ? [link.fromColumns, link.toColumns] : [link.toColumns, link.fromColumns];
  return `join ${to} ${alias} on ` + mine.map((name, i) => `${alias}.${name} = ${from}.${theirs[i]}`).join(' and ');
}

// 글자마다 괄호 깊이와 따옴표 안인지
function depths(sql) {
  const out = new Array(sql.length + 1);
  let d = 0, quote = false;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    out[i] = quote ? 99 : d;
    if (c === "'") quote = !quote;
    if (c === ')' && !quote) d = Math.max(0, d - 1);
    if (c === '(' && !quote) d++;
  }
  out[sql.length] = quote ? 99 : d;
  return out;
}
// 커서를 둘러싼 가장 안쪽 select. 하위 쿼리 안이면 그 괄호 안만 고친다.
function scopeOf(sql, at) {
  let best = [0, sql.length];
  const open = [];
  let quote = false;
  for (let i = 0; i <= sql.length; i++) {
    const c = sql[i];
    if (c === "'") quote = !quote;
    if (quote) continue;
    if (c === '(') open.push(i + 1);
    if (c === ')' || i === sql.length) for (const s of c === ')' ? open.splice(-1) : open.splice(0)) if (s <= at && at <= i && s >= best[0] && /^\s*select\b/i.test(sql.slice(s, i))) best = [s, i];
  }
  return best;
}
function clausesIn(s) {
  const d = depths(s), list = [...s.matchAll(/\b(select(?:\s+distinct)?|from|(?:(?:left|right|full|inner|cross)\s+)?(?:outer\s+)?join|on|where|group\s+by|having|order\s+by|limit|union(?:\s+all)?)\b/gi)].filter(m => d[m.index] === 0)
    .map(m => ({kw:m[1].toLowerCase().replace(/\s+/g, ' ').replace(/^(?:left|right|full|inner|cross).*join$/, 'join').replace(' distinct', ''), at:m.index, from:m.index + m[0].length}));
  list.forEach((c, i) => { c.to = list[i + 1]?.at ?? s.length; c.end = c.from + s.slice(c.from, c.to).trimEnd().length; });
  return {list, d};
}
const literal = (type, v) => /^(?:integer|numeric|boolean|double|real|bigint|smallint)/.test(type) ? v : `'${v.replaceAll("'", "''")}'`;
const WAITS = /(?:[=<>(,+*/-]|\b(?:and|or|not|in|like|ilike|between|is|where|on|having|when|then|else|by)|^)\s*$/i, COMPARES = /(?:[=<>]|\b(?:like|ilike))\s*$/i;

// 커서 자리에 넣고 고친 쿼리를 돌려준다.
// sel: 고른 자리 [처음, 끝]. what: {table, column?, value?}, 값 null은 비어 있음.
// 돌려주는 것: {sql, at, marks:[[from, to]]} 또는 {stop: 'project' 다른 프로젝트 | 'apart' 길 없음 | 'has' 이미 있음}
export function insertInto(index, sql, sel, what) {
  const {table:t, column:col, value} = what, [base, stop] = scopeOf(sql, sel[0]), s = sql.slice(base, stop), at = Math.min(sel[0], stop) - base, till = Math.min(sel[1], stop) - base;
  const isValue = value !== undefined, name = id => id === t.id ? t : tableOf(index, t.project, id);
  if (!s.trim()) {
    const a = freeAlias(t.id, []), first = col && !isValue ? `${a}.${col.name}` : '*';
    const text = `select ${first}\nfrom ${t.id} ${a}` + (isValue ? `\nwhere ${a}.${col.name} ${value === null ? 'is null' : '= ' + literal(col.type, value)}` : '') + '\nlimit 100';
    return {sql:sql.slice(0, base) + text + sql.slice(stop), at:base + 7 + first.length, marks:[[base, base + text.length]]};
  }
  const has = tablesIn(s), other = has.find(h => !name(h.id) && index.order.some(key => key !== t.project && tableOf(index, key, h.id)));
  if (other) return {stop:'project'};
  const known = new Map(has.filter(h => name(h.id)).map(h => [h.id, h.alias])), used = has.map(h => h.alias);
  let tail = '';
  if (!known.has(t.id)) {
    if (!known.size) { const a = freeAlias(t.id, used); known.set(t.id, a); tail = has.length ? `\ncross join ${t.id} ${a}` : `\nfrom ${t.id} ${a}`; }
    else {
      const way = joinPath(index, t.project, [...known.keys(), t.id]);
      if (way.apart.includes(t.id)) return {stop:'apart'};
      for (const x of way.steps) if (!known.has(x.to)) { const a = freeAlias(x.to, used); used.push(a); tail += '\n' + joinLine(x.link, x.to, a, known.get(x.from)); known.set(x.to, a); }
    }
  } else if (!col) return {stop:'has'};
  const {list, d} = clausesIn(s), edits = [], put = (from, to, text, main = null) => edits.push({from, to, text, main});
  const select = list.find(c => c.kw === 'select'), where = list.find(c => c.kw === 'where');
  const after = list.find(c => ['where', 'group by', 'having', 'order by', 'limit', 'union'].includes(c.kw));
  const joinAt = after ? s.slice(0, after.at).trimEnd().length : s.trimEnd().length;
  const here = list.findLast(c => c.from <= at), inside = d[at] > 0 && d[at] < 99, before = s.slice(here?.from ?? 0, at);
  const word = col && `${known.get(t.id)}.${col.name}`;
  // 쉼표로 나뉜 목록(select, group by, order by)에 넣기
  const inList = (c, pos) => {
    const body = s.slice(c.from, c.end);
    if (c.kw === 'select' && body.trim() === '*') return put(c.end - 1, c.end, word, word.length);
    if (!body.trim()) return put(c.from, c.from + (s[c.from] === ' ' ? 1 : 0), ' ' + word + (c.to < s.length && s[c.from] === ' ' && !/^\s/.test(s.slice(c.from + 1)) ? ' ' : ''), word.length + 1);
    pos = Math.max(c.from, Math.min(pos, c.end));
    const prev = s.slice(c.from, pos).trimEnd(), rest = s.slice(pos, c.end);
    if (!prev || prev.endsWith(',')) { const p = c.from + prev.length, r = pos + rest.length - rest.trimStart().length; return put(p, r, ' ' + word + (rest.trim() ? (rest.trimStart()[0] === ',' ? '' : ', ') : ''), word.length + 1); }
    let e = pos;
    while (e < c.end && !(s[e] === ',' && d[e] === 0)) e++;
    e = c.from + s.slice(c.from, e).trimEnd().length;
    put(e, e, ', ' + word, word.length + 2);
  };
  if (col && isValue) {
    const lit = value === null ? 'null' : literal(col.type, value);
    if (here && (inside || ['where', 'on', 'having'].includes(here.kw)) && COMPARES.test(before) && value !== null) put(at, till, (/\s$/.test(before) ? '' : ' ') + lit, lit.length + (/\s$/.test(before) ? 0 : 1));
    else {
      const cond = `${word} ${value === null ? 'is null' : '= ' + lit}`;
      if (!where) tail += `\nwhere ${cond}`;
      else {
        const text = s.slice(where.from, where.end), esc = word.replace('.', '\\.'), one = text.match(new RegExp(`(^|[^\\w.])${esc} = ('(?:[^']|'')*'|[\\w.]+)`)), many = text.match(new RegExp(`(^|[^\\w.])${esc} in \\(([^)]*)\\)`));
        const now = one?.[2] ?? many?.[2];
        if (value !== null && now?.split(/, */).includes(lit)) return {stop:'has'};
        if (value !== null && one) { const p = where.from + one.index + one[1].length + word.length + 1; put(p, p + 2 + one[2].length, `in (${one[2]}, ${lit})`); }
        else if (value !== null && many) { const p = where.from + many.index + many[0].length - 1; put(p, p, ', ' + lit); }
        else {
          const or = [...text.matchAll(/\bor\b/gi)].some(m => d[where.from + m.index] === 0), lead = text.length - text.trimStart().length;
          if (or) put(where.from + lead, where.from + lead, '(');
          put(where.end, where.end, (or ? ')' : '') + (text.trim() ? /\b(?:and|or)$/i.test(text.trim()) ? ' ' : ' and ' : ' ') + cond);
        }
      }
    }
  } else if (col) {
    if (d[at] !== 99 && here && (inside || till > at)) put(at, till, word, word.length);
    else if (here && ['group by', 'order by', 'select'].includes(here.kw) && d[at] !== 99) inList(here, at);
    else if (here && at <= here.end + 1 && (['where', 'having'].includes(here.kw) || here.kw === 'on' && WAITS.test(before)) && d[at] !== 99) { const gap = /\s$/.test(before) || !before && /^\s/.test(s.slice(at)) ? '' : ' ', and = WAITS.test(before) ? '' : 'and '; put(at, at, gap + and + word, gap.length + and.length + word.length); }
    else if (select) inList(select, select.end);
    else put(0, 0, `select ${word}\n`, 7 + word.length);
  }
  if (tail) put(joinAt, joinAt, tail);
  // 고친 곳을 앞에서부터 잇는다
  let out = '', last = 0, caret = null;
  const marks = [], star = select && s.slice(select.from, select.end).trim() === '*' ? select.end : at;
  const keep = isValue || !col ? star : at;
  let shift = 0;
  for (const e of edits.map((x, i) => [x, i]).sort((a, b) => a[0].from - b[0].from || a[1] - b[1]).map(x => x[0])) {
    out += s.slice(last, e.from);
    marks.push([base + out.length, base + out.length + e.text.length]);
    if (e.main !== null) caret = base + out.length + e.main;
    if (e.from < keep) shift += e.text.length - (e.to - e.from);
    out += e.text;
    last = e.to;
  }
  out += s.slice(last);
  return {sql:sql.slice(0, base) + out + sql.slice(stop), at:caret ?? base + keep + shift, marks};
}
