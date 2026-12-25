import test from 'node:test';
import assert from 'node:assert/strict';
import MarkdownIt from 'markdown-it';
import { applyRules } from '../admin/features/editor/markdown-rules.js';
import { blockLabel, drawLine, readQuery, readSchema, readTable } from '../admin/features/editor/blocks.js';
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
  for (const kind of ['key', 'note', 'warn', 'table', 'chart', 'number', 'query', 'schema']) {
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
  for (const kind of ['key', 'schema', 'query', 'table', 'chart', 'number']) assert.match(write.render('```' + kind + '\n```'), /blk-hint/, kind);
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

test('남긴 것 목록에서는 요소를 이름과 제목으로 부른다', () => {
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
