import test from 'node:test';
import assert from 'node:assert/strict';
import MarkdownIt from 'markdown-it';
import { lineBreak } from '../admin/features/editor/line-breaks.js';
import { applyRules } from '../admin/shared/post/markdown-rules.js';

// '|'가 커서. 눌러 본 뒤의 글을 돌려준다. 편집기에 맡기면 null.
function press(written, options) {
  const from = written.indexOf('^'), doc = written.replace('^', '');
  const change = lineBreak(doc, from, from, options);
  if (!change) return null;
  return doc.slice(0, change.from) + change.insert + '^' + doc.slice(change.to);
}
const soft = written => press(written, {soft:true});

test('Enter는 새 문단, Shift+Enter는 문단 안 줄바꿈', () => {
  assert.equal(press('첫 문장.^'), '첫 문장.\n\n^');
  assert.equal(press('앞^뒤'), '앞\n\n^뒤');
  assert.equal(soft('첫 문장.^'), '첫 문장.\n^');
  assert.equal(press('## 제목^'), '## 제목\n\n^');
  assert.equal(press('첫 문단.\n\n둘째^\n\n셋째'), '첫 문단.\n\n둘째\n\n^\n\n셋째');
});

test('빈 줄과 줄 맨 앞의 Enter는 편집기에 맡긴다', () => {
  for (const written of ['^', '문단\n\n^', '^문단', '앞 줄\n^뒷 줄']) assert.equal(press(written), null);
});

test('목록은 이어 쓰고, 빈 항목에서 끝내면 빈 줄이 남는다', () => {
  assert.equal(press('- 하나^'), null);
  assert.equal(press('1. 하나\n2. 둘^'), null);
  assert.equal(press('- 하나\n- 둘\n- ^'), '- 하나\n- 둘\n\n^');
  assert.equal(soft('- 하나^'), '- 하나\n  ^');
  assert.equal(soft('10. 열^'), '10. 열\n    ^');
  assert.equal(soft('- 하나\n  이어서^'), '- 하나\n  이어서\n  ^');
});

test('인용, 코드, 표, 데이터 상자의 Enter는 그대로다', () => {
  for (const written of ['> 인용^', '```\ncode^\n```', '```sql\nselect 1^', '```chart 빌린 책^\n```', '| a | b |^', 'a | b\n--|--\n1 | 2^', '    들여쓴 코드^'])
    assert.equal(press(written), null, written);
  assert.equal(soft('> 인용^'), '> 인용\n> ^');
  assert.equal(soft('```\ncode^\n```'), null);
});

test('글을 쓰는 상자 안과 상자를 닫은 줄에서는 문단 규칙을 따른다', () => {
  assert.equal(press('```note 참고\n첫 말^\n```'), '```note 참고\n첫 말\n\n^\n```');
  assert.equal(press('```key\n1. 하나^\n```'), null);
  assert.equal(press('```\ncode\n```^'), '```\ncode\n```\n\n^');
});

test('줄바꿈 하나는 <br>로, 빈 줄은 문단으로 그린다', () => {
  const markdown = applyRules(new MarkdownIt({html:false}), 'https://site.test/');
  assert.equal(markdown.render('첫 줄\n둘째 줄\n\n다음 문단'), '<p>첫 줄<br>\n둘째 줄</p>\n<p>다음 문단</p>\n');
});
