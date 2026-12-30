// 글에 넣는 요소가 같이 쓰는 조각: 글자 바꾸기, 상자, 아래 버튼 줄. 요소의 규칙은 blocks.js 머리말에 있다.
import { linkPattern } from './post-link.js';
import { entityRefPattern } from './entity-ref.js';

export const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// 엔티티 참조를 화면 글자로. entities(번호 → 엔티티)에 있으면 대표 이름, 없으면 열 수 없는 참조. link 안에서는 버튼 대신 이름만.
const entityRef = (id, entities, interactive) => {
  const known = entities?.get(id);
  if (!known) return '<span class="entity-ref" data-entity-missing>볼 수 없는 참조</span>';
  const name = esc(known.name ?? '');
  return interactive ? `<button type="button" class="entity-ref" data-entity="${esc(id)}">${name}</button>` : `<span class="entity-ref">${name}</span>`;
};

// 칸과 제목에 쓰는 짧은 글: 코드, 굵게, 링크, 글 링크, 엔티티 참조
export const inline = (value, entities) => {
  const slots = [];
  const put = html => `\u0000${slots.push(html) - 1}\u0000`;
  const withEntities = entities === undefined || entities === null ? text => text
    : (text, interactive) => text.replace(entityRefPattern('g'), (whole, id) => entityRef(id, entities, interactive));
  let out = esc(value)
    .replace(/`([^`]+)`/g, (whole, code) => put(`<code>${code}</code>`))
    .replace(/\[([^\][]+)\]\((https?:[^()\s]+)\)/g, (whole, text, href) => put(`<a href="${href}">${withEntities(text, false)}</a>`))
    .replace(linkPattern('g'), (whole, id, title) => put(`<a data-post="${id}">${withEntities(title, false)}</a>`))
    .replace(/\*\*(\S|\S[^*]*\S)\*\*/g, '<b>$1</b>');
  out = withEntities(out, true);
  return out.replace(/\u0000(\d+)\u0000/g, (whole, at) => slots[Number(at)]);
};
export const NULL = '<span class="blk-null">null</span>';

export const more = (what, label) => `<button class="button button-small" type="button" data-open="${what}">${label}</button>`;
export const foot = buttons => buttons ? `<div class="blk-foot">${buttons}</div>` : '';

// 팝업은 이 상자에 함께 실린 본문 글자(data-text)를 다시 읽어 그린다. 그래서 서버가 그린 글에서도 똑같이 열린다.
export const figure = (kind, title, text, html, entities) => `<figure class="blk" data-blk="${kind}" data-title="${esc(title)}" data-text="${esc(text)}">` +
  (title ? `<figcaption>${inline(title, entities)}</figcaption>` : '') + html + '</figure>\n';
