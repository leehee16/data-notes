// 글에 넣는 요소: 본문 글자 → HTML. DOM을 쓰지 않아 편집 미리보기·글 읽기(브라우저)와 공개 글(서버)이 같이 쓴다.
// 어떤 데이터인지는 모르고 열·줄·종류만 본다. 모양은 app/design/blocks.css, 누르는 동작은 blocks-view.js.
//   ```종류 제목          종류: key·note·warn(콜아웃), schema·query(DB), data(DB에서 읽은 값), table·chart·number(데이터), math(수식), image(이미지)
//   내용
//   ```
// 이미 공개한 글도 글자로 저장돼 있다. 문법은 더하기만 하고 뜻을 바꾸지 않는다.
// 요소마다의 읽기와 그리기는 block-*.js에 있고, 여기서 이름으로 고른다. 다른 파일은 여기서만 불러온다.
import { esc, figure, inline } from './block-text.js';
import { cut, table } from './block-table.js';
import { data, query } from './block-query.js';
import { schema } from './block-schema.js';
import { chart } from './block-chart.js';
import { math } from './block-math.js';

export { esc, inline } from './block-text.js';
export { grid, numberOf, readTable, record, strong } from './block-table.js';
export { dataQuery, dataTable, isData, paintSql, readQuery } from './block-query.js';
export { columnList, drawErd, fitErd, readSchema } from './block-schema.js';
export { day, drawLine, paintNames, readChart, seriesOf, shade, tonesOf } from './block-chart.js';
export { hasMath, plainWords, useTex } from './block-math.js';
export { codeBox, paintCode } from './block-code.js';
export { flow, flowSources, hasFlow, paintRoles, readyFlow } from './block-flow.js';

// ---- 콜아웃
const icons = {note:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.1"/>', warn:'<path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17v.1"/>'};
const callout = (kind, word) => (title, text, md, edit, images, tones, result, entities) => ({bad:text.trim() ? [] : ['내용이 비어 있어요.'],
  html:`<aside class="blk-call" data-call="${kind}">` + (kind === 'key' ? '' : '<p class="blk-call-title"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    `${icons[kind]}</svg><span>${inline(title || word, entities)}</span></p>`) + `<div class="blk-call-text">${md(text)}</div></aside>\n`});

// ---- 숫자: 한 줄에 값 | 이름 | 덧붙일 말
function number(title, text, md, edit, images, tones, result, entities) {
  const rows = text.split('\n').filter(line => line.trim()).map(cut);
  return {bad:rows.length ? [] : ['내용이 비어 있어요.'], html:figure('number', title, text, `<div class="blk-numbers"${rows.length === 1 ? ' data-one' : ''}>` +
    rows.map(([value, name, extra]) => `<div><strong>${inline(value, entities)}</strong>${name ? `<span>${inline(name, entities)}</span>` : ''}${extra ? `<small>${inline(extra, entities)}</small>` : ''}</div>`).join('') + '</div>')};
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

const kinds = {key:callout('key'), note:callout('note', '참고'), warn:callout('warn', '주의'), schema, query, data, table:(title, text, md, edit, images, tones, result, entities) => table(title, text, entities), chart, number, math, image};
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

export const plainTable = (text, {edit = false, entities} = {}) => { const {html, bad} = table('', text, entities); return html + (edit ? hint(bad) : ''); };
// 요소가 아니면 null. edit이면 무엇이 틀렸는지 아래에 적는다(글 관리에서만). md: 콜아웃 안의 글을 그리는 함수
export function renderBlock(info, text, {edit = false, md = inline, images, tones, result, entities} = {}) {
  const [, name, title] = /^(\S*)\s*(.*)$/.exec(info.trim());
  if (!Object.hasOwn(kinds, name)) {
    const known = edit && name.length > 2 && Object.keys(kinds).find(kind => almost(name, kind));
    return known ? {code:true, hint:hint([`모르는 이름이에요: ${name}. ${known}를 쓰려던 건가요?`])} : null;
  }
  const {html, bad} = kinds[name](title.trim(), text.replace(/\n$/, ''), md, edit, images, tones, result, entities);
  return {html:html + (edit ? hint(bad) : '')};
}
// 코멘트 목록처럼 한 줄로 부를 때: '표 · 제목'
export function blockLabel(content) {
  const [, name, title] = /^```(\S+)[^\S\n]*(.*)/.exec(content) ?? [];
  return name && Object.hasOwn(words, name) && !['key', 'note', 'warn'].includes(name) ? [words[name], title.trim()].filter(Boolean).join(' · ') : null;
}
