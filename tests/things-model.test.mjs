import test from 'node:test';
import assert from 'node:assert/strict';
import {connect} from '../admin/shared/purchase/purchases-model.js';
import {NO_TOP, connectDetails, countByTop, detailsOf, findKey, findRows, firstKeys, firstThingKeys, keysAt, kindTabs, nameOf, recordRows, recordsByThing, siblings, suggestKeys, thingEntries, thingRows} from '../admin/shared/attributes/things-model.js';

const line = (order_id, line_no, product, at, more) => ({order_id, line_no, product, name:product, option:null, at, platform:'coupang', quantity:1, item_count:1, recognized:true, delivered:true, ...more});
const thing = (id, owned = true, more) => { const [, order_id, line_no, unit] = /^(\w+)-(\d+)#(\d+)$/.exec(id) ?? []; return {id, order_id:order_id ?? null, line_no:line_no ? +line_no : null, unit:+(unit ?? 1), owned, ...more}; };
const state = {
  products:[{id:'1-1', name:'수건', kind:'durable', category:'bath'}, {id:'2-1', name:'모니터', kind:'durable', category:'computer'}, {id:'input-1', name:'선물 받은 컵', kind:'durable', category:null}],
  lines:[line('1', 1, '1-1', '2026-01-01', {quantity:4}), line('2', 1, '2-1', '2026-03-01'), line('3', 1, '2-1', '2026-02-01')],
  things:[thing('1-1#1'), thing('1-1#2'), thing('1-1#3'), thing('1-1#4', false), thing('2-1#1'), thing('3-1#1'), thing('input-2', true, {product:'input-1'})],
};
const data = (aliases = []) => connect(state, new Map(aliases));
const key = (attribute_id, name, other_names = []) => ({attribute_id, name, other_names});
const attributes = [key(1, '무게', ['중량']), key(2, '화면 크기'), key(3, '색'), key(4, '산 뒤 바꾼 날'), key(5, '안 쓰는 키'), key(6, '사진')];
const at = n => `2026-12-29T00:00:0${n}Z`;
const value = (where, id, attribute_id, text, written_by = 'hojin', n = 1) => ({[where]:id, attribute_id, value:text, written_by, source_url:written_by === 'hojin' ? null : 'https://example.com/a', written_at:at(n)});
const writers = [{key:'hojin', name:'호진', badge:'toby'}, {key:'claude', name:'Claude', badge:'wave'}];
const file = name => ({id:name, name, file_type:'image/jpeg', file_size:10, file_path:name, small_path:null});
const rows = {attributes, writers,
  products:[value('product_number', '3-1', 1, '5300g', 'claude', 9), value('product_number', '2-1', 1, '5,400 g'), value('product_number', '2-1', 2, '32인치', 'claude'), value('product_number', '2-1', 3, '검정')],
  things:[value('thing_id', '3-1#1', 3, '흰색'), value('thing_id', '1-1#2', 4, '2026-12-01')]};
const short = list => list.map(one => `${one.attribute.name}=${[one.value, ...one.files.map(it => it.name)].filter(Boolean).join('+')}`);
const none = new Map(), durable = {kind:'durable'};

test('적은 그대로 보이고, 호진 님의 것이 먼저이며, 프로덕트의 속성은 적은 번호가 지금 든 프로덕트를 따라간다', () => {
  const now = data(), details = connectDetails(now, rows), entries = thingEntries(now), monitor = entries.find(one => one.thing.id === '2-1#1'), white = entries.find(one => one.thing.id === '3-1#1');
  const {own, shared} = detailsOf(details, monitor);
  assert.deepEqual([short(own), short(shared)], [[], ['무게=5,400 g', '화면 크기=32인치', '색=검정']]);
  assert.deepEqual([shared[0].mine, shared[0].ids, shared[1].mine, shared[1].writer.name], [true, ['2-1'], false, 'Claude']);
  // 호진 님의 것을 지우면 AI의 것이 다시 보인다
  const without = connectDetails(now, {...rows, products:rows.products.filter(row => row.value !== '5,400 g')});
  assert.equal(detailsOf(without, monitor).shared[0].value, '5300g');
  // 같은 항목을 물건에도 적으면 저마다의 자리에 보인다
  assert.deepEqual([short(detailsOf(details, white).own), short(detailsOf(details, white).shared)], [['색=흰색'], ['무게=5,400 g', '화면 크기=32인치', '색=검정']]);
});

test('파일만 넣은 속성도 한 줄이고, 묶인 프로덕트의 파일이 붙인 순서대로 모인다', () => {
  const put = (product_number, attribute_id, name) => ({product_number, attribute_id, file:file(name)});
  const now = data(), details = connectDetails(now, {...rows, products:[], product_files:[put('2-1', 6, '앞.jpg'), put('3-1', 6, '설명서.pdf')], thing_files:[{thing_id:'1-1#1', attribute_id:6, file:file('보증서.pdf')}]});
  const [photo] = details.byProduct.get('2-1');
  assert.deepEqual([short([photo]), photo.ids, photo.mine], [['사진=앞.jpg+설명서.pdf'], ['2-1', '3-1'], false]);
  assert.deepEqual(short(details.byThing.get('1-1#1')), ['사진=보증서.pdf']);
});

test('목록: 가진 것만 최근에 산 것부터, 따로 적은 것이 없는 같은 물건은 한 줄로', () => {
  const now = data([['1-1#3', '손님용 수건']]), details = connectDetails(now, rows), entries = thingEntries(now), ids = list => list.map(row => [nameOf(row), row.things.map(one => one.id)]);
  assert.deepEqual(ids(thingRows(entries, details, none, durable)), [['모니터', ['2-1#1']], ['모니터', ['3-1#1']], ['수건', ['1-1#1', '1-1#4']], ['수건', ['1-1#2']], ['손님용 수건', ['1-1#3']], ['선물 받은 컵', ['input-2']]]);
  assert.deepEqual(thingRows(entries, connectDetails(now, {...rows, things:[]}), none, durable).map(row => row.things.length), [2, 3, 1, 1]);
  // 기록이 있는 물건은 따로 한 줄
  assert.deepEqual(ids(thingRows(entries, connectDetails(now, {...rows, things:[]}), new Map([['1-1#4', []]]), durable)).slice(1), [['수건', ['1-1#1', '1-1#2']], ['손님용 수건', ['1-1#3']], ['선물 받은 컵', ['input-2']]]);
  // 갖고 있지 않은 것은 '전체'에서, 방금 끈 것은 탭을 바꿀 때까지
  const only = new Map([['1-1#4', []]]), last = options => thingRows(entries, details, only, {...durable, ...options}).some(row => row.thing.id === '1-1#4');
  assert.deepEqual([last({}), last({all:true}), last({stay:new Set(['1-1#4'])})], [false, true, true]);
  assert.deepEqual(siblings(entries, entries.find(one => one.thing.id === '1-1#1')).map(one => one.thing.id), ['1-1#2', '1-1#3', '1-1#4']);
});

test('구분마다 탭이고 가진 개수를 센다. 구분이 없는 물건이 있으면 그 탭도 있다', () => {
  assert.deepEqual(kindTabs(thingEntries(data())).map(({label, count}) => [label, count]), [['내구재', 6], ['소모품', 0]]);
  const more = connect({...state, products:[...state.products, {id:'4-1', name:'새것', kind:null, category:null}], lines:[...state.lines, line('4', 1, '4-1', '2026-04-01')], things:[...state.things, thing('4-1#1', null)]}, new Map());
  assert.deepEqual(kindTabs(thingEntries(more)).at(-1), {value:'waiting', label:'미분류', count:0});
});

test('카테고리마다 물건 수: 줄이 아니라 물건을 세고, 카테고리가 없는 것도 빠뜨리지 않는다', () => {
  const now = data(), details = connectDetails(now, rows), entries = thingEntries(now), topOf = one => one ?? null;
  assert.deepEqual(countByTop(thingRows(entries, details, none, durable), topOf, false), [['bath', 3], ['computer', 2], [NO_TOP, 1]]);
  assert.deepEqual(countByTop(thingRows(entries, details, none, {...durable, all:true}), topOf, true), [['bath', 4], ['computer', 2], [NO_TOP, 1]]);
});

test('검색은 이름, 카테고리, 속성, 파일 이름, 기록까지 찾는다', () => {
  const notes = recordsByThing([{fact_id:1, date:'2026-12-20', type:null, text:'욕실로 옮김', things:['input-2'], files:[file('선반.jpg')]}]);
  const now = data(), details = connectDetails(now, rows), all = thingRows(thingEntries(now), details, notes, durable), names = {bath:'목욕', computer:'컴퓨터'};
  const find = (typed, top) => findRows(all, details, notes, {typed, top, categoryText:one => names[one] ?? ''}).map(row => row.thing.id);
  assert.deepEqual([find('흰색'), find('중량 5,400'), find('목욕'), find('', 'computer'), find('욕실로'), find('선반')], [['3-1#1'], ['2-1#1', '3-1#1'], ['1-1#1', '1-1#2'], ['2-1#1', '3-1#1'], ['input-2'], ['input-2']]);
  assert.deepEqual(find('', NO_TOP), ['input-2']);
});

test('검색은 띄어쓰기를 무시하고, 주문에 적힌 이름·옵션, 산 곳, 판매자, 메모, 태그까지 찾는다', () => {
  const sold = {...state, lines:[line('1', 1, '1-1', '2026-01-01', {quantity:4, name:'호텔 타월 VCF-02', option:'흰색 40수', seller:'송월타올', memo:'선물용'}), ...state.lines.slice(1)]};
  const now = connect(sold), details = connectDetails(now, rows), all = thingRows(thingEntries(now), details, new Map(), durable);
  const tags = [{name:'욕실 용품', numbers:['1-1']}], names = {bath:'목욕 수건', computer:'컴퓨터'};
  const find = typed => findRows(all, details, new Map(), {typed, data:now, tags, categoryText:one => names[one] ?? ''}).map(row => row.thing.id);
  for (const typed of ['vcf-02', '40수', '송월', '선물용', '욕실용품', '목욕수건', '호텔타월 쿠팡']) assert.deepEqual(find(typed), ['1-1#1', '1-1#2'], typed);
  assert.deepEqual(find('없는말'), []);
});

test('기록: 직접 적은 것과 주문·발송·도착·소유가 최근 것부터 섞이고, 하루에 여러 번 누른 소유는 달라진 것만', () => {
  const order = {lines:[{line_no:1, shipment:'b'}], shipments:[{id:'a', delivered_at:at(1)}, {id:'b', carrier:'CJ대한통운', shipped_at:'2026-03-02T01:00:00Z', delivered_at:'2026-03-03T01:00:00Z'}]};
  const own = (changed_at, before, after) => ({changed_at, before_value:String(before), after_value:String(after)});
  const notes = [{fact_id:1, date:'2026-03-05', type:null, text:'물걸레 갈았음', files:[file('a.jpg')], things:['x']}, {fact_id:2, date:'2026-03-01', type:'buy', text:'모니터', files:[], things:['x']}];
  const owned = [own('2026-03-04T01:00:00Z', true, false), own('2026-03-04T01:00:05Z', false, true), own('2026-03-06T01:00:00Z', true, false)];
  assert.deepEqual(recordRows({...line('2', 1, '2-1', '2026-03-01T00:00:00Z'), order}, notes, owned).map(one => [one.text, one.small ?? '', Boolean(one.record)]),
    [['소유 끔', '', false], ['물걸레 갈았음', '', true], ['도착', 'CJ대한통운', false], ['발송', 'CJ대한통운', false], ['주문', '쿠팡', false]]);
  // 시각은 그대로 두고, 직접 넣은 주문은 날짜만
  assert.deepEqual(['coupang', 'manual'].map(platform => recordRows({...line('2', 1, '2-1', '2026-03-01T01:02:03Z'), platform}, [], [])[0].at), ['2026-03-01T01:02:03Z', '2026-03-01']);
  // 산 기록 없이 타임라인에서 넣은 물건
  assert.deepEqual(recordRows(null, [notes[1]], []).map(one => [one.text, Boolean(one.record)]), [['구매', false]]);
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

test('카테고리의 키가 먼저 뜬다: 자신의 키, 위 갈래의 키, 모든 카테고리의 키 순서로', () => {
  const now = connect({...state, products:state.products.map(one => ({...one, category:one.id === '2-1' ? 'el-17-1' : one.category && 'hg'}))}, new Map());
  const first = (category, attribute_id, position) => ({category, attribute_id, position});
  const details = connectDetails(now, {...rows, categories:[first('', 3, 1), first('', 5, 2), first('el-17', 4, 1), first('el-17-1', 5, 2), first('el-17-1', 2, 1), first('el-1', 1, 1)]});
  const names = list => list.map(one => one.name), entries = thingEntries(now), {product:monitor} = entries.find(one => one.thing.id === '2-1#1'), {product:towel} = entries.find(one => one.thing.id === '1-1#1'), {product:cup} = entries.find(one => one.thing.id === 'input-2');
  assert.deepEqual(names(keysAt(details, 'el-17-1')), ['화면 크기', '안 쓰는 키']);
  // 이미 적은 화면 크기와 색은 빠지고, 이름이 비슷한 갈래(el-1)의 키는 섞이지 않는다
  assert.deepEqual(names(firstKeys(details, monitor, ['el-17-1', 'el-17', 'el'])), ['안 쓰는 키', '산 뒤 바꾼 날']);
  assert.deepEqual(names(firstKeys(details, towel, ['hg'])), ['색', '안 쓰는 키']);
  assert.deepEqual(firstKeys(details, cup, []), []); // 카테고리가 없는 프로덕트
  assert.deepEqual(names(suggestKeys(details, '', firstKeys(details, towel, ['hg']))), ['색', '안 쓰는 키']);
  assert.deepEqual(names(suggestKeys(details, '키', firstKeys(details, towel, ['hg']))), ['안 쓰는 키']);
  assert.deepEqual(names(suggestKeys(details, '무', firstKeys(details, towel, ['hg']))), ['무게']);
});
