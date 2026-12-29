import test from 'node:test';
import assert from 'node:assert/strict';
import {connect} from '../admin/features/purchases/purchases-model.js';
import {categoryLine, connectDetails, detailsOf, findKey, findRows, firstKeys, firstThingKeys, keysAt, misfitText, nameOf, siblings, suggestKeys, thingEntries, thingRows, topCategories, valueText} from '../admin/features/things/things-model.js';

const line = (order_id, line_no, product, at, more) => ({order_id, line_no, product, name:product, option:null, at, platform:'coupang', quantity:1, item_count:1, recognized:true, delivered:true, ...more});
const thing = (id, owned = true, more) => { const [, order_id, line_no, unit] = /^(\w+)-(\d+)#(\d+)$/.exec(id) ?? []; return {id, order_id:order_id ?? null, line_no:line_no ? +line_no : null, unit:+(unit ?? 1), owned, ...more}; };
const state = {
  products:[{id:'1-1', name:'수건', kind:'durable', category:'bath'}, {id:'2-1', name:'모니터', kind:'durable', category:'computer'}, {id:'input-1', name:'선물 받은 컵', kind:'durable', category:null}],
  lines:[line('1', 1, '1-1', '2026-01-01', {quantity:4}), line('2', 1, '2-1', '2026-03-01'), line('3', 1, '2-1', '2026-02-01')],
  things:[thing('1-1#1'), thing('1-1#2'), thing('1-1#3'), thing('1-1#4', false), thing('2-1#1'), thing('3-1#1'), thing('input-2', true, {product:'input-1'})],
};
const data = (aliases = []) => connect(state, new Map(aliases));
const key = (attribute_id, name, value_type = 'text', unit = null, other_names = []) => ({attribute_id, name, value_type, unit, other_names});
const attributes = [key(1, '무게', 'number', 'g', ['중량']), key(2, '화면 크기', 'number', '인치'), key(3, '색'), key(4, '산 뒤 바꾼 날', 'date'), key(5, '안 쓰는 키')];
const at = n => `2026-12-29T00:00:0${n}Z`;
const value = (where, id, attribute_id, text, written_by = 'hojin', n = 1) => ({[where]:id, attribute_id, value:text, written_by, source_url:written_by === 'hojin' ? null : 'https://example.com/a', written_at:at(n)});
const writers = [{key:'hojin', name:'호진', badge:'toby'}, {key:'claude', name:'Claude', badge:'wave'}];
const rows = {attributes, writers,
  products:[value('product_number', '3-1', 1, '5300', 'claude', 9), value('product_number', '2-1', 1, '5400'), value('product_number', '2-1', 2, '32', 'claude'), value('product_number', '2-1', 3, '검정')],
  things:[value('thing_id', '3-1#1', 3, '흰색'), value('thing_id', '1-1#2', 4, '2026-12-01')]};
const short = list => list.map(one => `${one.attribute.name}=${valueText(one)}`);

test('호진 님의 값이 먼저이고, 프로덕트의 값은 적은 번호가 지금 든 프로덕트를 따라간다', () => {
  const now = data(), details = connectDetails(now, rows), entries = thingEntries(now), monitor = entries.find(one => one.thing.id === '2-1#1');
  const {own, shared} = detailsOf(details, monitor);
  assert.deepEqual([short(own), short(shared)], [[], ['무게=5,400 g', '화면 크기=32인치', '색=검정']]);
  assert.deepEqual([shared[0].mine, shared[0].ids, shared[1].mine, shared[1].writer.name], [true, ['2-1'], false, 'Claude']);
  // 호진 님의 값을 지우면 AI의 값이 다시 보인다
  const without = connectDetails(now, {...rows, products:rows.products.filter(row => row.value !== '5400')});
  assert.equal(valueText(detailsOf(without, monitor).shared[0]), '5,300 g');
});

test('같은 키를 물건에도 적으면 물건의 값만 보인다', () => {
  const now = data(), details = connectDetails(now, rows), white = thingEntries(now).find(one => one.thing.id === '3-1#1');
  assert.deepEqual([short(detailsOf(details, white).own), short(detailsOf(details, white).shared)], [['색=흰색'], ['무게=5,400 g', '화면 크기=32인치']]);
});

test('가진 물건만 최근에 산 것부터, 따로 적은 것이 없는 같은 물건은 한 줄로', () => {
  const now = data([['1-1#3', '손님용 수건']]), details = connectDetails(now, rows), entries = thingEntries(now), found = thingRows(entries, details);
  assert.deepEqual(found.map(row => [row.thing.id, nameOf(row), row.count]), [['2-1#1', '모니터', 1], ['3-1#1', '모니터', 1], ['1-1#1', '수건', 1], ['1-1#2', '수건', 1], ['1-1#3', '손님용 수건', 1], ['input-2', '선물 받은 컵', 1]]);
  assert.deepEqual(thingRows(entries, connectDetails(now, {...rows, things:[]})).map(row => row.count), [2, 2, 1, 1]);
  assert.deepEqual(siblings(entries, entries.find(one => one.thing.id === '1-1#1')).map(one => one.thing.id), ['1-1#2', '1-1#3', '1-1#4']);
});

test('검색은 이름, 카테고리, 키와 값, 키의 다른 이름까지 찾는다', () => {
  const now = data(), details = connectDetails(now, rows), all = thingRows(thingEntries(now), details), names = {bath:'욕실', computer:'컴퓨터'};
  const find = (typed, category) => findRows(all, details, {typed, category, categoryText:one => names[one] ?? ''}).map(row => row.thing.id);
  assert.deepEqual(find('흰색'), ['3-1#1']);
  assert.deepEqual(find('중량 5,400'), ['2-1#1', '3-1#1']);
  assert.deepEqual(find('욕실'), ['1-1#1', '1-1#2']);
  assert.deepEqual(find('', 'computer'), ['2-1#1', '3-1#1']);
  const topOf = one => one && 'home';
  assert.deepEqual(findRows(all, details, {category:'home', topOf}).map(row => row.thing.id), ['2-1#1', '3-1#1', '1-1#1', '1-1#2']);
  assert.deepEqual(topCategories([...all].reverse(), one => one), ['bath', 'computer']);
});

test('키는 띄어쓰기와 다른 이름까지 견주고, 치는 동안 맞는 것을 많이 쓴 순서로 권한다', () => {
  const details = connectDetails(data(), rows);
  assert.equal(findKey(details, ' 화면크기 ').name, '화면 크기');
  assert.equal(findKey(details, '중량').name, '무게');
  assert.equal(findKey(details, '무'), undefined);
  assert.deepEqual(suggestKeys(details, ''), []);
  assert.deepEqual(suggestKeys(details, '크').map(one => one.name), ['화면 크기']);
  assert.deepEqual(suggestKeys(details, '키').map(one => one.name), ['안 쓰는 키']);
  assert.deepEqual(suggestKeys(details, '중').map(one => one.name), ['무게']);
  assert.deepEqual(suggestKeys(details, '무게'), []);
  // 물건에서는 다른 물건에 적어 본 키가 먼저 뜬다
  assert.deepEqual([firstThingKeys(details, {id:'1-1#1'}), firstThingKeys(details, {id:'3-1#1'})].map(list => list.map(one => one.name)), [['색', '산 뒤 바꾼 날'], ['산 뒤 바꾼 날']]);
});

test('값은 키의 종류에 맞게 보인다', () => {
  assert.equal(valueText({attribute:attributes[3], value:'2026-12-01'}), '2026년 12월 1일');
  assert.equal(valueText({attribute:key(9, '습도', 'number', '%'), value:'45.5'}), '45.5%');
  assert.equal(valueText({attribute:attributes[2], value:'3840×2160'}), '3840×2160');
  assert.equal(misfitText(attributes[0]), "'무게'에는 숫자를 적어 주세요. 단위는 g예요.");
});

test('카테고리의 키가 먼저 뜬다: 자신의 키, 위 갈래의 키, 모든 카테고리의 키 순서로', () => {
  assert.deepEqual([categoryLine('el-17-1'), categoryLine(null)], [['el-17-1', 'el-17', 'el', 'every'], ['every']]);
  const now = connect({...state, products:state.products.map(one => ({...one, category:one.id === '2-1' ? 'el-17-1' : one.category && 'hg'}))}, new Map());
  const first = (category, attribute_id, position) => ({category, attribute_id, position});
  const details = connectDetails(now, {...rows, categories:[first('', 3, 1), first('', 5, 2), first('el-17', 4, 1), first('el-17-1', 5, 2), first('el-17-1', 2, 1), first('el-1', 1, 1)]});
  const names = list => list.map(one => one.name), entries = thingEntries(now), {product:monitor} = entries.find(one => one.thing.id === '2-1#1'), {product:towel} = entries.find(one => one.thing.id === '1-1#1'), {product:cup} = entries.find(one => one.thing.id === 'input-2');
  assert.deepEqual(names(keysAt(details, 'el-17-1')), ['화면 크기', '안 쓰는 키']);
  // 이미 적은 화면 크기와 색은 빠지고, 이름이 비슷한 갈래(el-1)의 키는 섞이지 않는다
  assert.deepEqual(names(firstKeys(details, monitor)), ['안 쓰는 키', '산 뒤 바꾼 날']);
  assert.deepEqual(names(firstKeys(details, towel)), ['색', '안 쓰는 키']);
  assert.deepEqual(firstKeys(details, cup), []); // 카테고리가 없는 프로덕트
  assert.deepEqual(names(suggestKeys(details, '', firstKeys(details, towel))), ['색', '안 쓰는 키']);
  assert.deepEqual(names(suggestKeys(details, '키', firstKeys(details, towel))), ['안 쓰는 키']);
  assert.deepEqual(names(suggestKeys(details, '무', firstKeys(details, towel))), ['무게']);
});
