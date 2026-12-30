// 수신함이 읽는 자료: 아직 안 연 글(blog.inbox_posts)과 보관한 글(inbox_archived_posts), 최근 30일의 주문과 연 때(inbox_views).
// 대시보드 수신함(inbox-card.js)과, 화면을 열지 않은 곳에서 메뉴의 미읽음 점을 읽는 inboxMenuHint가 같이 쓴다.
import {readFunction} from '../../shared/warehouse.js';

const POST = 'id,title,created_at,writer_name,writer_badge';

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

// 둘 중 하나라도 읽지 못하면 던진다(화면은 둘을 따로 읽어 하나가 실패해도 나머지를 보여 준다).
export async function readInbox(client, owner, signal) {
  const [posts, orders] = await Promise.all([readInboxPosts(client, owner, signal), readInboxOrders(client, signal)]);
  return {posts, orders};
}
