import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
// 빌드 때 복사되는 design 폴더를 저장소 자리로 잇는다
registerHooks({resolve:(name, from, next) => next(name.replace(/^\.\.\/\.\.\/design\//, '../../../app/design/'), from)});
const {productCategories} = await import('../admin/shared/purchase/product-categories.js');
const {postTags} = await import('../admin/shared/taxonomy/tags.js');

const row = (category, name, parent = null) => ({category, name, parent});
function client(own, sent = []) {
  const select = table => table === 'custom_category' ? {then:done => done({data:own, error:null})} : {order() { return this; }, then:done => done({data:[], error:null})};
  return {sent, schema:schema => ({
    from:table => ({select:() => select(table), insert:value => { sent.push([schema, table, value]); return {}; }}),
    rpc:(name, args) => ({abortSignal:async () => { sent.push([schema, name, args]); return {data:'my-9', error:null}; }}),
  })};
}

test('프로덕트 카테고리는 담긴 것이 없어도 보이고, 담긴 것이나 아래 것이 있으면 지우지 않는다', async () => {
  const own = [row('my-1', '컵'), row('my-2', '양말'), row('my-3', '머그'), row('my-4', '아래 것', 'my-3')];
  const {names} = productCategories(client(own), {used:() => ({counts:new Map([['my-1', 2]]), categories:[]})});
  await names.read();
  const locked = Object.fromEntries(names.items().map(one => [one.id, [one.count, names.locked(one)]]));
  assert.deepEqual(locked, {'my-1':[2, '지울 수 없음'], 'my-2':[0, ''], 'my-3':[0, '지울 수 없음'], 'my-4':[0, '']});
});

test('프로덕트 카테고리의 만들기와 지우기는 원본의 함수를, 태그의 만들기는 표를 부른다', async () => {
  const fake = client([]), {names} = productCategories(fake, {used:() => ({counts:new Map(), categories:[]})});
  await names.add('컵').abortSignal();
  await names.remove('my-9').abortSignal();
  postTags(fake).names.add('새 태그');
  assert.deepEqual(fake.sent, [
    ['purchase', 'add_category', {p_name:'컵'}],
    ['purchase', 'remove_category', {p_category:'my-9'}],
    ['blog', 'tags', {name:'새 태그'}],
  ]);
});

const {saveQueue} = await import('../admin/features/purchases/save-queue.js');
const {purchaseActions} = await import('../admin/features/purchases/purchase-actions.js');

test('상위를 비운 새 카테고리는 원본에 만든 뒤 그 프로덕트에 붙인다', async () => {
  const sent = [], call = async (op, body) => { sent.push([op, body]); return {change:{}, state:{}}; };
  const notice = {undo() {}, endUndo() {}, bad:message => sent.push(['bad', message])};
  const queue = saveQueue({call, notice, stop:new AbortController().signal, onState() {}, onSettled() {}, reread:async () => {}});
  const fake = client([]), categories = productCategories(fake, {used:() => ({counts:new Map(), categories:[]})});
  const product = {id:'p1', category:null, lines:[], things:[]}, view = {view:'newCategory', line:'l1'};
  const {createCategory} = purchaseActions({queue, categories, notice, data:() => ({lineById:new Map([['l1', {product}]])}), shown:() => view, open() {}, paint() {}, redraw() {}, sheet:{body:{}}});
  assert.equal(createCategory('  ', null), false);
  assert.equal(createCategory('드립 서버', null), true);
  await queue.saving;
  assert.deepEqual(fake.sent, [['purchase', 'add_category', {p_name:'드립 서버'}]]);
  assert.deepEqual(sent, [['save', {answers:[{product:'p1', category:'my-9'}]}]]);
});

test('직접 만든 카테고리의 이름은 관리 창에서도 원본을 고친다', async () => {
  const updates = [], base = client([row('my-1', '컵')]);
  const fake = {schema:schema => ({...base.schema(schema), from:table => ({...base.schema(schema).from(table),
    update:value => { updates.push([table, value]); return {eq:() => ({select:() => ({single:async () => ({error:null})})})}; }})})};
  const {names} = productCategories(fake, {used:() => ({counts:new Map(), categories:[]})});
  await names.read();
  assert.deepEqual(await names.rename('my-1', '머그').abortSignal(), {});
  assert.deepEqual(updates, [['custom_category', {name:'머그'}]]);
});
