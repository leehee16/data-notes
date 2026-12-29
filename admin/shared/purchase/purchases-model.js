// 구매 화면의 계산. 산 상품 한 줄에서 인식(줄마다), 구분과 카테고리(프로덕트마다), 받음(상자마다), 소유(물건마다)를 답한다.
import {matchesWords, normalizeSearch, searchWords} from '../../search.js';

// DB에 적는 값과 화면의 말
export const DURABLE = 'durable', SAME = 'same';
export const KINDS = [[DURABLE, '내구재'], ['consumable', '소모품'], ['service', '서비스']];
export const kindText = kind => KINDS.find(([value]) => value === kind)?.[1] ?? '';
export const PLATFORM_LABEL = new Map([
  ['coupang', '쿠팡'], ['naverpay', '네이버페이'], ['aladin', '알라딘'], ['taobao', '타오바오'], ['aliexpress', '알리익스프레스'], ['ssg', 'SSG'],
  ['applestore', 'Apple Store'], ['apple', 'App Store'], ['cafe24', '카페24'], ['shopify', 'Shopify'], ['cgv', 'CGV'], ['fastcampus', '패스트캠퍼스'],
]);
// 주문 기록이 온 곳
const ORIGIN_LABEL = new Map([
  ['naver_mail', '네이버 메일'], ['gmail', 'Gmail'], ['coupang_export', '쿠팡 주문내역 파일'], ['naverpay_export', '네이버페이 주문내역 파일'], ['taobao_export', '타오바오 주문내역 파일'],
]);
export const platformText = line => PLATFORM_LABEL.get(line.platform) ?? line.platform;
// 결제수단의 이름, 많이 낸 것부터. 취소된 결제는 모두 취소됐을 때만 보인다
export const methodText = payment => payment.method ?? '결제수단 정보 없음';
export function paymentText(order) {
  const all = order?.payments ?? [], kept = all.filter(payment => payment.status !== '취소');
  return [...new Set((kept.length ? kept : all).filter(payment => payment.method).map(methodText))].join(' + ');
}
export const originText = order => (order?.origins ?? []).map(origin => ORIGIN_LABEL.get(origin) ?? origin).join(', ');
// 주문, 상품 줄, 배송의 상태
const STATUS_LABEL = new Map([
  ['ordered', '주문'], ['shipping', '배송중'], ['delivered', '배송완료'], ['confirmed', '구매확정'], ['partially_canceled', '부분취소'], ['canceled', '취소'], ['returned', '반품'],
]);
const statusText = status => STATUS_LABEL.get(status) ?? status ?? '';
// 직접 받았다고 누른 것은 가게와 택배사의 기록(recorded)과 섞지 않고 따로 적는다
export const stateText = ({status, recorded, received}) => received && status === 'delivered' && recorded !== status ? `${statusText(recorded)} · 직접 받음` : statusText(status);
// 판매자. 산 곳과 같은 이름(쿠팡의 '쿠팡(주)')이면 새로 알려 주는 것이 없어 비운다
const bare = name => name.replace(/\(주\)|㈜|주식회사|\s/g, '').toLowerCase();
export const sellerText = line => line.seller && bare(line.seller) !== bare(platformText(line)) ? line.seller : '';

// 주문서에 적힌 이름 가운데 프로덕트 이름에 없는 것(용량, 개수, 색). 이름을 직접 바꾼 것처럼 앞머리부터 다르면 적힌 그대로
const parts = text => text.split(/, | \/ /).map(part => part.trim()).filter(Boolean);
export const orderedText = line => [line.name, line.option].filter(Boolean).join(' / ');
export function extraText(line) {
  const ordered = parts(orderedText(line)), known = parts(line.product.name);
  return ordered[0] === known[0] ? ordered.filter(part => !known.includes(part)).join(', ') : orderedText(line);
}

const time = at => Date.parse(at) || 0;

// 창구가 보낸 것을 줄에 붙인다. 최근에 산 것부터
// orders: 주문마다 번호, 금액, 모든 줄, 결제, 배송(읽지 못하면 비어 있다). aliases: 물건 번호 → 별칭
export function connect({products, lines, things, orders = []}, aliases = new Map()) {
  const orderById = new Map(orders.map(order => [order.order_id, order]));
  const productById = new Map(products.map(p => [p.id, {...p, lines:[], things:[]}]));
  const all = lines.map(line => ({...line, id:line.order_id + '-' + line.line_no, product:productById.get(line.product) ?? null, order:orderById.get(line.order_id) ?? null, things:[]}))
    .sort((a, b) => time(b.at) - time(a.at) || a.order_id.localeCompare(b.order_id) || a.line_no - b.line_no);
  const lineById = new Map(all.map(line => [line.id, line]));
  for (const line of all) line.product?.lines.push(line);
  for (const sent of [...things].sort((a, b) => a.unit - b.unit)) {
    const thing = {...sent, alias:aliases.get(sent.id) ?? null}, line = lineById.get(thing.order_id + '-' + thing.line_no);
    if (line) line.things.push(thing); else productById.get(thing.product)?.things.push(thing); // 산 기록 없이 직접 등록한 물건
  }
  const thingById = new Map([...all, ...productById.values()].flatMap(holder => holder.things).map(thing => [thing.id, thing]));
  return {lines:all, lineById, productById, thingById};
}

// 내구재, 소모품, 아직 구분이 없는 것. 서비스는 받거나 가질 것이 없다
export const isGoods = product => product.kind !== 'service';
export const isOpen = line => line.recognized && !line.product?.kind;
export const pieces = line => (line.quantity ?? 1) * (line.item_count ?? 1);
// 직접 적은 수를 저장이 끝나기 전에도 물건 줄에 보인다. 서버의 답이 오면 그것으로 바뀐다.
// 11개부터는 묶음 하나(DB의 rules.classification_threshold와 같은 값). 있다고 직접 적은 물건은 수를 줄여도 남는다
const SPLIT_MAX = 10;
export function setItemCount(data, line, count) {
  Object.assign(line, {item_count:count, item_count_by:'input'});
  const total = pieces(line), want = total > SPLIT_MAX ? 1 : total, bought = total > SPLIT_MAX ? total : null;
  const owned = line.things.find(thing => thing.owned_by === 'rule')?.owned ?? false, product = line.things[0]?.product ?? line.product?.id;
  const kept = line.things.filter(thing => thing.unit <= want || thing.owned && thing.owned_by === 'input');
  for (const thing of line.things) if (!kept.includes(thing)) data.thingById.delete(thing.id);
  for (let unit = 1; unit <= want; unit++) {
    if (kept.some(thing => thing.unit === unit)) continue;
    const thing = {id:`${line.id}#${unit}`, order_id:line.order_id, line_no:line.line_no, unit, product, owned, owned_by:'rule', alias:null};
    kept.push(thing);
    data.thingById.set(thing.id, thing);
  }
  line.things = kept.sort((a, b) => a.unit - b.unit);
  for (const thing of line.things) thing.bought = thing.unit === 1 ? bought : null;
}
// 프로덕트에 이어진 주문(인식한 줄)과 물건. 물건은 산 순서대로이고 직접 등록한 것이 뒤에 온다. 소유는 구분을 정한 뒤에 묻는다
export const ordersOf = product => product.lines.filter(line => line.recognized);
export const thingsOf = product => product.kind && isGoods(product)
  ? [...ordersOf(product).flatMap(line => line.things.map((thing, i) => ({thing, line, number:line.things.length > 1 ? i + 1 : null}))), ...product.things.map(thing => ({thing, line:null, number:null}))] : [];
// 카테고리마다 인식한 프로덕트가 몇 개인지
export function countByCategory({productById}) {
  const counts = new Map();
  for (const product of productById.values()) if (product.category && ordersOf(product).length) counts.set(product.category, (counts.get(product.category) ?? 0) + 1);
  return counts;
}
// 고른 줄이 든 주문들. 같이 산 상품과 제외한 줄까지 주문의 줄이 모두 있다
export function wholeOrders(data, lines) {
  const ids = new Set(lines.map(line => line.order_id));
  return byOrder(data.lines.filter(line => ids.has(line.order_id)));
}
// 금액. 모르면 비운다
const krw = 'KRW';
export const moneyText = (amount, currency) => amount === null || amount === undefined ? ''
  : (currency ?? krw) === krw ? Number(amount).toLocaleString('ko-KR') + '원' : new Intl.NumberFormat('ko-KR', {style:'currency', currency}).format(amount);
// 총액이 나온 차례대로 [이름, 금액]. 할인은 있을 때만
export function orderMoney({total, discount, shipping_fee, currency}) {
  const part = (label, amount, sign = '') => amount === null || amount === undefined ? [] : [[label, sign + moneyText(amount, currency)]];
  return [...Number(discount) ? part('할인', discount, '−') : [], ...part('배송비', shipping_fee), ...part('총액', total)];
}
// 주문서의 모든 줄. 취소·반품한 줄에는 답할 것(line)이 없다. 주문의 값을 읽지 못했으면 답할 줄만
export function orderLines(data, lines) {
  const [{order}] = lines;
  return order?.lines ? order.lines.map(sent => ({...sent, line:data.lineById.get(order.order_id + '-' + sent.line_no) ?? null}))
    : lines.map(line => ({line_no:line.line_no, name:line.name, option:line.option, quantity:line.quantity, seller:line.seller, line}));
}

// ── 태그 ── tags: [{name, numbers}]. numbers는 붙일 때의 번호이고, 프로덕트를 묶거나 나누면 그 번호가 든 프로덕트를 따라간다
export const holderOf = ({lineById, productById}, number) => lineById.get(number)?.product ?? productById.get(number) ?? null;
export const sameTag = (one, other) => normalizeSearch(one) === normalizeSearch(other);
export const tagNumbers = (data, product, tag) => tag.numbers.filter(number => holderOf(data, number) === product);
// 새로 붙일 번호. 프로덕트의 번호가 취소된 주문이면 화면에 있는 가장 오래된 줄의 번호
export const tagNumber = (data, product) => data.lineById.has(product.id) || !product.lines.length ? product.id : product.lines.at(-1).id;
// 고르는 차례: 붙은 것이 앞, 나머지는 많이 쓴 순서
export function tagOrder(data, product, tags) {
  const ranked = tags.map(tag => ({name:tag.name, on:tagNumbers(data, product, tag).length > 0, count:new Set(tag.numbers.map(number => holderOf(data, number)).filter(Boolean)).size}));
  return ranked.sort((a, b) => b.on - a.on || b.count - a.count || a.name.localeCompare(b.name, 'ko')).map(tag => tag.name);
}
export const ownedCount = line => line.things.filter(thing => thing.owned).length;

// 목록의 탭. 창구의 recognized와 confirmed에서 나온다: 아직 안 본 것, 내 배지를 붙인 것, 제외한 것
export const TABS = [['waiting', '검토 대기'], ['mine', '내 구매'], ['out', '제외']];
export const tabOf = line => !line.recognized ? 'out' : line.confirmed ? 'mine' : 'waiting';
// 화면에 남겨 둘 자리: 새로 읽거나 탭을 바꿀 때만 다시 정한다.
// asked: 구분을 묻던 줄(답해도 버튼이 남아 고쳐 누를 수 있다). stay: 인식을 누른 줄 → 누를 때 있던 탭
export const place = (data, before) => ({asked:new Set([...before?.asked ?? [], ...data.lines.filter(isOpen).map(line => line.id)]), stay:before?.stay ?? new Map()});
// 같은 주문끼리 묶는다
export function byOrder(lines) {
  const groups = new Map();
  for (const line of lines) { if (!groups.has(line.order_id)) groups.set(line.order_id, []); groups.get(line.order_id).push(line); }
  return [...groups.values()];
}
// 이어진 주문을 산 날끼리 묶는다. 날짜는 한 번만 보인다
const koreanDay = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul'});
export function byDay(groups) {
  const days = [];
  for (const lines of groups) {
    const day = lines[0].at ? koreanDay.format(new Date(lines[0].at)) : null;
    if (days.at(-1)?.day === day) days.at(-1).orders.push(lines); else days.push({day, orders:[lines]});
  }
  return days;
}
// 고른 탭의 줄과 탭마다 줄 수. matches(줄): 검색 중이면 찾은 줄만 보이고 센다
export function sections(data, {stay}, tab, matches = null) {
  const counts = Object.fromEntries(TABS.map(([key]) => [key, 0])), lines = matches ? data.lines.filter(matches) : data.lines;
  for (const line of lines) counts[tabOf(line)]++;
  return {counts, shown:byOrder(lines.filter(line => (stay.get(line.id) ?? tabOf(line)) === tab))};
}
// 주문을 가르지 않고 size줄씩 넘긴다
export function pages(groups, size) {
  const result = [];
  let page = [], lines = 0;
  for (const group of groups) {
    page.push(group);
    if ((lines += group.length) >= size) { result.push(page); page = []; lines = 0; }
  }
  if (page.length) result.push(page);
  return result;
}

// ── 누른 것을 화면에 먼저 보인다. 물건 수처럼 다시 계산해야 하는 것은 창구의 답을 기다린다 ──
// 직접 답한 소유가 먼저이고, 없으면 도착한 내구재는 소유, 소모품은 무소유(DB의 규칙과 같다)
function settle(line) {
  for (const thing of line.things) if (thing.owned_by !== 'input') {
    const kind = line.product?.kind, owned = kind === DURABLE && line.delivered ? true : kind === 'consumable' ? false : null;
    Object.assign(thing, {owned, owned_by:owned === null ? null : 'rule'});
  }
}
export function setKind(product, kind) {
  product.kind = kind;
  product.lines.forEach(settle);
}

// 받음 표시가 있는 줄: 아직 안 온 것과 직접 받았다고 누른 것. 가게 기록으로 도착한 것에는 없다
export const hasParcel = line => Boolean(line.product) && isGoods(line.product) && (!line.delivered || Boolean(line.received));
export function setReceived(line, received) {
  line.received = received || null;
  line.delivered = received;
  settle(line);
}

// 이름과 옵션이 같은 줄끼리는 늘 한 프로덕트라서, 다른 것이 섞여 있을 때만 나눌 수 있다. 제외한 줄은 프로덕트에 들지 않는다
const words = line => JSON.stringify([line.platform, line.name, line.option || null]);
export const canSplit = line => line.product.lines.some(other => other.recognized && words(other) !== words(line));

// 바꿀 프로덕트 찾기: 인식한 줄이 있는 것만, 이름순
export function otherProducts(data, product, typed) {
  const found = searchWords(typed);
  return [...data.productById.values()].filter(p => p !== product && p.lines.some(line => line.recognized) && matchesWords([p.name], found))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

// 카테고리는 직접 고른 것(input_category)이 먼저이고, 없으면 바탕의 것(base_category). 고른 것이나 바탕의 것을 누르면 바탕으로 돌아간다.
// 바탕은 에이전트나 규칙이 고른 것이고 화면에 그 이름(base_by)이 붙는다. 임시 값에는 이름이 없다
// 규칙이 고른 것이면 base_by가 rule이다
export const byText = by => by === 'rule' ? '규칙' : by ?? '';
export const pickedBy = product => product.category && !product.input_category ? byText(product.base_by) || null : null;
export function setCategory(product, category) {
  product.input_category = category;
  product.category = category ?? product.base_category;
}

// ── 바꾼 기록 ──
const onOff = value => value === 'true' ? '켬' : '끔';
const FIELDS = {
  name:['이름', value => value], category:['카테고리', (value, categoryText) => categoryText(value) || value], kind:['구분', kindText], recognized:['인식', onOff], confirmed:['배지', value => value === 'true' ? '붙임' : '뗌'], received:['택배', value => value === 'true' ? '받음' : '오는 중'], owned:['소유', onOff], alias:['별칭', value => value, '비움'], tag:['태그', value => value, '뺌'], attribute:['속성', value => value, '비움'], memo:['메모', value => value, '비움'],
  item_count:['물건', value => value + '개'], answer:['묶음', value => value === SAME ? '같은 프로덕트' : '다른 프로덕트'],
  parent_product_id:['상위', value => value], remaining_count:['남은 것', value => value + '개'],
};
// 한 번에 바꾼 것(주문 통째로 끄기)은 한 줄로 모은다. 비어 있는 뒤의 값은 규칙이 정한 처음 값으로 돌아간 것(별칭, 태그, 속성, 메모는 처음 값이 없다)
// categoryText(값): 카테고리의 이름(product-categories.js)
export function changeRows(changes, categoryText) {
  const rows = [];
  for (const change of changes) {
    const last = rows.at(-1), mark = JSON.stringify([change.at, change.field, change.before, change.after]);
    if (last?.mark === mark && change.field !== 'name') { last.count += change.count ?? 1; continue; }
    const [label, text, none = '처음 값'] = FIELDS[change.field];
    rows.push({mark, at:change.at, name:change.name ?? '등록했던 물건', count:change.count ?? 1, label,
      before:change.before === null ? '' : text(change.before, categoryText), after:change.after === null ? none : text(change.after, categoryText) + (change.compared ? ' · ' + change.compared : '')});
  }
  return rows;
}
