// 데이터 채우기의 계산. 창구가 보낸 것을 프로덕트마다 묶고, 어느 탭에 보일지와 다음에 물을 것을 정한다.
import {matchesWords, searchWords} from '../../search.js';

export const HAVE = '있음', GONE = '없음', SAME = '같음', APART = '다름';
export const KINDS = ['남는 물건', '소모품', '물건 아님'];
export const DIRECT = '직접';
const CONSUMABLE = '소모품';

const time = at => Date.parse(at) || 0;
export const byName = (a, b) => a.name.localeCompare(b.name, 'ko');
export const registered = id => id.startsWith('input-'); // 산 기록 없이 직접 등록한 번호

// 프로덕트마다 산 기록(최근 것부터)과 물건을 붙인다
export function connect({products, lines, things, answers, asks}) {
  const productById = new Map(products.map(p => [p.id, {...p, lines:[], things:[], answers:[]}]));
  const lineById = new Map(lines.map(line => [line.id, {...line, things:[]}]));
  for (const p of productById.values()) p.parent = productById.get(p.parent) ?? null;
  for (const line of [...lineById.values()].sort((a, b) => time(b.at) - time(a.at) || a.id.localeCompare(b.id))) productById.get(line.product)?.lines.push(line);
  for (const item of [...things].sort((a, b) => (a.unit ?? 0) - (b.unit ?? 0) || a.id.localeCompare(b.id, 'en', {numeric:true}))) {
    const product = productById.get(item.product), line = lineById.get(item.line) ?? null;
    if (!product) continue;
    const thing = {...item, product, line};
    product.things.push(thing);
    line?.things.push(thing);
  }
  for (const answer of answers) for (const id of new Set([answer.product_a, answer.product_b])) productById.get(id)?.answers.push(answer);
  return {products:[...productById.values()], productById, asks:asks.map(pair => pair.map(id => productById.get(id))).filter(([a, b]) => a?.things.length && b?.things.length)};
}

export const isOpen = product => product.things.some(thing => thing.ownership === null);
// 규칙이 못 정해서 같은 상품인지 먼저 물을 상대
export const askWith = (data, product) => data.asks.find(pair => pair.includes(product))?.find(other => other !== product) ?? null;

// 정할 것: 직접 등록한 것, 최근에 산 것부터. '나중에'를 누른 것은 누른 차례대로 맨 뒤
export function queue(data, later = []) {
  const place = product => later.indexOf(product.id), at = product => product.lines.length ? time(product.lines[0].at) : Infinity;
  return data.products.filter(p => p.things.length && isOpen(p)).sort((a, b) => place(a) - place(b) || (at(a) === at(b) ? 0 : at(b) - at(a)) || byName(a, b));
}
// 있음, 없음: 물건을 모두 정한 프로덕트 가운데 그 답이 하나라도 있는 것
export const decided = (data, value) => data.products.filter(p => p.things.length && !isOpen(p) && p.things.some(t => t.ownership === value)).sort(byName);

// 물건에 적은 줄이 바뀐 것을 화면의 물건에 옮긴다. 안 적었으면 소모품은 없음으로 본다(DB의 gold.refresh_thing_mark와 같다)
export function mark(thing, ownership) {
  const rule = ownership === null && thing.product.kind === CONSUMABLE;
  Object.assign(thing, {ownership:rule ? GONE : ownership, by:rule ? '규칙' : ownership === null ? null : DIRECT});
}
export function applyChange(data, {before, after}) {
  const rows = new Map((after.thing ?? []).map(row => [row.thing_id, row])), ids = new Set([...before.thing ?? [], ...after.thing ?? []].map(row => row.thing_id));
  for (const product of data.products) for (const thing of product.things) if (ids.has(thing.id)) {
    const row = rows.get(thing.id);
    mark(thing, row?.ownership ?? null);
    thing.left = row?.remaining_count ?? null;
  }
}

// 상위로 고를 수 없는 것: 자기 자신과, 자기를 거쳐 올라가는 것
export function isUnder(product, top) {
  for (let at = product, n = 0; at && n < 50; at = at.parent, n++) if (at === top) return true;
  return false;
}
export const found = (name, typed) => matchesWords([name], searchWords(typed));
// 등록한 물건을 이 산 기록에 이을 때 들어갈 자리: 아직 직접 안 적은 것부터
export const freeThing = line => line.things.find(thing => thing.by !== DIRECT) ?? line.things[0];
