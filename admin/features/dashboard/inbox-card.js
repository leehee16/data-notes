// 대시보드 맨 위 '수신함': 저절로 들어왔고 아직 열지 않은 것(다른 이가 쓴 글, 새로 산 물건의 주문)을 새것부터 보여 준다.
// 열면 blog.inbox_views에 한 줄이 적히고 여기서 빠진다. 글은 글 관리가 열릴 때, 주문은 여기서 팝업을 열 때 적는다.
// 보여 줄 것이 없으면 자리도 없다. 카드 배치(dashboard-layout.js)와는 따로라서 숨기거나 옮기지 않는다.
import {writerName} from '../../design/badges.js';
import {button, el, icon} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {arrivedText, inboxRows, itemNote} from './inbox-logic.js';

const ORDERS_URL = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/recent-orders';
const shown = 3; // 한 번에 보이는 줄 수. 하나를 열면 다음 것이 올라온다
const KIND = {post:'글', order:'구매'};

export function createInbox({client, owner, hrefOf}) {
  const element = el('section', null, 'inbox');
  const title = el('h2', '수신함', 'workspace-tile-label'), box = el('div', null, 'inbox-box');
  title.id = 'inbox-title';
  element.setAttribute('aria-labelledby', title.id);
  element.hidden = true;
  element.append(title, box);
  const notice = createNotice(element);
  const stop = new AbortController();
  const signal = () => AbortSignal.any([stop.signal, AbortSignal.timeout(10000)]);
  const blog = () => client.schema('blog');
  const opened = new Set(); // 방금 연 주문. 적는 중에 다시 읽어도 되살아나지 않는다
  const sheet = popup({onClose() { draw(); void load(); }});
  let request = 0, posts = [], orders = [], seen = new Set();

  async function readPosts() {
    const {data, error} = await blog().from('inbox_posts').select('id,title,created_at,writer_name,writer_badge')
      .eq('author_id', owner).order('created_at', {ascending:false}).abortSignal(signal());
    if (error) throw error;
    return data;
  }
  async function readOrders() {
    const {data:{session}} = await client.auth.getSession();
    if (!session) throw new Error('no session');
    const response = await fetch(ORDERS_URL, {method:'POST', cache:'no-store', signal:signal(), headers:{Authorization:'Bearer ' + session.access_token}});
    if (!response.ok) throw new Error('recent-orders ' + response.status);
    const list = (await response.json()).orders;
    if (!list.length) return [list, new Set()];
    const {data, error} = await blog().from('inbox_views').select('item_id').eq('kind', 'order').in('item_id', list.map(order => order.id)).abortSignal(signal());
    if (error) throw error;
    return [list, new Set(data.map(view => view.item_id))];
  }

  function openOrder({id, title:name, order}) {
    opened.add(id);
    blog().from('inbox_views').upsert({kind:'order', item_id:id}, {onConflict:'kind,item_id', ignoreDuplicates:true})
      .then(({error}) => { if (error) throw error; }).catch(() => { opened.delete(id); }); // 못 적으면 다음에 다시 보인다
    sheet.heading.textContent = name;
    sheet.body.replaceChildren(el('p', arrivedText(order.at), 'inbox-when'), ...order.items.map(item => {
      const line = el('div', null, 'inbox-item'), note = itemNote(item, order.currency);
      line.append(el('b', item.name), ...note ? [el('small', note)] : []);
      return line;
    }));
    sheet.open();
  }
  function row(one) {
    const node = el(one.kind === 'post' ? 'a' : 'button', null, 'inbox-row'), text = el('span');
    if (one.kind === 'post') {
      const url = new URL(hrefOf('editor'), location.origin);
      url.searchParams.set('read', one.id);
      node.href = url.pathname + url.search;
    } else {
      node.type = 'button';
      node.addEventListener('click', () => openOrder(one));
    }
    const small = el('small');
    if (one.from) small.append(writerName(one.from, one.badge), ' · ');
    small.append(arrivedText(one.at));
    text.append(el('b', one.title), small);
    node.append(el('span', KIND[one.kind], 'inbox-kind'), text, icon('m9 6 6 6-6 6'));
    return node;
  }
  function draw() {
    const rows = inboxRows(posts, orders, new Set([...seen, ...opened]));
    title.replaceChildren('수신함', ...rows.length > shown ? [' ', el('span', String(rows.length), 'inbox-count')] : []);
    box.replaceChildren(...rows.slice(0, shown).map(row));
    element.hidden = !rows.length;
  }
  // 글과 주문은 다른 DB라 따로 읽고, 먼저 온 것부터 보인다. 하나가 실패하면 보이던 줄을 그대로 두고 알린다
  async function load() {
    const token = ++request;
    const take = put => value => { if (token === request) { put(value); draw(); } };
    const results = await Promise.allSettled([
      readPosts().then(take(value => { posts = value; })),
      readOrders().then(take(value => { [orders, seen] = value; })),
    ]);
    if (token !== request || stop.signal.aborted) return;
    if (results.every(({status}) => status === 'fulfilled')) { notice.clear(); return; }
    notice.bad('수신함을 불러오지 못했어요. 다시 읽기를 눌러 주세요.');
    box.append(button('다시 읽기', {small:true, onClick:load}));
    element.hidden = false;
  }
  // 밤새 열어 둔 화면도 다시 보면 새로 읽는다
  document.addEventListener('visibilitychange', () => { if (!document.hidden && element.isConnected && !sheet.isOpen) void load(); }, {signal:stop.signal});
  return {element, load, dispose() { stop.abort(); sheet.element.remove(); }};
}
