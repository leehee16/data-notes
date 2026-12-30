import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import MarkdownIt from 'markdown-it';
import { inline } from '../admin/shared/post/blocks.js';
import { applyRules } from '../admin/shared/post/markdown-rules.js';
import { brief, plain } from '../admin/shared/post/comment-logic.js';
import { refText, useEntities } from '../admin/shared/post/entity-ref.js';

registerHooks({resolve:(name, from, next) => next(name.replace(/^\.\.\/\.\.\/design\//, '../../../app/design/'), from)});
const { createEntities } = await import('../admin/features/editor/post-entities.js');

const id = '962c3005-b5c4-5b0c-b5d9-b810a6abd607', gone = '697d228e-4cb1-543e-8a83-e25e870adc76';
const ref = refText(id);
const draw = text => applyRules(new MarkdownIt({html:false, linkify:true}), 'https://hojinlee.com/', {edit:true}).render(text);
const span = (number, name) => `<span class="entity-ref" data-ref="${number}">${name}</span>`;
const rows = [{id, name:'GitHub', kind:'service', description:'코드 저장소', aliases:['깃허브', 'GH']}];
const query = {select() { return this; }, is() { return this; }, order() { return this; }, then(done) { return done({data:rows, error:null}); }};
const client = {schema:() => ({from:() => query})};

test('읽기 전에는 …, 읽은 뒤에는 지금 이름을 보인다', async () => {
  assert.equal(plain(ref), '…');
  await createEntities(client).read();
  assert.equal(plain(`원인을 ${ref}에서 **찾았다**`), '원인을 GitHub에서 찾았다');
  assert.equal(plain(refText(gone)), '열 수 없는 참조');
  assert.equal(brief(`| 도구 |\n| --- |\n| ${ref} |`), '도구 GitHub');
});
test('글, 표, 제목 칸의 참조는 이름으로 그리고 코드와 \\로 막은 것은 글자 그대로다', () => {
  assert.equal(draw(`원인을 ${ref}에서`), `<p>원인을 ${span(id, 'GitHub')}에서</p>\n`);
  assert.equal(draw('`' + ref + '`'), `<p><code>${ref}</code></p>\n`);
  assert.equal(draw('```\n' + ref + '\n```').includes('entity-ref'), false);
  assert.equal(draw('\\' + ref).includes('entity-ref'), false);
  assert.match(draw(`| 도구 |\n| --- |\n| ${ref} |`), />GitHub<\/span>/);
  assert.equal(inline(`${ref} 와 \`${ref}\``), `${span(id, 'GitHub')} 와 <code>${ref}</code>`);
});
test('이름이나 별칭으로 찾고, 별칭으로 찾았으면 둘째 줄에 그 별칭을 보인다', async () => {
  const entities = createEntities(client);
  await entities.read();
  assert.deepEqual(entities.find('깃 허브').map(row => row.name), ['GitHub']);
  assert.deepEqual(entities.find('ｇｉｔ').map(row => row.name), ['GitHub']);
  assert.deepEqual(entities.find(' '), []);
  assert.equal(entities.about(rows[0], '깃'), '깃허브 · 코드 저장소');
  assert.equal(entities.about(rows[0], 'git'), '코드 저장소');
});
