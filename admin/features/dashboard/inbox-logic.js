// '수신함'의 계산. 화면 없이 Node에서 시험한다.
import {PLATFORM_LABEL, hasParcel, isGoods} from '../purchases/purchases-model.js';
import {amountLabel} from '../timeline/timeline-events.js';

const korea = options => new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', ...options});
const date = korea({month:'long', day:'numeric'}), clock = korea({hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
const dayNumber = at => Math.floor((at + 9 * 3600000) / 86400000);

export function arrivedText(value, now = Date.now()) {
  const at = Date.parse(value), ago = dayNumber(now) - dayNumber(at);
  return `${ago === 0 ? '오늘' : ago === 1 ? '어제' : date.format(at)} ${clock.format(at)}`;
}

const shopOf = order => PLATFORM_LABEL.get(order.platform) ?? order.platform;
// 주문 하나가 한 줄. 상품이 하나면 그 이름을 그대로 쓴다
export const orderTitle = order => order.items.length === 1 ? order.items[0].name : `${shopOf(order)}에서 산 물건 ${order.items.length}개`;
export const orderFrom = order => order.items.length === 1 ? shopOf(order) : '';
export const itemNote = (item, currency) => [item.option, item.quantity > 1 && `${item.quantity.toLocaleString('ko-KR')}개`, amountLabel(item.amount, currency)].filter(Boolean).join(' · ');

// 글과 주문을 새로 온 것부터 한 줄로 세운다. seen: 이미 연 주문 번호
export function inboxRows(posts, orders, seen) {
  return [
    ...posts.map(post => ({kind:'post', id:post.id, at:post.created_at, title:post.title, from:post.writer_name, badge:post.writer_badge})),
    ...orders.filter(order => !seen.has(order.id)).map(order => ({kind:'order', id:order.id, at:order.at, title:orderTitle(order), from:orderFrom(order), order})),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// ── 주문 팝업에서 정하는 것 ──
// 주문의 물건마다 구매 화면의 줄. 아직 못 읽었거나 취소·반품이면 null
export const orderLines = (data, order) => order.items.map(item => data?.lineById.get(order.id + '-' + item.line_no) ?? null);
// 소유는 구매 화면처럼 인식했고 구분이 있는 물건에만 묻는다
export const askOwned = line => Boolean(line.recognized && line.product?.kind && isGoods(line.product) && line.things.length);
// 받음은 주문에 한 번 묻는다. 가게 기록으로 이미 도착한 것에는 묻지 않는다
export const parcels = lines => lines.filter(line => line?.recognized && hasParcel(line));
