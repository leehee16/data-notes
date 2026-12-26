// 구매 화면의 계산. 산 상품 한 줄에서 인식(줄마다), 구분(프로덕트마다), 소유(내구재의 물건마다)를 답한다.
import {matchesWords, searchWords} from '../../search.js';

// DB에 적는 값과 화면의 말
export const DURABLE = 'durable', SAME = 'same';
export const KINDS = [[DURABLE, '내구재'], ['consumable', '소모품'], ['service', '서비스']];
export const kindText = kind => KINDS.find(([value]) => value === kind)?.[1] ?? '';
export const PLATFORM_LABEL = new Map([
  ['coupang', '쿠팡'], ['naverpay', '네이버페이'], ['aladin', '알라딘'], ['taobao', '타오바오'], ['aliexpress', '알리익스프레스'], ['ssg', 'SSG'],
  ['applestore', 'Apple Store'], ['apple', 'App Store'], ['cafe24', '카페24'], ['shopify', 'Shopify'], ['cgv', 'CGV'], ['fastcampus', '패스트캠퍼스'],
]);

const time = at => Date.parse(at) || 0;

// 창구가 보낸 것을 줄에 붙인다. 최근에 산 것부터
export function connect({products, lines, things}) {
  const productById = new Map(products.map(p => [p.id, {...p, lines:[]}]));
  const all = lines.map(line => ({...line, id:line.order_id + '-' + line.line_no, product:productById.get(line.product) ?? null, things:[]}))
    .sort((a, b) => time(b.at) - time(a.at) || a.order_id.localeCompare(b.order_id) || a.line_no - b.line_no);
  const lineById = new Map(all.map(line => [line.id, line]));
  for (const line of all) line.product?.lines.push(line);
  for (const thing of [...things].sort((a, b) => a.unit - b.unit)) lineById.get(thing.order_id + '-' + thing.line_no)?.things.push({...thing});
  return {lines:all, lineById, productById};
}

export const isOpen = line => line.recognized && !line.product?.kind;
export const pieces = line => (line.quantity ?? 1) * (line.item_count ?? 1);
export const ownedCount = line => line.things.filter(thing => thing.owned).length;

// 화면에 남겨 둘 자리: 답한 줄이 누르자마자 다른 곳으로 옮겨 가지 않게, 새로 읽을 때만 다시 나눈다.
// todo: 고를 것에 있던 줄. out: 뺀 것에만 있는 줄
export function place(data, before) {
  const todo = new Set(before?.todo), out = new Set(before?.out);
  for (const line of data.lines) {
    if (isOpen(line)) todo.add(line.id);
    if (line.recognized) out.delete(line.id); else if (!before) out.add(line.id);
  }
  return {todo, out};
}
// 같은 주문끼리 묶는다. 고를 것이 하나라도 있는 주문은 통째로 위에 둔다
export function byOrder(lines) {
  const groups = new Map();
  for (const line of lines) { if (!groups.has(line.order_id)) groups.set(line.order_id, []); groups.get(line.order_id).push(line); }
  return [...groups.values()];
}
export function sections(data, {todo, out}) {
  const shown = byOrder(data.lines.filter(line => !out.has(line.id))), asking = lines => lines.some(line => todo.has(line.id));
  return {
    todo:shown.filter(asking), rest:shown.filter(lines => !asking(lines)),
    count:shown.flat().filter(isOpen).length, out:data.lines.filter(line => !line.recognized),
  };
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
// 직접 답한 소유가 먼저이고, 없으면 도착한 내구재는 소유(DB의 규칙과 같다)
function settle(line) {
  for (const thing of line.things) if (thing.owned_by !== 'input') {
    const owned = line.product?.kind === DURABLE && line.delivered ? true : null;
    Object.assign(thing, {owned, owned_by:owned && 'rule'});
  }
}
export function setKind(product, kind) {
  product.kind = kind;
  product.lines.forEach(settle);
}

// 이름과 옵션이 같은 줄끼리는 늘 한 프로덕트라서, 다른 것이 섞여 있을 때만 나눌 수 있다. 뺀 줄은 프로덕트에 들지 않는다
const words = line => JSON.stringify([line.platform, line.name, line.option || null]);
export const canSplit = line => line.product.lines.some(other => other.recognized && words(other) !== words(line));

// 바꿀 프로덕트 찾기: 인식한 줄이 있는 것만, 이름순
export function otherProducts(data, product, typed) {
  const found = searchWords(typed);
  return [...data.productById.values()].filter(p => p !== product && p.lines.some(line => line.recognized) && matchesWords([p.name], found))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}
