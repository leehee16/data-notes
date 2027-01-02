import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { brief, plain } from '../admin/shared/post/comment-logic.js';
import { entityRef } from '../admin/shared/post/entity-ref.js';

registerHooks({resolve:(name, from, next) => next(name.replace(/^\.\.\/\.\.\/design\//, '../../../app/design/'), from)});
const { createEntities, refusal } = await import('../admin/features/editor/post-entities.js');

const id = '962c3005-b5c4-5b0c-b5d9-b810a6abd607', gone = '697d228e-4cb1-543e-8a83-e25e870adc76';
const rows = [{id, name:'GitHub', kind:'service', description:'코드 저장소', aliases:['깃허브', 'GH']}];
const query = {select() { return this; }, is() { return this; }, order() { return this; }, then(done) { return done({data:rows, error:null}); }};
const client = {schema:() => ({from:() => query})};

test('요약에 보이는 글자: 읽기 전에는 …, 읽은 뒤에는 지금 이름', async () => {
  assert.equal(plain(entityRef(id)), '…');
  await createEntities(client).read();
  assert.equal(plain(`원인을 ${entityRef(id)}에서 **찾았다**`), '원인을 GitHub에서 찾았다');
  assert.equal(plain(entityRef(gone)), '볼 수 없는 참조');
  assert.equal(brief(`| 도구 |\n| --- |\n| ${entityRef(id)} |`), '도구 GitHub');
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

test('이름 규칙에 걸리면 이유를 말하고, 다른 실패는 다시 눌러 달라고 한다', () => {
  assert.equal(refusal({code:'23505', message:'이미 있는 이름이나 별칭이에요: GH'}), '이미 있는 이름이나 별칭이에요: GH');
  assert.match(refusal({code:'23514', message:'violates check constraint'}), /줄바꿈/);
  assert.equal(refusal({code:'42501'}), '등록하지 못했어요. 다시 눌러 주세요.');
  assert.equal(refusal(null), '등록하지 못했어요. 다시 눌러 주세요.');
});
