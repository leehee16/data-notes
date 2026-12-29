// ```mermaid: 순서도(flowchart)와 그 밖의 Mermaid 그림.
// 그리는 코드(Mermaid)는 무거워서 그림이 있는 글에서만 부르는 쪽이 불러와 readyFlow로 넘긴다(수식과 같은 방식). 그 전에는 적은 글자가 코드 상자로 보인다.
import { esc } from './block-text.js';
import { codeBox } from './block-code.js';

const CONFIG = {startOnLoad:false, securityLevel:'strict', theme:'base', fontFamily:'Pretendard', fontSize:13,
  flowchart:{nodeSpacing:16, rankSpacing:30, padding:8, wrappingWidth:170}};
let mermaid = null;

export const hasFlow = text => /^ {0,3}(?:```|~~~) *mermaid(\s|$)/m.test(text);
// 글 안의 그림 종류를 읽어, 그 종류를 그릴 코드를 미리 불러 둔다. 다음부터는 바로(sync) 그린다.
export async function readyFlow(library, sources) {
  library.initialize(CONFIG);
  const types = sources.flatMap(source => { try { return [library.detectType(source)]; } catch { return []; } });
  await library.preload({types:[...new Set(types)], themes:['base']});
  mermaid = library;
}
export const flowSources = text => [...text.matchAll(/^ {0,3}(?:```|~~~) *mermaid[^\n]*\n([\s\S]*?)^ {0,3}(?:```|~~~)/gm)].map(found => found[1]);

// 순서도의 칸은 화살표만 보고 칠한다: 들어오는 선이 없으면 시작, 두 곳 이상으로 갈라지면 갈림, 나가는 선이 없으면 끝, 나머지는 단계.
// 글에 색(style, classDef)을 직접 적은 칸은 그대로 둔다.
const ROLES = ['start', 'step', 'branch', 'end'];
export function paintRoles(svg) {
  const next = new Map(), reached = new Set();
  for (const [, from, to] of svg.matchAll(/data-ast="e:([^"]+?)&gt;([^"#]+)(?:#\d+)?"/g)) {
    next.set(from, (next.get(from) ?? new Set()).add(to));
    reached.add(to);
  }
  const role = id => {
    const out = next.get(id)?.size ?? 0;
    if (!reached.has(id)) return out ? 'start' : 'step';
    return out > 1 ? 'branch' : out ? 'step' : 'end';
  };
  const used = new Set();
  const painted = svg.replace(/(<g class="node [^"]*" data-id="[^"]*" data-ast="n:([^"]*)")([^>]*>)(<[^>]*>)/g, (all, head, id, rest, shape) => {
    if (!shape.includes('fill="var(--_mb)"')) return all;
    used.add(role(id));
    return `${head} data-role="${role(id)}"${rest}${shape}`;
  });
  return {svg:painted, roles:ROLES.filter(name => used.has(name))};
}

// md: ```mermaid 안의 글. edit이면 왜 못 그렸는지 아래에 적는다(글 관리에서만).
export function flow(text, {edit = false} = {}) {
  const waiting = `<div class="flow-wait" data-source="${esc(text)}" data-edit="${edit ? 1 : ''}">${codeBox('mermaid', text)}</div>\n`;
  if (!mermaid) return waiting;
  let drawn;
  try { drawn = mermaid.renderSync(text); }
  catch (error) {
    if (error?.code === 'NOT_LOADED') return waiting;
    const line = Number.isInteger(error?.line) ? `${error.line}째 줄을 ` : '';
    return codeBox('mermaid', text) + (edit ? `<p class="blk-hint">${line}읽지 못해 글자 그대로 보여요.</p>\n` : '');
  }
  const {svg, roles} = drawn.diagramType.startsWith('flowchart') ? paintRoles(drawn.svg) : {svg:drawn.svg, roles:[]};
  // 그림 아래 색 이름. 글자는 CSS가 그린다.
  const legend = roles.length > 1 ? `<div class="flow-legend" aria-hidden="true">${roles.map(name => `<span data-role="${name}"></span>`).join('')}</div>` : '';
  return `<figure class="flow">${legend}<div class="flow-canvas" role="button" tabindex="0" aria-label="그림 크게 보기">${svg}</div></figure>\n`;
}
