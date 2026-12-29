// 물건 화면의 계산. 구매 화면이 읽은 것(connect의 결과)에 상세정보를 붙인다.
// 값은 프로덕트와 물건에 따로 적히고, 물건은 프로덕트의 값을 베끼지 않고 비춰 보인다. 같은 키가 둘 다에 있으면 물건의 값이 먼저다.
import {matchesWords, normalizeSearch, searchWords} from '../../search.js';
import {holderOf} from '../purchases/purchases-model.js';

export const OWNER = 'hojin';
export const PRODUCT = 'product', THING = 'thing', EVERY = 'every'; // EVERY: 모든 카테고리(표에는 빈 글)
// 띄어쓰기, 대소문자, 전각 차이만 있으면 같은 키다(DB의 purchase.attribute_key와 같은 셈)
const bare = name => normalizeSearch(name).replace(/\s/g, '');
export const sameKey = (one, other) => bare(one) === bare(other);
const namesOf = attribute => [attribute.name, ...attribute.other_names];
export const findKey = (details, name) => details.attributes.find(one => sameKey(one.name, name)) ?? details.attributes.find(one => namesOf(one).some(other => sameKey(other, name)));

// 한 곳의 키마다 보이는 값 하나: 호진 님의 값이 먼저이고, 없으면 마지막에 적은 것. ids는 호진 님의 값이 적힌 번호들
function shownValues(rows, id) {
  const byKey = new Map();
  for (const row of [...rows].sort((a, b) => (b.written_by === OWNER) - (a.written_by === OWNER) || Date.parse(b.written_at) - Date.parse(a.written_at))) {
    if (!byKey.has(row.attribute_id)) byKey.set(row.attribute_id, {...row, ids:[]});
    if (row.written_by === OWNER) byKey.get(row.attribute_id).ids.push(row[id]);
  }
  return [...byKey.values()].sort((a, b) => a.attribute_id - b.attribute_id);
}
const group = (rows, keyOf) => { const groups = new Map(); for (const row of rows) { const key = keyOf(row); if (key) groups.set(key, [...groups.get(key) ?? [], row]); } return groups; };
// rows: attributes.js의 read가 준 것. 프로덕트의 값은 적은 번호가 지금 든 프로덕트를 따라간다
export function connectDetails(data, {attributes, categories = [], products, things, writers}) {
  const byId = new Map(attributes.map(one => [one.attribute_id, one])), writerByKey = new Map(writers.map(one => [one.key, one]));
  const put = (rows, id) => shownValues(rows, id).map(row => ({...row, attribute:byId.get(row.attribute_id), writer:writerByKey.get(row.written_by), mine:row.written_by === OWNER}));
  const uses = new Map(attributes.map(one => [one.attribute_id, {[PRODUCT]:0, [THING]:0}]));
  for (const row of products) uses.get(row.attribute_id)[PRODUCT]++;
  for (const row of things) uses.get(row.attribute_id)[THING]++;
  return {
    attributes, uses,
    byCategory:group([...categories].sort((a, b) => a.position - b.position).map(row => ({category:row.category || EVERY, attribute:byId.get(row.attribute_id)})), row => row.category),
    byProduct:new Map([...group(products, row => holderOf(data, row.product_number)?.id)].map(([key, rows]) => [key, put(rows, 'product_number')])),
    byThing:new Map([...group(things, row => row.thing_id)].map(([key, rows]) => [key, put(rows, 'thing_id')])),
  };
}
export function detailsOf(details, {thing, product}) {
  const own = details.byThing.get(thing.id) ?? [], keys = new Set(own.map(one => one.attribute_id));
  return {own, shared:(details.byProduct.get(product.id) ?? []).filter(one => !keys.has(one.attribute_id))};
}

const longDay = new Intl.DateTimeFormat('ko-KR', {timeZone:'UTC', year:'numeric', month:'long', day:'numeric'});
export function valueText({attribute, value}) {
  if (attribute.value_type === 'date') return longDay.format(new Date(value + 'T00:00:00Z'));
  if (attribute.value_type !== 'number') return value;
  const number = Number(value).toLocaleString('ko-KR', {maximumFractionDigits:10}), {unit} = attribute;
  return unit ? number + (/^[A-Za-z]/.test(unit) ? ' ' : '') + unit : number;
}
// 키의 종류에 맞지 않는 값일 때의 안내
export const misfitText = ({name, value_type, unit}) => value_type === 'date' ? `'${name}'에는 2026-12-29처럼 날짜를 적어 주세요.` : `'${name}'에는 숫자를 적어 주세요.` + (unit ? ` 단위는 ${unit}예요.` : '');

// 물건마다 {thing, product, line}. 산 기록이 없는 물건은 line이 null
export const thingEntries = ({thingById, lineById, productById}) => [...thingById.values()].map(thing => {
  const line = lineById.get(thing.order_id + '-' + thing.line_no) ?? null;
  return {thing, line, product:line?.product ?? productById.get(thing.product) ?? null};
}).filter(entry => entry.product);
export const nameOf = ({thing, product}) => thing.alias ?? product.name;
export const siblings = (entries, {thing, product}) => entries.filter(one => one.product === product && one.thing !== thing);

// 목록의 줄: 가진 물건. 최근에 산 것부터. 같은 프로덕트에서 별칭도 따로 적은 값도 없는 것끼리는 한 줄이고 count에 개수가 있다
export function thingRows(entries, details) {
  const plain = new Map(), rows = [];
  for (const entry of entries.filter(({thing}) => thing.owned)) {
    const apart = Boolean(entry.thing.alias) || details.byThing.has(entry.thing.id), row = plain.get(entry.product);
    if (!apart && row) { row.count++; continue; }
    const made = {...entry, count:1};
    if (!apart) plain.set(entry.product, made);
    rows.push(made);
  }
  const at = ({line}) => Date.parse(line?.at) || 0;
  return rows.sort((a, b) => at(b) - at(a));
}
// 줄이 든 맨 위 갈래, 물건이 많은 것부터
export function topCategories(rows, topOf) {
  const counts = new Map();
  for (const {product, count} of rows) { const top = topOf(product.category); if (top) counts.set(top, (counts.get(top) ?? 0) + count); }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([top]) => top);
}
// 이름, 카테고리와 그 위 갈래, 키와 값까지 찾는다
// topOf(값): 맨 위 갈래. categoryText(값): 위 갈래까지 이은 이름
export function findRows(rows, details, {category = '', typed = '', topOf = key => key, categoryText = () => ''}) {
  const words = searchWords(typed);
  return rows.filter(row => (!category || topOf(row.product.category) === category) && (!words.length || matchesWords([
    nameOf(row), row.product.name, categoryText(row.product.category), ...Object.values(detailsOf(details, row)).flat().flatMap(one => [...namesOf(one.attribute), one.value, valueText(one)])], words)));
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
