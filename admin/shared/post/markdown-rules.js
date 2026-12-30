// 글을 그리는 규칙 하나. 편집 미리보기·글 읽기(브라우저)와 공개 글(서버)이 같이 쓴다.
import { askName } from './comment-logic.js';
import { linkPattern, titlePattern } from './post-link.js';
import { entityRefPattern } from './entity-ref.js';
import { codeBox, flow, isData, paintNames, plainTable, renderBlock, tonesOf } from './blocks.js';

// edit: 글 관리에서 그릴 때. 요소를 잘못 적은 곳을 알려 준다.
export function applyRules(markdown, base, {edit = false} = {}) {
  markdown.disable('image');
  markdown.set({breaks:true}); // 줄바꿈 하나는 문단 안 줄바꿈으로 보인다. 문단은 빈 줄에서 나뉜다.
  markdown.validateLink = href => {
    try { return ['https:', 'http:'].includes(new URL(href, base).protocol); }
    catch { return false; }
  };
  // ```ask 이름 → 질문과 답을 쓰는 줄. 답은 글 읽기 화면에서 쓴다.
  // ```종류 제목 → 글에 넣는 요소(blocks.js). ```mermaid → 그림. 나머지는 보통 코드 상자다.
  markdown.renderer.rules.fence = (tokens, index, options, env) => {
    const token = tokens[index], fence = () => codeBox(token.info, token.content);
    if (askName(token.info)) return `<div class="ask"><p class="ask-question">${markdown.utils.escapeHtml(token.content.trim())}</p><div class="ask-line"></div></div>\n`;
    if (/^ *mermaid(\s|$)/.test(token.info)) return flow(token.content, {edit});
    if (isData(token.info) && !token.meta?.alone) return fence() + (edit ? '<p class="blk-hint">데이터는 앞뒤로 한 줄씩 비우고, 다른 상자나 목록 밖에 넣어요.</p>\n' : '');
    const block = renderBlock(token.info, token.content, {edit, md:text => markdown.render(text, {...env, inside:true, entities:undefined}), images:env?.images, tones:env?.tones, result:env?.result});
    return block?.html ?? fence() + (block?.hint ?? '');
  };
  // 데이터 상자가 혼자 한 문단인지. 문단을 나누는 규칙은 DB의 blog.split_paragraphs와 같다.
  markdown.core.ruler.push('data_alone', state => {
    if (state.env?.inside) return;
    const lines = state.src.split('\n'), free = line => line === undefined || !line.trim() || /^#{1,6}\s/.test(line);
    for (const token of state.tokens) if (token.type === 'fence' && !token.level && isData(token.info)) token.meta = {alone:free(lines[token.map[0] - 1]) && free(lines[token.map[1]])};
  });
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
  // [[글 번호 제목]] → 글 링크. 지금 제목과 주소는 화면이 단다(post-link.js의 drawLinks). 제목만 적은 [[제목]]은 글 관리에서만 표시해 둔다.
  const linked = linkPattern('y'), titled = titlePattern('y');
  markdown.inline.ruler.before('link', 'post_link', (state, silent) => {
    linked.lastIndex = titled.lastIndex = state.pos;
    const found = linked.exec(state.src) ?? (edit ? titled.exec(state.src) : null);
    if (!found || state.pos + found[0].length > state.posMax) return false;
    if (!silent) {
      const id = found[2] ? found[1] : '', inLink = state.linkLevel > 0;
      if (!inLink) state.push('link_open', 'a', 1).attrSet('data-post', id);
      state.push('text', '', 0).content = found[2] ?? found[0];
      if (!inLink) state.push('link_close', 'a', -1);
    }
    state.pos += found[0].length;
    return true;
  });
  // ((ref:엔티티 번호)) → 엔티티 이름. 이름은 env.entities(번호 → 엔티티)에서 읽고, 없으면 열 수 없는 참조로 표시한다.
  // 공개 글(edit=false)에는 쓰지 않는다(#286). 코드 안의 글자는 inline 규칙이 돌지 않아 그대로 남는다.
  if (edit) {
    // 글자 읽기는 원래 '('에서 멈추지 않아 ((ref:...))를 inline 규칙이 보지 못한다. 괄호에서도 멈추게 한다.
    // markdown-it의 text 규칙과 같은 글자 목록에 괄호만 더했다.
    const stop = /[\n!#$%&*+\-:<=>@\[\\\]^_`{}~()]/;
    markdown.inline.ruler.at('text', (state, silent) => {
      let pos = state.pos;
      while (pos < state.posMax && !stop.test(state.src[pos])) pos++;
      if (pos === state.pos) return false;
      if (!silent) state.pending += state.src.slice(state.pos, pos);
      state.pos = pos;
      return true;
    });
    const entity = entityRefPattern('y');
    markdown.inline.ruler.before('link', 'entity_ref', (state, silent) => {
      if (!state.env?.entities) return false; // 엔티티 표를 넘기지 않은 글(공개 글·코드 상자 속)은 글자 그대로 둔다
      entity.lastIndex = state.pos;
      const found = entity.exec(state.src);
      if (!found || state.pos + found[0].length > state.posMax) return false;
      if (!silent) {
        const id = found[1], known = state.env.entities.get(id);
        const token = state.push('entity_ref', '', 0);
        token.meta = {id, known:Boolean(known), name:known?.name ?? '', interactive:state.linkLevel === 0};
      }
      state.pos += found[0].length;
      return true;
    });
    markdown.renderer.rules.entity_ref = (tokens, index) => {
      const {id, known, name, interactive} = tokens[index].meta, esc = markdown.utils.escapeHtml;
      if (!known) return `<span class="entity-ref" data-entity-missing>볼 수 없는 참조</span>`;
      if (!interactive) return `<span class="entity-ref">${esc(name)}</span>`;
      return `<button type="button" class="entity-ref" data-entity="${esc(id)}">${esc(name)}</button>`;
    };
  }
  // 그래프에 나온 이름은 글 어디서나 같은 색. 글을 통째로 한 번 읽을 때(env가 비어 있을 때) 정하고, 문단마다 그릴 때는 그것을 따른다.
  markdown.core.ruler.push('tones', ({tokens, env}) => {
    env.tones ??= tonesOf(tokens.filter(token => token.type === 'fence' && /^chart(\s|$)/.test(token.info.trim())).map(token => token.content));
  });
  const render = markdown.render.bind(markdown);
  markdown.render = (source, env = {}) => { const html = render(source, env); return paintNames(html, env.tones); };
  markdown.renderer.rules.plain_table = (tokens, index, options, env) => plainTable(tokens[index].content, {edit, entities:env?.entities});
  return markdown;
}
