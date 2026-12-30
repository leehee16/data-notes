// '수신함'의 계산. 화면 없이 Node에서 시험한다.
// 대시보드 수신함 카드와 알림센터(/notifications/)가 같이 쓴다.
import {PLATFORM_LABEL, hasParcel, isGoods} from '../purchase/purchases-model.js';
import {amountLabel} from '../amount.js';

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

export const rowKey = row => row.kind + ' ' + row.id;
// 글과 주문을 한 모양의 줄로 바꿔 수신함(안 연 것)과 보관됨(연 것)으로 나눈다. 수신함은 새로 온 것부터, 보관됨은 나중에 연 것부터.
// viewed_at: 연 때, 안 열었으면 null. moves: 방금 옮겨서 아직 다시 읽지 않은 것(rowKey → {at}), DB의 답보다 앞선다
export function splitInbox(posts, orders, moves = new Map(), phones = []) {
  const rows = [
    ...posts.map(post => ({kind:'post', id:post.id, at:post.created_at, viewed:post.viewed_at, title:post.title, from:post.writer_name, badge:post.writer_badge})),
    ...orders.map(order => ({kind:'order', id:order.id, at:order.at, viewed:order.viewed_at, title:orderTitle(order), from:orderFrom(order), order})),
    ...phones.map(phone => ({kind:'iphone', id:phone.id, at:phone.at, viewed:phone.viewed_at, title:phone.title ?? '', from:phone.app ?? '', phone})),
  ].map(row => moves.has(rowKey(row)) ? {...row, viewed:moves.get(rowKey(row)).at} : row);
  const newest = (a, b) => Date.parse(b.at) - Date.parse(a.at);
  return {
    inbox:rows.filter(row => !row.viewed).sort(newest),
    archived:rows.filter(row => row.viewed).sort((a, b) => Date.parse(b.viewed) - Date.parse(a.viewed) || newest(a, b)),
  };
}

// 수신함(아직 열지 않은 글·주문)의 개수. 알림센터 메뉴의 미읽음 점과 수신함 위젯 건수가 쓴다.
export const inboxUnreadCount = (posts, orders, moves, phones) => splitInbox(posts, orders, moves, phones).inbox.length;

// ── 주문 팝업에서 정하는 것 ──
// 주문의 물건마다 구매 화면의 줄. 아직 못 읽었거나 취소·반품이면 null
export const orderLines = (data, order) => order.items.map(item => data?.lineById.get(order.id + '-' + item.line_no) ?? null);
// 소유는 구매 화면처럼 인식했고 구분이 있는 물건에만 묻는다
export const askOwned = line => Boolean(line.recognized && line.product?.kind && isGoods(line.product) && line.things.length);
// 받음은 주문에 한 번 묻는다. 가게 기록으로 이미 도착한 것에는 묻지 않는다
export const parcels = lines => lines.filter(line => line?.recognized && hasParcel(line));
