// 물건 화면의 계산. 구매 화면이 읽은 것(connect의 결과)에 속성과 기록을 붙인다.
// 속성은 프로덕트와 물건에 따로 적히고, 물건은 프로덕트의 것을 베끼지 않고 비춰 보인다.
import {matchesWords, normalizeSearch, searchWords} from '../../search.js';
import {KINDS, holderOf, isGoods, platformText} from '../purchases/purchases-model.js';

export const OWNER = 'hojin';
export const PRODUCT = 'product', THING = 'thing', EVERY = 'every'; // EVERY: 모든 카테고리(표에는 빈 글)
// 띄어쓰기, 대소문자, 전각 차이만 있으면 같은 키다(DB의 purchase.attribute_key와 같은 셈)
const bare = name => normalizeSearch(name).replace(/\s/g, '');
export const sameKey = (one, other) => bare(one) === bare(other);
const namesOf = attribute => [attribute.name, ...attribute.other_names];
export const findKey = (details, name) => details.attributes.find(one => sameKey(one.name, name)) ?? details.attributes.find(one => namesOf(one).some(other => sameKey(other, name)));

// 한 곳의 항목마다 하나: 내용은 호진 님의 것이 먼저이고 없으면 마지막에 적은 것(없으면 빈 글), 파일은 붙인 순서대로. ids는 내용과 파일이 적힌 번호들
function shownRows(values, files, id) {
  const byKey = new Map(), at = row => { if (!byKey.has(row.attribute_id)) byKey.set(row.attribute_id, {attribute_id:row.attribute_id, value:'', written_by:null, source_url:null, files:[], ids:[]}); return byKey.get(row.attribute_id); };
  for (const row of [...values].sort((a, b) => (b.written_by === OWNER) - (a.written_by === OWNER) || Date.parse(b.written_at) - Date.parse(a.written_at))) {
    const one = at(row);
    if (!one.value) Object.assign(one, {value:row.value, written_by:row.written_by, source_url:row.source_url});
    if (row.written_by === OWNER) one.ids.push(row[id]);
  }
  for (const row of files) { const one = at(row); one.files.push(row.file); one.ids.push(row[id]); }
  return [...byKey.values()].sort((a, b) => a.attribute_id - b.attribute_id);
}
const group = (rows, keyOf) => { const groups = new Map(); for (const row of rows) { const key = keyOf(row); if (key) groups.set(key, [...groups.get(key) ?? [], row]); } return groups; };
// rows: attributes.js의 read가 준 것. 프로덕트의 속성은 적은 번호가 지금 든 프로덕트를 따라간다
export function connectDetails(data, {attributes, categories = [], products, things, product_files:productFiles = [], thing_files:thingFiles = [], writers}) {
  const byId = new Map(attributes.map(one => [one.attribute_id, one])), writerByKey = new Map(writers.map(one => [one.key, one]));
  const uses = new Map(attributes.map(one => [one.attribute_id, {[PRODUCT]:0, [THING]:0}]));
  const place = (table, id, holder, values, files) => {
    const ofValues = group(values, holder), ofFiles = group(files, holder);
    for (const row of [...values, ...files]) uses.get(row.attribute_id)[table]++;
    return new Map([...new Set([...ofValues.keys(), ...ofFiles.keys()])].map(key => [key, shownRows(ofValues.get(key) ?? [], ofFiles.get(key) ?? [], id)
      .map(row => ({...row, attribute:byId.get(row.attribute_id), writer:writerByKey.get(row.written_by), mine:row.written_by === OWNER}))]));
  };
  return {
    attributes, uses,
    byCategory:group([...categories].sort((a, b) => a.position - b.position).map(row => ({category:row.category || EVERY, attribute:byId.get(row.attribute_id)})), row => row.category),
    byProduct:place(PRODUCT, 'product_number', row => holderOf(data, row.product_number)?.id, products, productFiles),
    byThing:place(THING, 'thing_id', row => row.thing_id, things, thingFiles),
  };
}
export const detailsOf = (details, {thing, product}) => ({own:details.byThing.get(thing.id) ?? [], shared:details.byProduct.get(product.id) ?? []});

// 물건마다 {thing, product, line}. 산 기록이 없는 물건은 line이 null
export const thingEntries = ({thingById, lineById, productById}) => [...thingById.values()].map(thing => {
  const line = lineById.get(thing.order_id + '-' + thing.line_no) ?? null;
  return {thing, line, product:line?.product ?? productById.get(thing.product) ?? null};
}).filter(entry => entry.product);
export const nameOf = ({thing, product}) => thing.alias ?? product.name;
export const siblings = (entries, {thing, product}) => entries.filter(one => one.product === product && one.thing !== thing);

// ── 목록 ── 탭은 구분마다. 구분이 아직 없는 물건은 그런 것이 있을 때만 '미분류'에
export const WAITING = 'waiting';
const kindOf = ({product}) => product.kind ?? WAITING;
export const kindTabs = entries => [...KINDS.filter(([kind]) => isGoods({kind})), ...entries.some(entry => !entry.product.kind) ? [[WAITING, '미분류']] : []]
  .map(([value, label]) => ({value, label, count:entries.filter(entry => kindOf(entry) === value && entry.thing.owned).length}));
// 줄: 최근에 산 것부터. 같은 프로덕트에서 별칭도, 따로 적은 속성도, 기록도 없는 것끼리는 한 줄이고 things에 모두 있다.
// all: 갖고 있지 않은 것까지. stay: 방금 끈 물건(다시 켤 수 있게 탭을 바꿀 때까지 남는다)
export function thingRows(entries, details, records, {kind, all = false, stay = new Set()}) {
  const plain = new Map(), rows = [];
  for (const entry of entries) {
    if (kindOf(entry) !== kind) continue;
    const {id, alias} = entry.thing, apart = Boolean(alias) || details.byThing.has(id) || records.has(id), row = plain.get(entry.product);
    if (!apart && row) { row.things.push(entry.thing); continue; }
    const made = {...entry, things:[entry.thing]};
    if (!apart) plain.set(entry.product, made);
    rows.push(made);
  }
  const at = ({line}) => Date.parse(line?.at) || 0;
  return rows.filter(row => all || row.things.some(thing => thing.owned || stay.has(thing.id))).sort((a, b) => at(b) - at(a));
}
// 맨 위 갈래마다 물건 수 [[갈래, 수]], 많은 것부터. all이 아니면 가진 것만 센다
export const NO_TOP = '-';
export function countByTop(rows, topOf, all) {
  const counts = new Map();
  for (const {product, things} of rows) {
    const top = topOf(product.category) ?? NO_TOP, count = all ? things.length : things.filter(thing => thing.owned).length;
    if (count) counts.set(top, (counts.get(top) ?? 0) + count);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}
// 이름, 카테고리와 그 위 갈래, 속성(파일 이름까지), 기록을 찾는다
// topOf(값): 맨 위 갈래. categoryText(값): 위 갈래까지 이은 이름
export function findRows(rows, details, records, {top = '', typed = '', topOf = key => key, categoryText = () => ''}) {
  const words = searchWords(typed);
  return rows.filter(row => (!top || (topOf(row.product.category) ?? NO_TOP) === top) && (!words.length || matchesWords([
    nameOf(row), row.product.name, categoryText(row.product.category), ...Object.values(detailsOf(details, row)).flat().flatMap(one => [...namesOf(one.attribute), one.value, ...one.files.map(file => file.name)]),
    ...(records.get(row.thing.id) ?? []).flatMap(one => [one.text ?? '', ...one.files.map(file => file.name)])], words)));
}

// ── 기록 ── 물건 번호 → 적은 것들, 최근 것부터
const moment = date => Date.parse(date?.length === 10 ? date + 'T00:00:00+09:00' : date) || 0;
export const recordsByThing = records => {
  const byThing = new Map();
  for (const one of [...records].sort((a, b) => moment(b.date) - moment(a.date) || b.fact_id - a.fact_id)) for (const id of one.things) byThing.set(id, [...byThing.get(id) ?? [], one]);
  return byThing;
};
// 이 물건이 든 주문 줄과 상자
export function boughtOf(line) {
  const sold = line?.order?.lines?.find(one => one.line_no === line.line_no) ?? null;
  return {sold, box:line?.order?.shipments?.find(one => one.id === sold?.shipment) ?? null};
}
const seoulDay = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul'});
// 기록 탭의 줄, 최근 것부터: 직접 적은 것(record가 있다)과, 있는 기록을 비춘 주문·발송·도착·소유.
// 하루에 여러 번 누른 소유는 그날 달라진 것만 한 줄이다. 타임라인에서 넣은 물건의 '산 것' 기록은 주문이 있으면 주문으로 보인다
export function recordRows(line, records, owned) {
  const {box} = boughtOf(line), rows = [], days = new Map();
  const put = (at, text, small) => { if (at) rows.push({at, text, small}); };
  put(line?.at && line.platform === 'manual' ? seoulDay.format(new Date(line.at)) : line?.at, '주문', line && platformText(line)); // 직접 넣은 주문은 날짜까지만 안다
  put(box?.shipped_at, '발송', box?.carrier);
  put(box?.delivered_at, '도착', box?.carrier);
  for (const one of owned) { const key = seoulDay.format(new Date(one.changed_at)), day = days.get(key); if (day) day.last = one; else days.set(key, {first:one, last:one}); }
  for (const {first, last} of days.values()) if (first.before_value !== last.after_value && last.after_value) put(last.changed_at, last.after_value === 'true' ? '소유 켬' : '소유 끔');
  for (const one of records) if (one.type !== 'buy') rows.push({at:one.date, text:one.text ?? '', files:one.files, record:one}); else if (!line) put(one.date, '구매');
  return rows.sort((a, b) => moment(b.at) - moment(a.at));
}

// 카테고리 자신부터 맨 위 갈래, 모든 카테고리까지. 표준 분류의 값은 위 갈래의 값에 번호를 이은 것이다(el-17-1 → el-17 → el)
export function categoryLine(category) {
  const parts = category ? category.split('-') : [];
  return [...parts.map((_, i) => parts.slice(0, parts.length - i).join('-')), EVERY];
}
export const keysAt = (details, category) => (details.byCategory.get(category) ?? []).map(row => row.attribute);
// 프로덕트에서 먼저 뜨는 키: 카테고리의 키부터 위 갈래의 키까지, 이미 적은 것은 빼고. 카테고리가 없으면 없다
export function firstKeys(details, {id, category}) {
  const written = new Set((details.byProduct.get(id) ?? []).map(one => one.attribute));
  return category ? [...new Set(categoryLine(category).flatMap(one => keysAt(details, one)))].filter(one => !written.has(one)) : [];
}
const byUse = (details, table) => details.attributes.filter(one => details.uses.get(one.attribute_id)[table])
  .sort((a, b) => details.uses.get(b.attribute_id)[table] - details.uses.get(a.attribute_id)[table] || a.attribute_id - b.attribute_id);
// 물건에서 먼저 뜨는 키: 다른 물건에 적어 본 것. 이 물건에 이미 적은 것은 뺀다
export function firstThingKeys(details, {id}) {
  const written = new Set((details.byThing.get(id) ?? []).map(one => one.attribute));
  return byUse(details, THING).filter(one => !written.has(one));
}

// 뜨는 키. 치기 전에는 먼저 뜨는 키(first) 모두. 치는 동안에는 맞는 것만, first부터 그다음은 많이 쓴 것부터. 다 치면 사라진다
export function suggestKeys(details, typed, first = [], most = 5) {
  const word = bare(typed);
  if (!word) return first;
  return [...new Set([...first, ...byUse(details, PRODUCT), ...details.attributes])].filter(one => bare(one.name) !== word && namesOf(one).some(name => bare(name).includes(word))).slice(0, most);
}
