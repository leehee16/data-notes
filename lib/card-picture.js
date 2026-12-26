// 홈 카드에 보일 그림: 글을 위에서부터 읽어 처음 나오는 그래프, 구조 그림, 사진 하나.
// 어떤 글인지는 모르고 요소의 종류만 본다. 글자와 눈금은 빼고 모양만 남긴다. 그리는 곳은 app/PostTile.jsx.
import { day, numberOf, readChart, readSchema, seriesOf, shade, strong, fitErd } from '../admin/features/editor/blocks.js';

// tokens: markdown-it이 읽은 글. blocks: 글에 넣는 요소를 그리는 글인지. width: 그림이 쓸 폭(px)
export function firstPicture(tokens, {blocks = true, width = 320} = {}) {
  for (const token of tokens) {
    const src = token.children?.find(child => child.type === 'image')?.attrGet('src');
    if (src) return {kind:'image', src};
    if (!blocks || token.type !== 'fence') continue;
    const name = /^\S*/.exec(token.info.trim())[0], text = token.content.replace(/\n$/, '');
    const picture = name === 'chart' ? chartPicture(text) : name === 'schema' ? schemaPicture(text, width) : null;
    if (picture) return picture;
  }
  return null;
}

const plain = cell => strong(cell) ?? cell;
const round = value => Math.round(value * 100) / 100;

// 글 속 그래프와 같은 기준으로 선과 막대를 고른다. 숫자가 없으면 글에서도 표라서 그림이 아니다.
function chartPicture(text) {
  const {table, axis} = readChart(text), series = seriesOf(table);
  if (!series.length || !table.rows.length) return null;
  const line = axis || (table.cols[0].kind === 'date' && table.rows.length > 1);
  return line ? linePicture(table, series, axis) : barPicture(table, series);
}

// 0~100 칸에 그린다. 카드 모양에 맞춰 늘어나므로 점은 길이 없는 둥근 선으로 찍는다.
function linePicture(table, series, axis) {
  const first = row => plain(row[0]);
  const rows = axis ? [...table.rows].sort((a, b) => numberOf(first(a)) - numberOf(first(b))) : table.rows;
  const values = rows.map(row => series.map(({k}) => numberOf(plain(row[k])))), all = values.flat().filter(value => value !== null);
  let low = Math.min(...all), high = Math.max(...all);
  if (low > 0 && low < high * .6) low = 0;
  if (low === high) { low -= 1; high += 1; }
  const even = rows.map((_, i) => i), dated = rows.every(row => /^\d{4}[-./]\d/.test(first(row) ?? '')) ? rows.map(row => day(first(row))) : null;
  const places = axis ? rows.map(row => axis === 'log' ? Math.log10(numberOf(first(row))) : numberOf(first(row)))
    : dated?.every((value, i) => !i || value > dated[i - 1]) ? dated : even;
  const x = i => round(2 + 96 * (places[i] - places[0]) / (places.at(-1) - places[0]));
  const y = value => round(4 + 92 * (1 - (value - low) / (high - low)));
  const lines = series.map((item, s) => {
    let pen = false, end = null;
    const alone = [];
    const d = values.map((row, i) => {
      if (row[s] === null) { pen = false; return ''; }
      const at = `${x(i)},${y(row[s])}`, move = pen ? 'L' : 'M';
      if (!pen && (values[i + 1]?.[s] ?? null) === null) alone.push(at);
      pen = true;
      end = at;
      return move + at;
    }).join('');
    return {d, dots:[...new Set([...alone, end])], color:shade(series, s), strong:item.strong, s};
  });
  return {kind:'line', lines:lines.sort((a, b) => a.strong - b.strong || b.s - a.s).map(({s, ...line}) => line)};
}

function barPicture(table, series) {
  const rows = table.rows.length > 14 ? table.rows.slice(0, 12) : table.rows, marked = rows.some(row => row.strong);
  const values = rows.map(row => series.map(({k}) => numberOf(plain(row[k])) ?? 0));
  const high = Math.max(0, ...values.flat()), low = Math.min(0, ...values.flat()), scale = 100 / (high - low || 1);
  const color = (row, s) => series.length > 1 ? shade(series, s) : !marked ? 'var(--blk-shade-2)' : row.strong ? 'var(--accent)' : 'var(--blk-shade-4)';
  return {kind:'bars', groups:rows.map((row, i) => values[i].map((value, s) => ({
    from:round((Math.min(0, value) - low) * scale), size:round(Math.abs(value) * scale), color:color(row, s)})))};
}

// 표가 이어진 구조만 그림이다. 표 하나는 글에서도 칼럼 목록이라 넘어간다. 표 이름은 읽을 만한 크기로 들어갈 때만 적는다.
const ROOM = 250; // 카드에서 제목을 뺀 높이(px) 어림
function schemaPicture(text, width) {
  const {tables, links} = readSchema(text);
  if (!links.length) return null;
  const plan = fitErd(tables, links, width);
  return {kind:'schema', width:plan.width, height:plan.height,
    paths:plan.edges.flatMap(edge => [edge.d, edge.ends]).filter(Boolean),
    nodes:plan.nodes.map(({x, y, w, h, lines}) => ({x, y, w, h, lines:plan.height * .75 > ROOM ? [] : lines}))};
}
