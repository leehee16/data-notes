// 대시보드 맨 위 '수신함': 저절로 들어왔고 아직 열지 않은 것(다른 이가 쓴 글, 새로 산 물건의 주문)을 새것부터 보여 준다.
// 열거나 '읽음'·'모두 읽음'을 누르면 blog.inbox_views에 한 줄이 적히고 '보관됨'으로 옮겨 간다. 글은 글 관리가 열릴 때, 주문은 여기서 팝업(inbox-order.js)을 열 때 적는다.
// '보관됨' 팝업에서 다시 열거나, 그 줄을 지워 수신함으로 되돌린다.
// 둘 다 비어 있으면 자리도 없다. 카드 배치(dashboard-layout.js)와는 따로라서 숨기거나 옮기지 않는다.
import {writerName} from '../../design/badges.js';
import {button, el, empty} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {readFunction} from '../../shared/warehouse.js';
import {arrivedText, rowKey, splitInbox} from './inbox-logic.js';
import {createOrderSheet} from './inbox-order.js';

const shown = 3; // 한 번에 보이는 줄 수. 하나가 빠지면 다음 것이 올라온다
const KIND = {post:'글', order:'구매'};
const POST = 'id,title,created_at,writer_name,writer_badge';

export function createInbox({client, owner, hrefOf, setMenuHint}) {
  const element = el('section', null, 'inbox');
  const head = el('div', null, 'inbox-head'), title = el('h2', '수신함', 'workspace-tile-label'), box = el('div', null, 'inbox-box');
  const actions = el('div', null, 'inbox-head-actions');
  const readAll = button('모두 읽음', {small:true, onClick:() => void markAll()});
  title.id = 'inbox-title';
  element.setAttribute('aria-labelledby', title.id);
  element.hidden = true;
  readAll.hidden = true;
  const openArchive = button('보관됨', {small:true, onClick() { draw(); archive.open(); void load(); }});
  // 미리보기는 세 줄만. 나머지는 '전체 보기'로 그 자리에서 펼친다
  let expanded = false;
  const toggleAll = button('전체 보기', {small:true, onClick() { expanded = !expanded; draw(); }});
  toggleAll.hidden = true;
  actions.append(toggleAll, readAll, openArchive);
  head.append(title, actions);
  element.append(head, box);
  const notice = createNotice(element);
  const stop = new AbortController();
  const signal = () => AbortSignal.any([stop.signal, AbortSignal.timeout(10000)]);
  const blog = () => client.schema('blog');
  const sheet = createOrderSheet({client, signal:stop.signal, notice, onClose() { notice.clear(); draw(); void load(); }});
  const archive = popup({title:'보관됨'}); // 글은 전부, 주문은 최근 30일의 것
  const moves = new Map(); // 방금 옮긴 것(rowKey → {at, saved}). 적는 중에 다시 읽어도 제자리로 돌아가지 않는다
  let request = 0, posts = [], orders = [], loaded = false, failed = false;

  async function readPosts() {
    const read = view => blog().from(view).select(view === 'inbox_posts' ? POST : POST + ',viewed_at').eq('author_id', owner);
    const results = await Promise.all([
      read('inbox_posts').order('created_at', {ascending:false}).abortSignal(signal()),
      read('inbox_archived_posts').order('viewed_at', {ascending:false}).order('created_at', {ascending:false}).abortSignal(signal()),
    ]);
    for (const {error} of results) if (error) throw error;
    // 두 번 읽는 사이에 연 글은 한 번만
    return [...new Map(results.flatMap(({data}) => data).map(post => [post.id, post])).values()];
  }
  async function readOrders() {
    const list = (await readFunction(client, 'recent-orders', {signal})).orders;
    if (!list.length) return list;
    const {data, error} = await blog().from('inbox_views').select('item_id,viewed_at').eq('kind', 'order').in('item_id', list.map(order => order.id)).abortSignal(signal());
    if (error) throw error;
    const views = new Map(data.map(view => [view.item_id, view.viewed_at]));
    return list.map(order => ({...order, viewed_at:views.get(order.id) ?? null}));
  }

  // 화면에서 먼저 옮기고 적는다. 못 적으면 있던 곳으로 돌아간다
  async function moveTo(list, at, write) {
    const sent = list.map(one => [rowKey(one), {at, saved:false}]);
    for (const [key, move] of sent) moves.set(key, move);
    const {error} = await write.then(value => value, error => ({error}));
    for (const [key, move] of sent) {
      if (error && moves.get(key) === move) moves.delete(key);
      move.saved = true;
    }
    return !error;
  }
  // 본 것으로 적는다. 여러 개도 한 번에 보내고, 이미 적힌 것은 처음 때를 그대로 둔다
  const record = list => moveTo(list, new Date().toISOString(),
    blog().from('inbox_views').upsert(list.map(one => ({kind:one.kind, item_id:one.id})), {onConflict:'kind,item_id', ignoreDuplicates:true}));
  async function markRead(list) {
    const at = [...box.querySelectorAll('.inbox-read')].indexOf(document.activeElement), focused = at >= 0 || document.activeElement === readAll;
    notice.clear('bad'); // 앞에서 못 적었다는 안내는 다시 누르면 지운다
    const saved = record(list);
    draw();
    const left = [...box.querySelectorAll('.inbox-read')];
    if (focused) (left[Math.min(Math.max(at, 0), left.length - 1)] ?? openArchive).focus({preventScroll:true});
    if (await saved || stop.signal.aborted) return;
    draw();
    notice.bad('읽음으로 적지 못했어요. 다시 눌러 주세요.');
  }
  // 보이는 세 줄만이 아니라 수신함에 있는 것 전부
  const markAll = () => markRead(splitInbox(posts, orders, moves).inbox);
  function openOrder(one) {
    if (!one.viewed) void record([one]);
    sheet.open(one.title, one.order);
  }
  async function restore(one) {
    const next = [...archive.body.querySelectorAll('.inbox-restore')], at = next.indexOf(document.activeElement);
    const saved = moveTo([one], null, blog().from('inbox_views').delete().eq('kind', one.kind).eq('item_id', one.id));
    draw();
    const left = [...archive.body.querySelectorAll('.inbox-restore')];
    if (at >= 0) (left[Math.min(at, left.length - 1)] ?? archive.element).focus({preventScroll:true});
    if (await saved) { notice.ok('수신함으로 옮겼어요.'); return; }
    if (stop.signal.aborted) return;
    draw();
    notice.bad('수신함으로 옮기지 못했어요. 다시 눌러 주세요.');
  }

  function row(one) {
    const node = el(one.kind === 'post' ? 'a' : 'button', null, 'inbox-row'), text = el('span');
    if (one.kind === 'post') {
      const url = new URL(hrefOf('editor'), location.origin);
      url.searchParams.set('read', one.id);
      node.href = url.pathname + url.search;
      node.addEventListener('click', event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey) archive.close(); });
    } else {
      node.type = 'button';
      node.addEventListener('click', () => openOrder(one));
    }
    const small = el('small');
    if (one.from) small.append(writerName(one.from, one.badge), ' · ');
    small.append(arrivedText(one.at));
    text.append(el('b', one.title), small);
    node.append(el('span', KIND[one.kind], 'inbox-kind'), text);
    return node;
  }
  function inboxRow(one) {
    const node = el('div', null, 'inbox-line'), read = button('읽음', {small:true, className:'inbox-read', onClick:() => void markRead([one])});
    read.setAttribute('aria-label', one.title + ' 읽음');
    node.append(row(one), read);
    return node;
  }
  function archivedRow(one) {
    const node = el('div', null, 'inbox-archived'), open = row(one), back = button('수신함으로', {small:true, className:'inbox-restore', onClick:() => void restore(one)});
    back.setAttribute('aria-label', one.title + ' 수신함으로');
    open.dataset.mark = 'open ' + rowKey(one);
    back.dataset.mark = 'restore ' + rowKey(one);
    node.append(open, back);
    return node;
  }
  function draw() {
    const {inbox, archived} = splitInbox(posts, orders, moves);
    setMenuHint?.(inbox.length ? '수신함에 읽지 않은 항목이 있어요' : '');
    title.replaceChildren('수신함', ...inbox.length > shown ? [' ', el('span', String(inbox.length), 'inbox-count')] : []);
    if (inbox.length <= shown) expanded = false;
    toggleAll.hidden = inbox.length <= shown;
    toggleAll.textContent = expanded ? '접기' : `전체 보기 (${inbox.length})`;
    toggleAll.setAttribute('aria-expanded', String(expanded));
    box.replaceChildren(...inbox.slice(0, expanded ? inbox.length : shown).map(inboxRow));
    box.hidden = readAll.hidden = !inbox.length;
    const mark = archive.element.contains(document.activeElement) && document.activeElement.dataset.mark;
    archive.body.replaceChildren(...archived.length ? archived.map(archivedRow) : loaded ? [empty('보관한 것이 없어요.')] : []);
    if (mark) [...archive.body.querySelectorAll('[data-mark]')].find(node => node.dataset.mark === mark)?.focus({preventScroll:true});
    element.hidden = !inbox.length && !archived.length;
  }
  // 글과 주문은 다른 DB라 따로 읽고, 먼저 온 것부터 보인다. 하나가 실패하면 보이던 줄을 그대로 두고 알린다
  async function load() {
    const token = ++request;
    // 적기가 끝난 뒤에 읽은 답에는 옮긴 것이 들어 있다
    const settled = kind => [...moves].filter(([key, move]) => move.saved && key.startsWith(kind + ' '));
    const take = (kind, put) => {
      const done = settled(kind);
      return value => {
        if (token !== request) return;
        put(value);
        for (const [key, move] of done) if (moves.get(key) === move) moves.delete(key);
        draw();
      };
    };
    const results = await Promise.allSettled([
      readPosts().then(take('post', value => { posts = value; })),
      readOrders().then(take('order', value => { orders = value; })),
    ]);
    if (token !== request || stop.signal.aborted) return;
    if (results.every(({status}) => status === 'fulfilled')) {
      if (!loaded) { loaded = true; draw(); }
      if (failed) { failed = false; notice.clear(); archive.foot.replaceChildren(); }
      return;
    }
    failed = true;
    notice.bad('수신함을 불러오지 못했어요. 다시 읽기를 눌러 주세요.');
    box.append(button('다시 읽기', {small:true, onClick:load}));
    archive.foot.replaceChildren(button('다시 읽기', {onClick:load}));
    box.hidden = element.hidden = false;
  }
  // 밤새 열어 둔 화면도 다시 보면 새로 읽는다
  document.addEventListener('visibilitychange', () => { if (!document.hidden && element.isConnected && !sheet.isOpen) void load(); }, {signal:stop.signal});
  return {element, load, dispose() { stop.abort(); sheet.dispose(); archive.element.remove(); }};
}
