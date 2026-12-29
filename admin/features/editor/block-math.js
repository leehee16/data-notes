// 글에 넣는 요소 중 수식(math).
import { esc, figure } from './block-text.js';

// ---- 수식: LaTeX로 적는다. 빈 줄로 나누면 식 여러 개. 한글과 %는 그대로 써도 된다.
// 그리는 코드(KaTeX)는 무거워서 수식이 있는 글에서만 부르는 쪽이 불러와 useTex로 넘긴다. 그 전이나 잘못 적은 식은 적은 글자 그대로 보인다.
let tex = null;
export const useTex = renderer => { tex = renderer; };
export const hasMath = text => /^ {0,3}```math(\s|$)/m.test(text);
const HANGUL = /[ㄱ-ㅎㅏ-ㅣ가-힣]+(?: +[ㄱ-ㅎㅏ-ㅣ가-힣]+)*/g;
export const plainWords = text => text.split(/(\\(?:text[a-z]*|mathrm|mbox|operatorname\*?|tag\*?)\s*\{[^{}]*\})/)
  .map((part, i) => i % 2 ? part : part.replace(HANGUL, words => `\\text{${words}}`)).join('').replace(/(?<!\\)%/g, '\\%');
export function math(title, text, md, edit) {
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
