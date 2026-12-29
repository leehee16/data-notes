import test from 'node:test';
import assert from 'node:assert/strict';
import MarkdownIt from 'markdown-it';
import mermaid from 'mermaid';
import { applyRules } from '../admin/shared/post/markdown-rules.js';
import { flowSources, paintCode, readyFlow } from '../admin/shared/post/blocks.js';

const make = edit => applyRules(new MarkdownIt({html:false}), 'https://site.test/', {edit});
const open = make(false), write = make(true);
const fence = (head, body) => '```' + head + '\n' + body + '\n```';
// 화면에 보이는 글자
const shown = html => html.replace(/<[^>]*>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');

test('코드 상자: 색을 입혀도 보이는 글자는 적은 그대로다(코멘트 자리)', () => {
  const samples = {sql:"select sum(a) as n -- 합\nfrom t where s = '배송완료' and b > 10;", bash:'# 설치\ncurl -fsSL https://x.test/i.sh | bash\ncd my-dir && ls -20',
    json:'{"a": [1, -2.5e3, true, null, "x<y"]}', yaml:'name: ci # 이름\non:\n  - push\nretry: 3', js:'const a = `b ${c}`; // d\nf(1)', python:'def f(x):\n    return "a" # b', tabel:'<img src=x>'};
  for (const [language, text] of Object.entries(samples)) assert.equal(shown(open.render(fence(language, text))), text + '\n\n', language);
});

test('코드 상자: 언어 이름이 붙고, 종류마다 칠한다', () => {
  assert.match(open.render(fence('sql', 'select 1')), /<figure class="code-box" data-lang="SQL">[\s\S]*<span class="hl-k">select<\/span> <span class="hl-n">1<\/span>/);
  assert.match(paintCode("select count(*) from t -- x\nwhere a = 'b'", 'sql'), /hl-f">count<[\s\S]*hl-c">-- x<[\s\S]*hl-s">&#39;b&#39;</);
  assert.match(paintCode('curl -s https://a.test | bash # 끝', 'sh'), /hl-k">curl<[\s\S]*hl-f">-s<[\s\S]*hl-s">https:\/\/a\.test<[\s\S]*hl-k">bash<[\s\S]*hl-c"># 끝</);
  assert.match(open.render(fence('', 'x')), /data-lang=""[\s\S]*<pre><code>x\n<\/code><\/pre>/);
  assert.doesNotMatch(open.render(fence('<img onerror=1>', 'x')), /<img/);
  assert.equal(paintCode('a < b', 'text'), 'a &lt; b');
});

const chart = 'flowchart TD\n  A["시작<br/>두 줄"] --> B --> C{"갈림"}\n  C -->|예| D["<img src=x onerror=alert(1)>"]\n  C -->|아니오| E\n  D --> B\n  style E fill:#123456';

test('순서도: 그리는 코드를 넘기기 전에는 글자 그대로, 넘긴 뒤에는 그림이고 칸 색은 화살표를 따른다', async () => {
  const source = fence('mermaid', chart);
  assert.match(open.render(source), /^<div class="flow-wait" data-source="flowchart TD[\s\S]*<figure class="code-box" data-lang="Mermaid">/);
  assert.deepEqual(flowSources(source), [chart + '\n']);
  await readyFlow(mermaid, flowSources(source));
  const html = open.render(source);
  assert.match(html, /^<figure class="flow"><div class="flow-legend"/);
  const roles = Object.fromEntries([...html.matchAll(/data-ast="n:([A-E])"( data-role="(\w+)")?/g)].map(found => [found[1], found[3]]));
  assert.deepEqual(roles, {A:'start', B:'step', C:'branch', D:'step', E:undefined}); // 색을 직접 적은 E는 그대로
  assert.doesNotMatch(html, /<img|<script| onerror=|<foreignObject/);
  assert.match(open.render(fence('mermaid', 'flowchart TD\n A -->')), /^<figure class="code-box"/);
  assert.match(write.render(fence('mermaid', 'flowchart TD\n A -->')), /2째 줄을 읽지 못해/);
  assert.match(open.render(fence('mermaid', 'sequenceDiagram\n A->>B: 안녕')), /^<div class="flow-wait"/); // 아직 안 불러온 종류는 불러오길 기다린다
});
