// 수신함이 읽는 자료: 아직 안 연 글(blog.inbox_posts)과 보관한 글(inbox_archived_posts), 최근 30일의 주문과 연 때(inbox_views).
// 대시보드 수신함 카드와 알림센터(/notifications/), 메뉴의 미읽음 점(notifications/menu-hint.js)이 같이 쓴다.
import {readFunction} from '../warehouse.js';

const POST = 'id,title,created_at,writer_name,writer_badge';
const DAY = 86400000, PHONE_DAYS = 7;

export async function readInboxPosts(client, owner, signal) {
  const read = view => client.schema('blog').from(view).select(view === 'inbox_posts' ? POST : POST + ',viewed_at').eq('author_id', owner);
  const results = await Promise.all([
    read('inbox_posts').order('created_at', {ascending:false}).abortSignal(signal()),
    read('inbox_archived_posts').order('viewed_at', {ascending:false}).order('created_at', {ascending:false}).abortSignal(signal()),
  ]);
  for (const {error} of results) if (error) throw error;
  // 두 번 읽는 사이에 연 글은 한 번만
  return [...new Map(results.flatMap(({data}) => data).map(post => [post.id, post])).values()];
}

export async function readInboxOrders(client, signal) {
  const list = (await readFunction(client, 'recent-orders', {signal})).orders;
  if (!list.length) return list;
  const {data, error} = await client.schema('blog').from('inbox_views').select('item_id,viewed_at').eq('kind', 'order').in('item_id', list.map(order => order.id)).abortSignal(signal());
  if (error) throw error;
  const views = new Map(data.map(view => [view.item_id, view.viewed_at]));
  return list.map(order => ({...order, viewed_at:views.get(order.id) ?? null}));
}

// 아이폰 알림(hojin-dw)의 지난 7일. 주인의 로그인에만 있다. 눌러 읽은 것은 inbox_views(kind 'iphone')에 있고,
// 받은 지 24시간이 지난 것은 누르지 않았어도 읽음이다(예약 작업이 하루 지난 줄을 비워도 그대로다).
export async function readInboxPhones(client, owner, signal, now = Date.now()) {
  const {data:auth} = await client.auth.getSession();
  if (auth?.session?.user?.id !== owner) return [];
  const [{notifications}, views] = await Promise.all([
    readFunction(client, 'iphone-notifications', {signal, body:{days:PHONE_DAYS}}),
    client.schema('blog').from('inbox_views').select('item_id,viewed_at').eq('kind', 'iphone').abortSignal(signal()),
  ]);
  if (views.error) throw views.error;
  return withPhoneViews(notifications, views.data, now);
}
export function withPhoneViews(notifications = [], views = [], now = Date.now()) {
  const pressed = new Map(views.map(view => [view.item_id, view.viewed_at]));
  return notifications.map(one => {
    const expires = Date.parse(one.at) + DAY, expired = expires <= now;
    return {...one, expired, viewed_at:pressed.get(one.id) ?? (expired ? new Date(expires).toISOString() : null)};
  });
}

// 하나라도 읽지 못하면 던진다(화면은 둘을 따로 읽어 하나가 실패해도 나머지를 보여 준다).
export async function readInbox(client, owner, signal) {
  const [posts, orders, phones] = await Promise.all([
    readInboxPosts(client, owner, signal), readInboxOrders(client, signal), readInboxPhones(client, owner, signal),
  ]);
  return {posts, orders, phones};
}
