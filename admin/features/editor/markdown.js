// 글 미리보기와 글 읽기 화면이 같이 쓰는 마크다운 규칙.
import { MarkdownIt } from '../../vendor/editor-deps.js';
import { askName } from './comment-logic.js';

export function createMarkdown() {
  const markdown = new MarkdownIt({ html: false });
  markdown.disable('image');
  markdown.validateLink = href => {
    try { return ['https:', 'http:'].includes(new URL(href, location.href).protocol); }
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
