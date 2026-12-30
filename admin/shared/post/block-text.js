// 글에 넣는 요소가 같이 쓰는 조각: 글자 바꾸기, 상자, 아래 버튼 줄. 요소의 규칙은 blocks.js 머리말에 있다.
import { linkPattern } from './post-link.js';
import { entityName } from './entity-ref.js';

export const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
// 칸과 제목에 쓰는 짧은 글: 코드, 굵게, 링크, 글 링크, 엔티티 참조만
export const inline = value => esc(value).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*(\S|\S[^*]*\S)\*\*/g, '<b>$1</b>')
  .replace(/\[([^\][]+)\]\((https?:[^()\s]+)\)/g, '<a href="$2">$1</a>').replace(linkPattern('g'), '<a data-post="$1">$2</a>')
  .replace(/(<code>.*?<\/code>)|\(\(ref:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\)\)/g, (all, code, id) => code ?? `<span class="entity-ref" data-ref="${id}">${esc(entityName(id))}</span>`);
export const NULL = '<span class="blk-null">null</span>';

export const more = (what, label) => `<button class="button button-small" type="button" data-open="${what}">${label}</button>`;
export const foot = buttons => buttons ? `<div class="blk-foot">${buttons}</div>` : '';

// 팝업은 이 상자에 함께 실린 본문 글자(data-text)를 다시 읽어 그린다. 그래서 서버가 그린 글에서도 똑같이 열린다.
export const figure = (kind, title, text, html) => `<figure class="blk" data-blk="${kind}" data-title="${esc(title)}" data-text="${esc(text)}">` +
  (title ? `<figcaption>${inline(title)}</figcaption>` : '') + html + '</figure>\n';
