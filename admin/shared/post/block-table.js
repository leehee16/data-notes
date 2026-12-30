// 글에 넣는 요소 중 표: 읽기와 그리기. 쿼리, 데이터, 그래프도 이것으로 표를 읽고 그린다.
import { NULL, figure, foot, inline, more } from './block-text.js';

// ---- 표 읽기. null은 값이 없는 칸, 빈칸은 빈 글자다.
export const cut = line => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(cell => cell.trim().replaceAll('\\|', '|'));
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
export const FEW = 8, MANY = 10; // 열 줄까지는 다 보이고, 넘으면 여덟 줄만
export const count = n => n.toLocaleString('ko-KR') + '줄';
const wide = text => [...text.replaceAll('**', '')].reduce((sum, letter) => sum + (letter < '\u0100' ? .6 : 1), 0); // 글자 폭 어림(em)
const tone = (col, k) => col.kind === 'number' && k ? 'num' : col.kind !== 'text' ? 'fix' : col.size > 14 ? 'long' : 'word';

export function grid(table, rows = table.rows, entities) {
  const at = (col, k) => `class="blk-${tone(col, k)}"` + (col.align ? ` style="text-align:${col.align}"` : '');
  const first = table.cols[0] ? Math.min(12, Math.max(...[table.cols[0].name, ...table.rows.map(row => row[0] ?? '')].map(wide)) + .5).toFixed(1) : 0;
  return `<div class="blk-scroll" tabindex="-1"${table.cols.length > 3 ? ' data-wide' : ''}><table class="blk-table" style="--blk-first:${first}em"><thead><tr>` +
    table.cols.map((col, k) => `<th scope="col" ${at(col, k)}>${inline(col.name, entities)}</th>`).join('') + '</tr></thead><tbody>' +
    rows.map(row => `<tr${row.strong ? ' data-strong' : ''}>${row.map((value, k) => `<td ${at(table.cols[k], k)}>${value === null ? NULL : `<span>${inline(value, entities)}</span>`}</td>`).join('')}</tr>`).join('') +
    '</tbody></table></div>';
}
export const record = (table, row, entities) => `<dl class="blk-record">${row.map((value, k) => `<div><dt>${inline(table.cols[k].name, entities)}</dt><dd>${value === null ? NULL : inline(value, entities)}</dd></div>`).join('')}</dl>`;

export function tableBody(table, buttons = '', entities) {
  const n = table.rows.length, short = n > MANY ? table.rows.slice(0, FEW) : table.rows;
  return (n === 1 && table.cols.length > 2 ? record(table, table.rows[0], entities) : grid(table, short, entities)) + (n ? '' : '<p class="blk-none">나온 줄이 없어요.</p>') +
    foot(buttons + (short.length < n ? more('table', count(n) + ' 모두 보기') : ''));
}

export const table = (title, text, entities) => { const read = readTable(text); return {html:figure('table', title, text, tableBody(read, '', entities), entities), bad:read.bad}; };
