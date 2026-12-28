import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import MarkdownIt from 'markdown-it';
import { inline } from '../admin/features/editor/blocks.js';
import { applyRules } from '../admin/features/editor/markdown-rules.js';
import { drawLinks, linkingSentence, linkText, unlinked } from '../admin/features/editor/post-link.js';
import { publishedBody } from '../lib/published.js';

// 화면에서는 app/design이 admin/design 자리에 놓인다(scripts/admin-assets.mjs)
registerHooks({resolve:(name, from, next) => next(name.replace(/^\.\.\/\.\.\/design\//, '../../../app/design/'), from)});
const { createPostTitles } = await import('../admin/features/editor/post-titles.js');

const a = '962c3005-b5c4-5b0c-b5d9-b810a6abd607', b = '697d228e-4cb1-543e-8a83-e25e870adc76';
const link = `[[${a} 물 가설과 검증]]`;
const draw = (text, edit) => applyRules(new MarkdownIt({html:false, linkify:true}), 'https://hojinlee.com/', {edit}).render(text);

test('글 링크는 번호와 제목으로 그리고, 코드 속의 것은 글자 그대로다', () => {
  assert.equal(draw(`앞의 **${link}**.`), `<p>앞의 <strong><a data-post="${a}">물 가설과 검증</a></strong>.</p>\n`);
  assert.equal(draw('`' + link + '`'), `<p><code>${link}</code></p>\n`);
  assert.equal(inline(link + ' 참고'), `<a data-post="${a}">물 가설과 검증</a> 참고`);
  assert.equal(draw('| 글 |\n| --- |\n| ' + link + ' |').match(/data-post/g).length, 1);
  assert.equal(draw('[보통](https://a.b) [[1]](https://a.b)').includes('data-post'), false);
});
test('제목만 적은 것은 글 관리에서만 표시한다', () => {
  assert.match(draw('[[없는 글]]', true), /<a data-post="">\[\[없는 글\]\]<\/a>/);
  assert.equal(draw('[[없는 글]]'), '<p>[[없는 글]]</p>\n');
});
test('넣는 글자는 링크와 표를 끊지 않는다', () => {
  assert.equal(linkText({id:a, title:'[1부] 값 | 이름'}), `[[${a} 1부 값 이름]]`);
  assert.equal(linkText({id:a, title:'[]'}), `[[${a} 글]]`);
  assert.equal(unlinked(`${link}과 [[없는 글]]`), '물 가설과 검증과 [[없는 글]]');
});
test('백링크에는 이은 문장만 보인다', () => {
  assert.equal(linkingSentence(`첫 문장이에요. ${link}에서 봤어요. 끝 문장이에요.`, a), `${link}에서 봤어요.`);
  assert.equal(linkingSentence(`- 하나\n- 둘 ${link}`, a), `- 둘 ${link}`);
});
test('그린 링크에는 지금 제목과 주소가 붙고, 휴지통의 글은 열리지 않는다', () => {
  const node = (id, textContent) => ({dataset:{post:id}, textContent});
  const links = [node(a, '옛 제목'), node(b, '버린 글'), node('0', '모르는 글'), node('', '[[없는 글]]')];
  const posts = {[a]:{title:'지금 제목'}, [b]:{title:'버린 글', trashed:true}};
  drawLinks({querySelectorAll:() => links}, id => posts[id], title => title + '?');
  assert.deepEqual(links.map(({textContent, href, dataset}) => [textContent, href, dataset.tag]), [
    ['지금 제목', '/admin/?view=editor&read=' + a, undefined], ['버린 글', undefined, '휴지통'], ['모르는 글', undefined, undefined], ['[[없는 글]]', undefined, '없는 글?']]);
});
test('이을 글에서 휴지통과 쓰고 있는 글은 빠진다', async () => {
  const rows = [{id:a, title:'물 가설과 검증'}, {id:b, title:'버린 물', trashed_at:'2026-12-28'}, {id:'c', title:'물은 며칠마다 떨어지나'}, {id:'d', title:'같은 제목'}, {id:'e', title:'같은 제목 '}];
  const query = new Proxy({}, {get:(_, name) => name === 'then' ? done => done({data:rows.map(row => ({trashed_at:null, categories:null, publications:null, ...row}))}) : () => query});
  const titles = createPostTitles({schema:() => ({from:() => query})}, 'me', () => {});
  await titles.read();
  assert.deepEqual(titles.find('물').map(({id}) => id), [a, 'c']);
  titles.writing(a);
  assert.deepEqual(titles.find('물').map(({id}) => id), ['c']);
  assert.equal(titles.named('같은 제목').length, 2);
  assert.notEqual(titles.problem('같은 제목'), titles.problem('없는 글'));
});
test('방문자에게는 제목만 글자로 나간다', () => {
  const shown = publishedBody({paragraphs:[`앞의 ${link}`], publication_comments:[], publication_images:[], publication_query_results:[]});
  assert.equal(JSON.stringify(shown).includes(a), false);
  assert.match(JSON.stringify(shown), /앞의 물 가설과 검증/);
});
