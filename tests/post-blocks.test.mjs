import test from 'node:test';
import assert from 'node:assert/strict';
import MarkdownIt from 'markdown-it';
import { applyRules } from '../admin/features/editor/markdown-rules.js';
import katex from 'katex';
import { blockLabel, drawLine, fitErd, hasMath, plainWords, readChart, readQuery, readSchema, readTable, useTex } from '../admin/features/editor/blocks.js';
import { blockList, insertion, placeFor } from '../admin/features/editor/block-list.js';
import { brief } from '../admin/features/editor/comment-logic.js';

const make = edit => applyRules(new MarkdownIt({html:false}), 'https://site.test/', {edit});
const write = make(true), open = make(false);
const fence = (head, body) => '```' + head + '\n' + body + '\n```';
const count = (html, piece) => html.split(piece).length - 1;

test('표: 열의 종류를 값에서 읽는다', () => {
  const table = readTable('| 빵 | 값 | 구운 날 | 메모 |\n| **소금빵** | 3,200원 | 2026-12-01 | null |\n| 식빵 | -4.5% | 2026-12-02 | |');
  assert.deepEqual(table.cols.map(col => col.kind), ['text', 'number', 'date', 'text']);
  assert.deepEqual(table.rows.map(row => [...row]), [['**소금빵**', '3,200원', '2026-12-01', null], ['식빵', '-4.5%', '2026-12-02', '']]);
  assert.deepEqual(table.rows.map(row => row.strong), [true, false]);
  assert.deepEqual(readTable('| a | b |\n| 1 |').bad, ['1째 줄의 칸이 1개예요. 제목 줄은 2개예요.']);
  assert.deepEqual([...readTable('| a \\| b | c |\n|---|--:|\n| x | y |').cols].map(col => [col.name, col.align]), [['a | b', ''], ['c', 'end']]);
});

test('보통 마크다운 표도 같은 모양이고, 목록과 인용 안의 표는 그대로다', () => {
  const html = open.render('앞\n\n| 이름 | 수 |\n| --- | --- |\n| [링크](https://e.test) | 10 |\n\n뒤');
  assert.match(html, /^<p>앞<\/p>\n<figure class="blk" data-blk="table"/);
  assert.match(html, /<a href="https:\/\/e\.test">링크<\/a>/);
  assert.match(html, /<\/figure>\n<p>뒤<\/p>/);
  assert.doesNotMatch(open.render('> | a | b |\n> | --- | --- |\n> | 1 | 2 |'), /blk/);
});

test('줄이 많으면 여덟 줄만, 한 줄이면 세로로, 0줄이면 제목 줄만', () => {
  const rows = n => Array.from({length:n}, (_, i) => `| ${i} | ${i * 2} | x |`).join('\n');
  const html = n => open.render(fence('table 제목', '| a | b | c |\n' + rows(n)));
  assert.equal(count(html(10), '<tr>'), 11);
  assert.equal(count(html(300), '<tr>'), 9);
  assert.match(html(300), /300줄 모두 보기/);
  assert.match(html(1), /<dl class="blk-record">/);
  assert.match(html(0), /<th [^>]*>a<\/th>[\s\S]*나온 줄이 없어요/);
});

test('본문의 HTML과 나쁜 주소는 글자로만 남는다', () => {
  for (const kind of ['key', 'note', 'warn', 'table', 'chart', 'number', 'query', 'schema', 'math']) {
    const html = open.render(fence(kind + ' <img src=x onerror=1>', '| <script>a</script> | [x](javascript:alert(1)) |\n| "><b>1</b> | 2 |'));
    assert.doesNotMatch(html, /<img|<script|href="javascript|"><b>1/, kind);
  }
});

test('콜아웃 안에서는 글이 그대로 그려진다', () => {
  assert.match(open.render(fence('note', '**굵게** [가][a]\n\n- 하나') + '\n\n[a]: https://e.test'), /<span>참고<\/span>[\s\S]*<strong>굵게<\/strong> <a href="https:\/\/e\.test">가<\/a>[\s\S]*<li>하나<\/li>/);
  assert.match(open.render(fence('warn 뜨거워요', '조심')), /<span>뜨거워요<\/span>/);
});

test('쿼리: SQL과 결과를 나누고, 열 줄이 넘는 SQL은 팝업에 둔다', () => {
  assert.deepEqual(readQuery('select 1 -- 하나\n---\n| a |\n| 1 |').table.rows.map(row => [...row]), [['1']]);
  assert.equal(readQuery('select 1').table, null);
  const sql = Array.from({length:12}, (_, i) => `-- ${i}`).join('\n');
  assert.doesNotMatch(open.render(fence('query', sql + '\n---\n| a |\n| 1 |')), /<pre/);
  assert.match(open.render(fence('query', sql + '\n---\n| a |\n| 1 |')), /SQL 12줄 보기/);
  assert.match(open.render(fence('query', sql)), /<pre class="blk-sql"/);
});

test('구조: 칼럼과 이어짐을 읽고, 없는 표를 가리키면 알려 준다', () => {
  const read = readSchema('shop.book: 책\n- id bigint pk: 번호\nloan\n- id bigint pk\n- book_id bigint null > shop.book.id: 빌린 책\n- card_id bigint > card.id\n- until timestamptz');
  assert.deepEqual(read.tables[0].columns[0], {name:'id', type:'bigint', pk:true, empty:false, unique:false, to:null, note:'번호'});
  assert.deepEqual(read.links, [{from:'loan', to:'shop.book', fromColumns:['book_id'], toColumns:['id'], one:false}]);
  assert.deepEqual(read.bad, ['loan.card_id: 가리키는 표 card이(가) 없어요.']);
  const html = open.render(fence('schema 책방', 'book\n- id bigint pk\nloan\n- book_id bigint > book.id'));
  assert.equal(count(html, 'data-entity='), 2);
  assert.match(open.render(fence('schema', 'book: 책\n- id bigint pk')), /blk-columns/);
});

test('그래프: 첫 열이 날짜면 선, 아니면 막대, 숫자가 없으면 표', () => {
  const line = open.render(fence('chart', '| 달 | 수 |\n| 2026-01 | 3 |\n| 2026-02 | null |\n| 2026-03 | 5 |'));
  assert.match(line, /class="blk-plot"/);
  assert.doesNotMatch(line, /NaN|undefined/);
  assert.match(open.render(fence('chart', '| 이름 | 수 |\n| 가 | -3 |\n| 나 | null |')), /data-minus[\s\S]*null/);
  assert.match(write.render(fence('chart', '| 이름 | 사람 |\n| 가 | 나 |')), /data-blk="table"[\s\S]*숫자 열이 없어서 표로 그렸어요/);
  const plan = drawLine(readTable('| 날 | 수 |\n| 2026-01-01 | 1 |\n| 2026-01-02 | 1 |\n| 2026-01-11 | 1 |'), 400, 1);
  assert.equal(plan.at, 1);
  assert.ok((plan.xs[2] - plan.xs[1]) / (plan.xs[1] - plan.xs[0]) > 8.9, '날짜 사이 간격대로 벌린다');
});

test('잘못 적은 곳은 글 관리에서만 알린다', () => {
  const wrong = fence('tabel 제목', '| a |\n| 1 |');
  assert.match(write.render(wrong), /<pre>[\s\S]*모르는 이름이에요: tabel\. table를 쓰려던 건가요\?/);
  assert.doesNotMatch(open.render(wrong), /blk-hint/);
  for (const code of ['sql', 'js', 'python', 'constructor', '']) assert.doesNotMatch(write.render(fence(code, 'x')), /blk/, code);
  for (const kind of ['key', 'schema', 'query', 'table', 'chart', 'number', 'math']) assert.match(write.render('```' + kind + '\n```'), /blk-hint/, kind);
});

test('골라 넣기: 앞뒤로 한 줄씩 비우고, 넣은 예시가 골라진다', () => {
  const pick = kind => blockList.find(block => block.kind === kind);
  const put = (kind, before, after, selected) => { const added = insertion(pick(kind), {before, after, selected}, () => '질문-abc'); return [before + added.insert + after, added.insert.slice(added.from, added.to)]; };
  assert.deepEqual(put('key', '앞', '뒤'), ['앞\n\n```key\n이 글에서 하나만 남긴다면 이 문장.\n```\n\n뒤', '이 글에서 하나만 남긴다면 이 문장.']);
  assert.deepEqual(put('note', '앞\n\n', '\n\n뒤', '고른 글'), ['앞\n\n```note\n고른 글\n```\n\n뒤', '고른 글']);
  assert.equal(put('ask', '', '')[0], '```ask 질문-abc\n어떻게 생각하세요?\n```\n\n');
  assert.match(put('table', '앞 ', '', '고른 글')[0], /^앞 고른 글\n\n```table 제목\n/);
  for (const block of blockList) assert.doesNotMatch(write.render(put(block.kind, '', '')[0]), /blk-hint/, block.kind);
});

test('코멘트 목록에서는 요소를 이름과 제목으로 부른다', () => {
  assert.equal(blockLabel(fence('table 팔린 빵', '| a |')), '표 · 팔린 빵');
  assert.equal(blockLabel(fence('schema', 'a')), '구조');
  assert.equal(brief(fence('note', '콜아웃은 글로')), '콜아웃은 글로');
  assert.equal(brief(fence('sql', 'select 1')), 'select 1');
});

test('상자 안에서 고르면 그 상자 다음에 넣는다', () => {
  const doc = '앞\n\n```key\n요점\n```\n\n뒤', end = doc.indexOf('\n\n뒤');
  assert.deepEqual(placeFor(doc, 1, 1), {from:1, to:1});
  assert.deepEqual(placeFor(doc, doc.indexOf('요점'), doc.indexOf('요점') + 2), {from:end, to:end});
  assert.deepEqual(placeFor(doc, end, end), {from:end, to:end});
  assert.deepEqual(placeFor(doc, doc.length - 1, doc.length), {from:doc.length - 1, to:doc.length});
  assert.deepEqual(placeFor(doc, 0, doc.length), {from:3, to:3}); // 상자를 걸쳐 골랐으면 글을 지우지 않는다
  assert.deepEqual(placeFor('```key\n안 닫음', 9, 9), {from:11, to:11});
});

// 표 n개를 이어서 만든 구조. next(i): i번째 표가 가리키는 표의 번호들
const linked = (n, next) => readSchema(Array.from({length:n}, (_, i) => `t_${i}: 뜻 ${i}\n- id bigint pk` + next(i).map((to, k) => `\n- c${k} bigint > t_${to}.id`).join('')).join('\n'));
const shapes = {
  '네 단계':linked(4, i => i ? [i - 1] : []), '열두 단계':linked(12, i => i ? [i - 1] : []), '하나를 아홉이':linked(10, i => i ? [0] : []),
  '모두 앞의 표를':linked(9, i => Array.from({length:i}, (_, k) => k)), '돌고 돈다':linked(6, i => [(i + 1) % 6]), '자기를':linked(5, i => i ? [i - 1, i] : [0]),
  '이어짐 없음':linked(3, () => []), '따로 두 무리':linked(8, i => i % 4 ? [i - 1] : []), '넓고 깊게':linked(30, i => i ? [Math.floor((i - 1) / 3)] : []),
};

test('구조 그림은 어떤 이어짐이든 폭을 넘지 않고, 칸끼리 겹치지 않는다', () => {
  for (const [name, {tables, links}] of Object.entries(shapes)) for (const width of [300, 341, 520, 680, 1000]) {
    const plan = fitErd(tables, links, width);
    assert.ok(plan.width <= width, `${name} ${width}: ${plan.width}`);
    for (const node of plan.nodes) assert.ok(node.x >= 0 && node.x + node.w <= plan.width + .5 && node.y + node.h <= plan.height + .5, `${name} ${width} ${node.id}`);
    for (const [i, a] of plan.nodes.entries()) for (const b of plan.nodes.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${name} ${width} ${a.id} ${b.id}`);
    if (plan.rows) for (const {d} of plan.edges) assert.doesNotMatch(d, /-\d|NaN/, `${name} ${width}`);
    assert.equal(plan.nodes.length, name === '이어짐 없음' ? 0 : tables.length);
  }
  assert.ok(!fitErd(...Object.values(linked(2, i => i ? [0] : [])).slice(0, 2), 341).rows, '들어가면 옆으로 펼친 그림 그대로');
});

test('그래프: x: number는 실제 거리, x: log는 같은 배수가 같은 거리', () => {
  const at = (x, rows) => { const {table, axis} = readChart(`x: ${x}\n| 양 | 값 |\n` + rows.map((v, i) => `| ${v} | ${i} |`).join('\n')); return drawLine(table, 400, null, axis).xs; };
  const near = (a, b) => assert.ok(Math.abs(a - b) < .01, `${a} ${b}`);
  const even = at('number', ['0', '10', '40']);
  near((even[2] - even[1]) / (even[1] - even[0]), 3);
  const log = at('log', ['0.01%', '0.1%', '10%']);
  near((log[2] - log[1]) / (log[1] - log[0]), 2);
  assert.deepEqual(at('number', ['40', '0', '10']), even, '적은 차례와 상관없이 작은 것부터');
  const html = open.render(fence('chart', 'x: log\n| 비율 | 값 |\n| 0.01% | 1 |\n| 1% | 5 |\n| 30% | 9 |'));
  assert.match(html, />0\.01%<[\s\S]*>0\.1%<[\s\S]*>1%<[\s\S]*>10%<[\s\S]*가로축: 비율 · 로그 눈금/);
  assert.doesNotMatch(html, /NaN|Infinity|undefined/);
  assert.doesNotMatch(open.render(fence('chart', 'x: number\n| 비율 | 값 |\n| 1 | 1 |\n| 2 | 5 |')), /로그/);
});

test('그래프: x:를 안 쓰면 전과 같고, 못 쓰는 x:는 알려 준다', () => {
  assert.match(open.render(fence('chart', '| 층 | 수 |\n| 1 | 3 |\n| 2 | 5 |')), /blk-bars/);
  assert.match(write.render(fence('chart', 'x: 로그\n| 층 | 수 |\n| 1 | 3 |\n| 2 | 5 |')), /blk-bars[\s\S]*number나 log를/);
  assert.match(write.render(fence('chart', 'x: number\n| 층 | 수 |\n| 지하 | 3 |\n| 2 | 5 |')), /blk-bars[\s\S]*숫자가 아닌 칸/);
  assert.match(write.render(fence('chart', 'x: log\n| 층 | 수 |\n| 0 | 3 |\n| 2 | 5 |')), /blk-plot[\s\S]*0보다 큰 숫자/);
});

test('수식: 그리는 코드가 오기 전에는 글자 그대로, 온 뒤에는 식으로, 틀리면 다시 글자로', () => {
  useTex(null);
  assert.match(write.render(fence('math 제목', 'a < b')), /<figure data-wait="edit" class="blk" data-blk="math"[\s\S]*<pre class="blk-tex-raw">a &lt; b<\/pre>/);
  useTex(katex);
  const html = open.render(fence('math', '확률 = 1 - (1 - p)^n + 5%\n\nx_가 = \\text{이미 감싼 글}'));
  assert.equal(count(html, 'class="blk-tex"'), 2);
  assert.doesNotMatch(html, /data-wait|blk-tex-raw/);
  assert.ok(count(html, 'katex-base') > 4, '= 와 + 뒤에서 줄을 바꿀 수 있게 나뉜다');
  const wrong = fence('math', 'x = 1\n\n\\frac{1');
  assert.match(open.render(wrong), /class="blk-tex"[\s\S]*<pre class="blk-tex-raw">\\frac\{1<\/pre>/);
  assert.doesNotMatch(open.render(wrong), /blk-hint/);
  assert.match(write.render(wrong), /2째 식을 읽지 못해/);
  assert.equal(plainWords('a% + 읽은 쪽 = \\text{쓴 쪽} \\%'), 'a\\% + \\text{읽은 쪽} = \\text{쓴 쪽} \\%');
  assert.doesNotMatch(open.render(fence('math', '\\href{javascript:alert(1)}{x} \\includegraphics{https://e.test/a.png}')), /<a |<img/);
  assert.ok(hasMath('```math 제목\nx\n```') && !hasMath('```mathematica\nx\n```') && !hasMath('math'));
});

test('형광펜: ==글==만 칠하고, 비교 기호와 코드는 그대로 둔다', () => {
  assert.equal(open.render('==**표의** 42%==다. a == b, `x==1`과 `y==2`'), '<p><strong class="key-line"><strong>표의</strong> 42%</strong>다. a == b, <code>x==1</code>과 <code>y==2</code></p>\n');
  assert.equal(brief('==**표의** 42%==다. a == b'), '표의 42%다. a == b');
});

test('그래프에 나온 두 이름은 글 어디서나 같은 색이고, 글자는 그대로다', () => {
  const chart = fence('chart', '| 달 | 섞인 칸 | 나란한 칸 | 셋째 |\n| 2026-01 | 3 | 1 | 2 |\n| 2026-02 | 4 | 2 | 2 |');
  const after = fence('chart', '| 이름 | 나란한 칸 | 섞인 칸 |\n| 가 | 3 | 1 |');
  const html = open.render(['섞인 칸에서는 뒤섞인 칸과 `섞인 칸`이 다르다. 섞인 칸막이.', '## 나란한 칸', fence('number', '5% | 나란한 칸'), chart, after].join('\n\n'));
  const toned = [...html.matchAll(/<span class="tone" data-tone="(\d)">([^<]*)<\/span>/g)].map(m => m[1] + m[2]);
  assert.deepEqual(toned, ['1섞인 칸', '2나란한 칸']);
  assert.match(html, /<h2>나란한 칸<\/h2>/);
  assert.match(html, /stroke:var\(--tone-1\)[\s\S]*blk-bars[\s\S]*background:var\(--tone-2\)[\s\S]*background:var\(--tone-1\)/, '둘째 그래프는 차례가 달라도 이름의 색을 따른다');
  assert.doesNotMatch(open.render('섞인 칸\n\n' + fence('chart', '| 달 | 섞인 칸 |\n| 2026-01 | 3 |\n| 2026-02 | 4 |')), /class="tone"|--tone/, '이름이 하나면 칠하지 않는다');
  const env = {};
  open.parse('섞인 칸\n\n' + chart, env);
  assert.match(open.render('섞인 칸은', env), /data-tone="1"/, '문단마다 그려도 글 전체의 색을 따른다');
});
