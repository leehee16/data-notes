// 보통 코드 상자: 언어 이름, 복사 버튼, 색칠. 쿼리 상자의 SQL도 여기 규칙으로 칠한다.
// 보이는 글자는 적은 그대로다(코멘트 자리를 글자로 셈한다). 이름과 버튼 글자는 CSS(blocks.css)가 그린다.
import { esc } from './block-text.js';

// 칠하는 종류: c 주석, s 글자 값, k 키워드, f 함수·옵션·키, n 숫자. 앞에 적은 규칙이 먼저 잡는다.
const words = list => new RegExp(String.raw`(?<![\w.$])(?:${list})(?![\w$])`);
const NUMBER = /(?<![\w.$])\d+(?:\.\d+)?(?![\w$])/;
const QUOTED = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/;
const rules = (flags, list) => new RegExp(list.map(([kind, rule]) => `(?<${kind}>${rule.source})`).join('|'), flags);
const LANGUAGES = {
  sql:rules('gi', [['c', /--[^\n]*|\/\*[\s\S]*?\*\//], ['s', /'(?:[^']|'')*'/],
    ['k', words('with|recursive|select|distinct|from|join|left|right|inner|outer|full|cross|lateral|on|using|where|and|or|not|in|is|null|as|case|when|then|else|end|group|by|having|order|asc|desc|limit|offset|union|all|insert|into|values|update|set|delete|create|alter|add|constraint|table|view|index|primary|foreign|key|references|unique|check|default|returning|over|partition|window|filter|between|exists|like|interval|conflict|do|nothing|if')],
    ['f', /(?<![\w.$])[a-z_]\w*(?=\()/], ['n', NUMBER]]),
  bash:rules('gm', [['c', /(?<![^\s;])#[^\n]*/], ['s', /"(?:\\.|[^"\\])*"|'[^']*'|https?:\/\/[^\s"'|)]+/],
    ['k', /(?<=(?:^|[|;&]|\$\()[ \t]*)[A-Za-z_][\w.-]*(?=[ \t]|$|[|;&)])/], ['f', /(?<=\s)--?[A-Za-z][\w-]*/], ['n', /(?<![\w./-])\d+(?![\w./-])/]]),
  json:rules('g', [['f', /"(?:\\.|[^"\\\n])*"(?=\s*:)/], ['s', /"(?:\\.|[^"\\\n])*"/], ['k', words('true|false|null')], ['n', /(?<![\w.])-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w.])/]]),
  yaml:rules('gm', [['c', /(?<!\S)#[^\n]*/], ['f', /(?<=^[ \t]*(?:-[ \t]+)?)[^\s#:'"-][^:\n#]*(?=:(?:\s|$))/], ['s', QUOTED], ['k', words('true|false|null')], ['n', /(?<=[:-][ \t]+)-?\d+(?:\.\d+)?(?=[ \t]*$)/]]),
  js:rules('g', [['c', /\/\/[^\n]*|\/\*[\s\S]*?\*\//], ['s', /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/],
    ['k', words('const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|new|class|extends|import|export|from|default|async|await|try|catch|finally|throw|typeof|instanceof|in|of|this|null|undefined|true|false|interface|type')],
    ['f', /(?<![\w$])[A-Za-z_$][\w$]*(?=\()/], ['n', NUMBER]]),
  python:rules('g', [['c', /#[^\n]*/], ['s', /"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/],
    ['k', words('def|return|if|elif|else|for|while|break|continue|pass|class|import|from|as|with|try|except|finally|raise|lambda|yield|async|await|in|is|not|and|or|None|True|False|global|nonlocal|assert|del')],
    ['f', /(?<![\w$])[A-Za-z_]\w*(?=\()/], ['n', NUMBER]]),
};
const SAME = {psql:'sql', postgresql:'sql', sh:'bash', shell:'bash', zsh:'bash', jsonc:'json', yml:'yaml', javascript:'js', jsx:'js', mjs:'js', ts:'js', tsx:'js', typescript:'js', py:'python'};
const NAMES = {sql:'SQL', psql:'SQL', postgresql:'SQL', bash:'Bash', sh:'Shell', shell:'Shell', zsh:'Zsh', json:'JSON', jsonc:'JSON', yaml:'YAML', yml:'YAML', js:'JavaScript', javascript:'JavaScript',
  jsx:'JSX', mjs:'JavaScript', ts:'TypeScript', tsx:'TSX', typescript:'TypeScript', py:'Python', python:'Python', markdown:'Markdown', md:'Markdown', mermaid:'Mermaid', powershell:'PowerShell', text:'', txt:''};
const pick = (map, name) => Object.hasOwn(map, name) ? map[name] : undefined;

// 글자 → 색을 입힌 HTML. 모르는 언어는 글자 그대로.
export function paintCode(text, language) {
  const rule = pick(LANGUAGES, pick(SAME, language) ?? language);
  if (!rule) return esc(text);
  let html = '', at = 0;
  for (const found of text.matchAll(rule)) {
    const kind = Object.keys(found.groups).find(name => found.groups[name] !== undefined);
    html += esc(text.slice(at, found.index)) + `<span class="hl-${kind}">${esc(found[0])}</span>`;
    at = found.index + found[0].length;
  }
  return html + esc(text.slice(at));
}
// ```언어 → 코드 상자
export function codeBox(info, text) {
  const written = info.trim().split(/\s+/)[0] ?? '', language = written.toLowerCase();
  const name = pick(NAMES, language) ?? written;
  return `<figure class="code-box" data-lang="${esc(name)}"><button type="button" class="code-copy" aria-label="코드 복사"></button>` +
    `<pre><code>${paintCode(text, language)}</code></pre></figure>\n`;
}
