// 글에 넣는 요소 중 쿼리(query)와 데이터(data): SQL 칠하기, 읽기, 그리기. 실행은 query-run.js가 한다.
import { esc, figure, more } from './block-text.js';
import { MANY, readTable, table, tableBody } from './block-table.js';

// ---- 쿼리: SQL, --- 한 줄, 결과 표. 결과가 있고 SQL이 열 줄을 넘으면 SQL은 팝업에 둔다.
const WORDS = /\b(with|recursive|select|distinct|from|join|left|right|inner|outer|full|cross|lateral|on|using|where|and|or|not|in|is|null|as|case|when|then|else|end|group|by|having|order|asc|desc|limit|offset|union|all|insert|into|values|update|set|delete|create|alter|add|constraint|table|view|index|primary|foreign|key|references|unique|check|default|returning|over|partition|window|filter|between|exists|like|interval|conflict|do|nothing|if)\b/gi;
export const paintSql = sql => '<pre class="blk-sql" tabindex="0">' + sql.split(/(--[^\n]*|'(?:[^']|'')*')/)
  .map((part, i) => i % 2 ? (part.startsWith('--') ? `<i>${esc(part)}</i>` : esc(part)) : esc(part).replace(WORDS, '<b>$1</b>')).join('') + '</pre>';
export function readQuery(text) {
  const lines = text.split('\n'), at = lines.findIndex(line => /^---+\s*$/.test(line));
  const sql = (at < 0 ? text : lines.slice(0, at).join('\n')).replace(/^\s*\n|\s+$/g, '');
  return {sql, lines:sql.split('\n').length, table:at < 0 ? null : readTable(lines.slice(at + 1).join('\n'))};
}
export function query(title, text) {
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
export const data = (title, text, md, edit, images, tones, result) => {
  const sql = text.trim();
  if (result) return {html:dataTable(title, result), bad:[]};
  if (!edit) return {html:'', bad:[]};
  return sql ? {html:figure('data', title, sql, '<p class="blk-none">불러오는 중…</p>'), bad:[]} : {html:'', bad:['쿼리가 비어 있어요.']};
};
