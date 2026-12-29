// 글에 넣는 요소 중 그래프(chart): 읽기, 색, 선과 막대 그리기. 글 속 이름에 같은 색을 칠하는 일도 여기서 한다.
import { NULL, esc, figure, foot, inline, more } from './block-text.js';
import { count, numberOf, readTable, strong, tableBody } from './block-table.js';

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
export function chart(title, text, md, edit, images, tones) {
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
