// 글을 그리는 규칙 하나. 편집 미리보기·글 읽기(브라우저)와 공개 글(서버)이 같이 쓴다.
import { askName } from './comment-logic.js';

export function applyRules(markdown, base) {
  markdown.disable('image');
  markdown.validateLink = href => {
    try { return ['https:', 'http:'].includes(new URL(href, base).protocol); }
    catch { return false; }
  };
  // ```ask 이름 → 질문과 답을 쓰는 줄. 답은 글 읽기 화면에서 쓴다.
  const fence = markdown.renderer.rules.fence;
  markdown.renderer.rules.fence = (tokens, index, options, env, self) => {
    const token = tokens[index];
    if (!askName(token.info)) return fence(tokens, index, options, env, self);
    return `<div class="ask"><p class="ask-question">${markdown.utils.escapeHtml(token.content.trim())}</p><div class="ask-line"></div></div>\n`;
  };
  return markdown;
}
