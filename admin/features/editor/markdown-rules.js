// 글을 그리는 규칙 하나. 편집 미리보기·글 읽기(브라우저)와 공개 글(서버)이 같이 쓴다.
import { askName } from './comment-logic.js';
import { paintNames, plainTable, renderBlock, tonesOf } from './blocks.js';

// edit: 글 관리에서 그릴 때. 요소를 잘못 적은 곳을 알려 준다.
export function applyRules(markdown, base, {edit = false} = {}) {
  markdown.disable('image');
  markdown.validateLink = href => {
    try { return ['https:', 'http:'].includes(new URL(href, base).protocol); }
    catch { return false; }
  };
  // ```ask 이름 → 질문과 답을 쓰는 줄. 답은 글 읽기 화면에서 쓴다.
  // ```종류 제목 → 글에 넣는 요소(blocks.js). 나머지는 보통 코드 상자다.
  const fence = markdown.renderer.rules.fence;
  markdown.renderer.rules.fence = (tokens, index, options, env, self) => {
    const token = tokens[index];
    if (askName(token.info)) return `<div class="ask"><p class="ask-question">${markdown.utils.escapeHtml(token.content.trim())}</p><div class="ask-line"></div></div>\n`;
    const block = renderBlock(token.info, token.content, {edit, md:text => markdown.render(text, env), images:env?.images, tones:env?.tones});
    return block?.html ?? fence(tokens, index, options, env, self) + (block?.hint ?? '');
  };
  // 보통 마크다운 표도 같은 모양으로 그린다. 목록이나 인용 안의 표는 그대로 둔다.
  markdown.core.ruler.push('plain_table', state => {
    const lines = state.src.split('\n');
    for (let start = 0; start < state.tokens.length; start++) {
      const token = state.tokens[start];
      if (token.type !== 'table_open' || token.level) continue;
      const end = state.tokens.findIndex((other, i) => i > start && other.type === 'table_close');
      const one = new state.Token('plain_table', '', 0);
      one.content = lines.slice(...token.map).join('\n');
      one.map = token.map;
      state.tokens.splice(start, end - start + 1, one);
    }
  });
  // ==글== → 형광펜. 안에 =와 `는 쓰지 않는다. 화면에 보이는 글자를 셈하는 comment-logic.js의 plain, DB의 blog.plain과 같은 규칙이다.
  const line = /==((?:[^=`\s]|[^=`\s][^=`\n]*[^=`\s]))==/y;
  markdown.inline.ruler.before('emphasis', 'key_line', (state, silent) => {
    line.lastIndex = state.pos;
    const found = line.exec(state.src);
    if (!found || line.lastIndex > state.posMax) return false;
    const end = line.lastIndex, most = state.posMax;
    if (!silent) {
      state.push('strong_open', 'strong', 1).attrSet('class', 'key-line');
      state.pos += 2;
      state.posMax = end - 2;
      state.md.inline.tokenize(state);
      state.posMax = most;
      state.push('strong_close', 'strong', -1);
    }
    state.pos = end;
    return true;
  });
  // 그래프에 나온 이름은 글 어디서나 같은 색. 글을 통째로 한 번 읽을 때(env가 비어 있을 때) 정하고, 문단마다 그릴 때는 그것을 따른다.
  markdown.core.ruler.push('tones', ({tokens, env}) => {
    env.tones ??= tonesOf(tokens.filter(token => token.type === 'fence' && /^chart(\s|$)/.test(token.info.trim())).map(token => token.content));
  });
  const render = markdown.render.bind(markdown);
  markdown.render = (source, env = {}) => { const html = render(source, env); return paintNames(html, env.tones); };
  markdown.renderer.rules.plain_table = (tokens, index) => plainTable(tokens[index].content, {edit});
  return markdown;
}
