// 알림센터(/notifications/): 계정 알림과 수신함 항목(안 연 글·주문)을 한 목록으로 보여 주는 화면.
// 대시보드의 '알림센터' 카드(card:true)도 같은 것을 탭과 '보관됨' 없이 보인다(#356).
// 줄은 읽음 점 → 어디서 상자 → 작성자 배지 → 내용 → 시각 → 동작 순서다(#353). 읽음 점은 글 목록과 같이 안 읽음은 채운 점, 읽음은 빈 고리.
// DB는 바꾸지 않고 기존 list_notifications·mark_notifications_read·inbox_views·list_pending_comments·list_messages를 그대로 쓴다.
// 답글이 아직 없는 코멘트(list_pending_comments)는 '새 코멘트' 탭에서 따로 보여 준다.
import {writerMark} from '../../design/badges.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {createRefreshButton} from '../../design/refresh-button.js';
import {button, chips, el, empty, icon, iconButton, page, pageHead} from '../../design/ui.js';
import {createWidget} from '../../design/widget.js';
import {readArchivedPosts, readInboxOrders, readInboxPhones} from '../../shared/inbox/inbox-data.js';
import {createOrderSheet} from '../../shared/inbox/inbox-order.js';
import {markPostRead} from '../../shared/inbox/post-read.js';
import {
  archivedInboxRows, buildFeed, combinedUnread, filterFeed, pendingRows, rowContext, shortWhen, unreadHint, visibleRows,
} from './feed-logic.js';
import {mergeNotification} from './inbox-change.js';

const PAGE = 25;          // 목록을 한 번에 펼치는 줄 수. list_notifications도 이만큼 읽는다(하나 더 읽어 더 있는지 본다)
const NOTES_MAX = 99;     // 다시 읽을 때 펼쳐 둔 만큼 읽는 최대 수(list_notifications의 상한 100에서 하나를 뺀 것)
const COMMENT_PAGE = 30;  // list_pending_comments 한 번에 보여 줄 줄 수
const COMMENT_KINDS = new Set(['comment.created', 'comment.reopened']);
const TABS = [
  {value:'all', label:'전체'},
  {value:'unread', label:'안 읽음'},
  {value:'inbox', label:'수신함'},
  {value:'pending', label:'새 코멘트'},
];
const EMPTY_TEXT = {
  all:'표시할 알림이 없어요.', unread:'안 읽은 알림이 없어요.', inbox:'새로 온 것이 없어요.', pending:'새 코멘트가 없어요.',
};

async function readNotifications(client, before, size = PAGE) {
  const [list, count] = await Promise.all([
    client.rpc('list_notifications', {p_before:before ?? null, p_limit:size + 1}),
    client.rpc('notification_unread_count'),
  ]);
  if (list.error) throw list.error;
  if (count.error) throw count.error;
  const data = Array.isArray(list.data) ? list.data : [];
  return {rows:data.slice(0, size), more:data.length > size, unread:Number(count.data) || 0};
}

// 한 건만: 목록이 번호 내림차순이라 그 번호 바로 다음 앞의 첫 줄이 그 알림이다. 이제 안 보이면 row는 null.
async function readNotification(client, id) {
  const [list, count] = await Promise.all([
    client.rpc('list_notifications', {p_before:String(BigInt(id) + 1n), p_limit:1}),
    client.rpc('notification_unread_count'),
  ]);
  if (list.error) throw list.error;
  if (count.error) throw count.error;
  return {row:(list.data ?? []).find(item => String(item.id) === id) ?? null, unread:Number(count.data) || 0};
}

async function readPending(client, cursor) {
  const {data, error} = await client.schema('blog').rpc('list_pending_comments', {
    p_limit:COMMENT_PAGE + 1, p_before:cursor?.created_at ?? null, p_id:cursor?.id ?? null,
  });
  if (error) throw error;
  const rows = Array.isArray(data) ? data : [];
  return {rows:rows.slice(0, COMMENT_PAGE), more:rows.length > COMMENT_PAGE};
}

// 미해결 목록에 없는 코멘트 알림(이미 해결한 코멘트)의 글 제목·본문·글 번호를 읽어 온다. 못 읽으면 빈 목록.
async function readCommentInfo(client, ids) {
  if (!ids.length) return [];
  try {
    const blog = client.schema('blog');
    const {data:comments, error} = await blog.from('comments').select('id,content,draft_id').in('id', ids);
    if (error || !comments?.length) return [];
    const {data:drafts} = await blog.from('drafts').select('id,title').in('id', [...new Set(comments.map(row => row.draft_id))]);
    const titleOf = new Map((drafts ?? []).map(row => [row.id, row.title]));
    return comments.map(row => ({id:row.id, draft_id:row.draft_id, title:titleOf.get(row.draft_id) ?? '', content:row.content ?? ''}));
  } catch { return []; }
}

// 글 알림의 제목(글 번호 → 제목)을 known에 채운다. 못 읽은 것은 '새 글'로 보인다.
async function readPostTitles(client, notes, known) {
  const ids = [...new Set(notes
    .filter(item => item.kind === 'post.created' && item.source_id && !known.has(String(item.source_id)))
    .map(item => String(item.source_id)))];
  if (!ids.length) return;
  try {
    const {data, error} = await client.schema('blog').from('drafts').select('id,title').in('id', ids);
    if (error) throw error;
    for (const row of data ?? []) known.set(String(row.id), row.title ?? '');
  } catch { /* 제목 없이 보여 준다 */ }
}

const MESSAGE_PAGE = 100, MESSAGE_SINGLE = 25; // 한 번에 읽는 받은 메시지 수, 그 밖의 것을 하나씩 읽는 최대 수

// 메시지 알림의 본문(메시지 id → 본문)을 known에 채운다. 못 읽은 것은 비워 두고 '새 메시지'로 보인다.
async function readMessageBodies(client, notes, known) {
  const missing = () => [...new Set(notes
    .filter(item => item.kind === 'message.received' && item.source_id && !known.has(String(item.source_id)))
    .map(item => String(item.source_id)))];
  if (!missing().length) return;
  const read = async id => {
    const {data, error} = await client.rpc('list_messages', {p_box:'received', p_limit:id ? 1 : MESSAGE_PAGE, p_before:null, p_id:id});
    if (error) throw error;
    for (const row of data ?? []) known.set(String(row.id), row.body ?? '');
  };
  try {
    // 몇 건뿐이면 그 메시지만 읽는다
    if (missing().length > 3) await read(null);
    await Promise.all(missing().slice(0, MESSAGE_SINGLE).map(read));
  } catch { /* 본문 없이 보여 준다 */ }
}

// 작성자 이름과 배지(blog.writers). 못 읽으면 빈 목록이라 계정 이름 첫 글자로 보인다.
async function readWriters(client) {
  try {
    const {data, error} = await client.schema('blog').from('writers').select('key,name,badge');
    if (error) throw error;
    return new Map((data ?? []).map(row => [row.key, row]));
  } catch { return new Map(); }
}

async function collectCommentInfo(client, pendingList, notes) {
  const info = new Map();
  for (const row of pendingList) info.set(String(row.id), {id:row.id, draft_id:row.draft_id, title:row.title ?? '', content:row.content ?? ''});
  const missing = [...new Set(notes
    .filter(item => COMMENT_KINDS.has(item.kind) && item.source_id && !info.has(String(item.source_id)))
    .map(item => String(item.source_id)))];
  for (const row of await readCommentInfo(client, missing)) info.set(String(row.id), row);
  return info;
}

// 수신함 항목을 읽음·되돌리기 한 것(rowKey → {at, saved})을 다른 화면과 메뉴의 미읽음 점에 알린다(계정 알림은 DB가 신호를 보낸다)
const announceInbox = moved => window.dispatchEvent(new CustomEvent('inbox-views-changed', {detail:{moves:new Map(moved)}}));

// 대시보드에 내놓는 카드. 키 'inbox'는 저장해 둔 배치의 자리를 그대로 쓰려고 옛 '수신함' 것을 쓴다.
export function notificationsWidgets({client, owner}) {
  const view = mountNotifications({client, owner, card:true});
  return {widgets:[{key:'inbox', order:2, name:'알림센터', element:view.element, tile:true}], show:view.show, dispose:view.dispose};
}

export function mountNotifications({client, owner, setMenuHint, card = false}) {

  const allRead = card
    ? iconButton('모두 읽음', 'M18 6 7 17l-5-5M22 10l-7 7-2-2', {onClick:() => void markAll()})
    : button('모두 읽음', {small:true, onClick:() => void markAll()});
  const archiveButton = button('보관됨', {small:true, onClick:() => void openArchive()});
  const refreshButton = createRefreshButton('알림센터 새로고침');
  refreshButton.element.addEventListener('click', () => void load());
  const widget = createWidget({
    id:card ? 'inbox' : 'notifications', title:'알림센터', className:card ? 'notifications notifications-card' : 'notifications',
    actions:card ? [allRead, refreshButton.element] : [allRead, archiveButton, refreshButton.element],
    moreHref:card ? '/notifications/' : null, state:'loading',
  });
  if (card) {
    allRead.title = '모두 읽음';
    widget.more.className = 'button button-icon widget-more';
    widget.more.replaceChildren(icon('M4 6h16M4 12h16M4 18h16'));
    widget.more.title = '전체 보기';
    widget.more.setAttribute('aria-label', '전체 보기');
    refreshButton.element.title = '알림센터 새로고침';
    widget.actions.insertBefore(widget.more, refreshButton.element);
  }
  const {body, setCount, setState} = widget;
  const element = card ? widget.element : page({className:'notifications-page'});
  if (!card) element.append(pageHead('알림센터').element, widget.element);
  const notice = createNotice(element);

  let tab = 'all';
  let shown = PAGE; // '더 보기'로 펼친 줄 수. 읽음을 눌러 다시 읽어도 그대로 둔다
  const tabs = chips(TABS, {selected:tab, label:'알림 보기', tabs:true, onChange:value => { tab = value; shown = PAGE; draw(); }});
  const list = el('div', null, 'notif-list');
  const moreWrap = el('div', null, 'notif-more');
  const moreButton = button('더 보기', {small:true, onClick:() => void loadMore()});
  moreWrap.append(moreButton);
  moreWrap.hidden = true;
  body.append(...(card ? [list] : [tabs.element, list, moreWrap]));

  const stop = new AbortController();
  const signal = () => AbortSignal.any([stop.signal, AbortSignal.timeout(10000)]);
  const sheet = createOrderSheet({client, signal:stop.signal, notice, onClose() { notice.clear(); draw(); }});
  const archive = popup({title:'보관됨'});
  const phoneDetail = popup({title:'아이폰 알림'});
  let phoneRequest = 0;
  async function openPhone(row) {
    const request = ++phoneRequest;
    const status = el('p', '원문을 불러오는 중이에요.');
    status.setAttribute('role', 'status');
    phoneDetail.body.replaceChildren(status);
    phoneDetail.open();
    try {
      const latest = await readInboxPhones(client, owner, signal);
      if (disposed || request !== phoneRequest || !phoneDetail.isOpen) return;
      const phone = latest.find(item => item.id === row.id);
      if (!phone) { status.textContent = '원문을 찾을 수 없어요.'; return; }
      phoneDetail.heading.textContent = phone.app || '아이폰 알림';
      const nodes = [phone.title, phone.subtitle, phone.body].filter(Boolean).map(value => el('p', value));
      phoneDetail.body.replaceChildren(...nodes, el('time', shortWhen(phone.at)));
    } catch {
      if (disposed || request !== phoneRequest || !phoneDetail.isOpen) return;
      status.textContent = '원문을 불러오지 못했어요.';
      phoneDetail.body.append(button('다시 시도', {onClick:() => void openPhone(row)}));
    }
  }
  const archiveList = el('div', null, 'notif-list');
  archive.body.append(archiveList);

  let notifications = [], posts = [], orders = [], phones = [], pending = [];
  let commentInfo = new Map(), writers = new Map(), postTitles = new Map();
  let archiveRead = false; // 보관한 글을 읽었는지(보관됨을 열 때 읽는다)
  const messageBodies = new Map();
  let notificationUnread = 0;
  let notesMore = false, notesCursor = null, pendingMore = false, pendingCursor = null;
  let moves = new Map(); // 방금 읽음·되돌리기 한 수신함 항목(rowKey → {at, saved}). DB의 답보다 앞선다
  let version = 0, disposed = false, loaded = false, failed = false, busyAll = false, loadingMore = false;

  const readFocus = () => [...list.querySelectorAll('.notif-read')].indexOf(document.activeElement);
  function keepReadFocus(at) {
    if (at < 0) return;
    const left = [...list.querySelectorAll('.notif-read')];
    (left[Math.min(at, left.length - 1)] ?? tabs.element.querySelector('[aria-pressed="true"]'))?.focus({preventScroll:true});
  }

  // 읽음 점: 안 읽은 줄은 눌러서 읽음으로 적는 채운 점, 읽은 줄은 빈 고리. 읽음이 없는 줄(새 코멘트)은 자리만 둔다.
  function markNode(row) {
    if (row.unread) {
      const read = button('', {className:'notif-mark notif-read', onClick:() => void markRead(row)});
      read.dataset.mark = 'read ' + row.key;
      read.title = '읽음으로 표시';
      read.setAttribute('aria-label', row.title + ' 안 읽음 — 읽음으로 표시');
      return read;
    }
    const mark = el('span', null, 'notif-mark');
    if (row.source !== 'pending') {
      mark.dataset.read = '';
      mark.setAttribute('role', 'img');
      mark.setAttribute('aria-label', '읽음');
    }
    return mark;
  }

  function rowNode(row, {extra = null} = {}) {
    const line = el('div', null, 'notif-line');
    if (row.unread) line.dataset.unread = '';
    if (row.kind === 'iphone') {
      const open = button('', {className:'notif-phone-open', onClick:() => {
        phoneDetail.heading.textContent = row.kindLabel;
        void openPhone(row);
      }});
      open.dataset.mark = 'open ' + row.key;
      open.setAttribute('aria-label', [row.kindLabel, row.note, row.title, '원문 열기'].filter(Boolean).join(' · '));
      line.append(open);
    }
    const who = el('span', null, 'notif-who');
    if (row.from) who.append(writerMark(row.from, row.badge));
    const text = el('span', null, 'notif-text');
    text.append(el('b', row.title));
    const context = rowContext(row);
    if (context) text.append(el('small', context));
    const when = el('time', shortWhen(row.at), 'notif-when');
    const actions = el('div', null, 'notif-actions');
    if (extra) actions.append(extra);
    if (row.href) {
      const open = el('a', null, 'notif-open');
      open.href = row.href;
      open.dataset.mark = 'open ' + row.key;
      if (row.kind === 'post') open.addEventListener('click', event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey) archive.close(); });
      // 여는 순간 읽음으로 적는다: 계정 알림(메시지·코멘트)과, 글·코멘트 줄의 그 글. 새 탭(Ctrl·⌘·휠 누르기)으로 열어도 같다.
      const opened = () => {
        readPost(row);
        if (row.source === 'notification' && row.unread) void markNotification(row);
      };
      open.addEventListener('click', opened);
      open.addEventListener('auxclick', event => { if (event.button === 1) opened(); });
      open.setAttribute('aria-label', [row.action, row.from, row.title].filter(Boolean).join(' · '));
      line.append(open);
    } else if (row.order) {
      const open = button('', {className:'notif-open', onClick:() => openOrder(row)});
      open.dataset.mark = 'open ' + row.key;
      open.setAttribute('aria-label', [row.action, row.from, row.title].filter(Boolean).join(' · '));
      line.append(open);
    }
    line.append(markNode(row), el('span', row.kindLabel, 'notif-kind'), who, text, when, actions);
    return line;
  }

  function archivedNode(row) {
    const back = button('수신함으로', {small:true, className:'button-quiet notif-restore', onClick:() => void restoreInbox(row)});
    back.dataset.mark = 'restore ' + row.key;
    back.setAttribute('aria-label', row.title + ' 수신함으로');
    return rowNode(row, {extra:back});
  }

  function drawArchive() {
    const rows = archivedInboxRows(posts, orders, moves);
    const mark = archive.element.contains(document.activeElement) && document.activeElement.dataset.mark;
    archiveList.replaceChildren(...(rows.length ? rows.map(archivedNode) : loaded && archiveRead ? [empty('보관한 것이 없어요.')] : []));
    if (mark) [...archive.element.querySelectorAll('[data-mark]')].find(node => node.dataset.mark === mark)?.focus({preventScroll:true});
  }

  function draw() {
    drawArchive();
    if (!loaded) return;
    const feed = buildFeed({notifications, orders, phones, moves, comments:commentInfo, messages:messageBodies, writers, titles:postTitles});
    const phoneUnread = feed.rows.filter(row => row.source === 'iphone' && row.unread).length;
    const total = combinedUnread({notifications:notificationUnread, inbox:feed.inbox.length + phoneUnread});
    setCount(total);
    allRead.disabled = busyAll || total === 0;
    setMenuHint?.(unreadHint(total));
    const nothing = !feed.rows.length && !pending.length;
    if (failed) setState('error', {message:'새로 불러오지 못했어요.', retry:() => void load(), keepBody:true});
    else if (nothing) setState('empty', {message:EMPTY_TEXT[tab] ?? EMPTY_TEXT.all});
    else setState('ready');
    const active = document.activeElement;
    const mark = active?.dataset?.mark && list.contains(active) ? active.dataset.mark : null;
    const all = tab === 'pending' ? pendingRows(pending, writers) : filterFeed(feed.rows, tab);
    const rows = tab === 'pending' || tab === 'inbox' ? all : visibleRows(all, shown);
    if (rows.length) list.replaceChildren(...rows.map(row => rowNode(row)));
    else list.replaceChildren(empty(EMPTY_TEXT[tab] ?? EMPTY_TEXT.all));
    const canMore = tab === 'pending' ? pendingMore : tab === 'inbox' ? false : notesMore || rows.length < all.length;
    moreWrap.hidden = nothing || !canMore;
    moreButton.disabled = loadingMore;
    if (mark) [...list.querySelectorAll('[data-mark]')].find(node => node.dataset.mark === mark)?.focus({preventScroll:true});
  }

  async function markNotification(row) {
    const item = notifications.find(one => String(one.id) === String(row.id));
    if (!item || item.read_at) return;
    const before = item.read_at, at = new Date().toISOString(), focus = readFocus();
    item.read_at = at;
    notificationUnread = Math.max(0, notificationUnread - 1);
    draw(); keepReadFocus(focus);
    try {
      const {error} = await client.rpc('mark_notifications_read', {p_id:item.id, p_all:false});
      if (error) throw error;
    } catch {
      if (disposed || item.read_at !== at) return;
      item.read_at = before;
      notificationUnread += 1;
      draw();
      notice.bad('읽음으로 적지 못했어요. 다시 눌러 주세요.');
    }
  }

  async function markInbox(row) {
    const move = {at:new Date().toISOString(), saved:false}, focus = readFocus();
    moves.set(row.key, move);
    draw(); keepReadFocus(focus);
    try {
      const {error} = await client.schema('blog').from('inbox_views')
        .upsert([{kind:row.kind, item_id:row.id}], {onConflict:'kind,item_id', ignoreDuplicates:true});
      if (error) throw error;
      move.saved = true;
      announceInbox([[row.key, move]]);
    } catch {
      if (disposed || moves.get(row.key) !== move) return;
      moves.delete(row.key);
      draw();
      notice.bad('읽음으로 적지 못했어요. 다시 눌러 주세요.');
    }
  }

  // 글 줄과 코멘트 줄에서 누른 것은 그 글도 읽은 것이다(글 목록의 읽음)
  const readPost = row => { if (row.draftId) void markPostRead(client, row.draftId); };
  const markRead = row => {
    readPost(row);
    return row.source === 'notification' ? markNotification(row) : row.source === 'pending' ? Promise.resolve() : markInbox(row);
  };

  async function markAll() {
    if (busyAll || disposed) return;
    notice.clear('bad');
    const feed = buildFeed({notifications, orders, phones, moves, comments:commentInfo});
    // inbox_views에 적는 것: 안 연 주문과 안 읽은 아이폰 알림(글은 알림을 읽음으로 적으면 DB가 남긴다)
    const inbox = feed.rows.filter(row => row.source !== 'notification' && row.unread), unread = notifications.filter(item => !item.read_at);
    if (!inbox.length && !unread.length && notificationUnread === 0) return;
    feed.rows.filter(row => row.unread).forEach(readPost);
    busyAll = true;
    const at = new Date().toISOString(), sent = new Map();
    for (const row of inbox) { const move = {at, saved:false}; moves.set(row.key, move); sent.set(row.key, move); }
    const previousUnread = notificationUnread;
    for (const item of unread) item.read_at = at;
    notificationUnread = 0;
    draw();
    let ok = true;
    if (unread.length || previousUnread) {
      try {
        const {error} = await client.rpc('mark_notifications_read', {p_id:null, p_all:true});
        if (error) throw error;
      } catch {
        ok = false;
        for (const item of unread) if (item.read_at === at) item.read_at = null;
        notificationUnread = previousUnread;
      }
    }
    if (inbox.length) {
      try {
        const {error} = await client.schema('blog').from('inbox_views')
          .upsert(inbox.map(row => ({kind:row.kind, item_id:row.id})), {onConflict:'kind,item_id', ignoreDuplicates:true});
        if (error) throw error;
        for (const move of sent.values()) move.saved = true;
        announceInbox(sent);
      } catch {
        ok = false;
        for (const [key, move] of sent) if (moves.get(key) === move) moves.delete(key);
      }
    }
    busyAll = false;
    if (disposed) return;
    draw();
    if (!ok) notice.bad('모두 읽음으로 적지 못했어요. 다시 눌러 주세요.');
  }

  function openOrder(row) {
    if (row.unread) void markInbox(row);
    sheet.open(row.title, row.order);
  }

  async function restoreInbox(row) {
    const move = {at:null, saved:false};
    moves.set(row.key, move);
    drawArchive(); draw();
    try {
      const {error} = await client.schema('blog').from('inbox_views').delete().eq('kind', row.kind).eq('item_id', row.id);
      if (error) throw error;
      move.saved = true;
      if (row.kind === 'post') posts = posts.filter(one => one.id !== row.id);
      announceInbox([[row.key, move]]);
      if (disposed) return;
      notice.ok('수신함으로 옮겼어요.');
    } catch {
      if (disposed || moves.get(row.key) !== move) return;
      moves.delete(row.key);
      drawArchive(); draw();
      notice.bad('수신함으로 옮기지 못했어요. 다시 눌러 주세요.');
      return;
    }
    drawArchive(); draw();
  }

  async function openArchive() {
    drawArchive();
    archive.open();
    try {
      const archived = await readArchivedPosts(client, owner, signal);
      if (disposed) return;
      posts = archived;
      archiveRead = true;
      drawArchive();
    } catch {
      if (!disposed) notice.bad('보관한 글을 불러오지 못했어요. 다시 눌러 주세요.');
    }
  }

  let loading = 0; // 전부 읽는 중인 수
  let patching = Promise.resolve();

  async function load(options) {
    loading++;
    try { await readAll(options); }
    finally { loading--; }
  }

  async function readAll({quiet = false} = {}) {
    const current = ++version;
    if (!quiet) refreshButton.setBusy(true);
    const settledAtStart = new Set([...moves].filter(([, move]) => move.saved).map(([key]) => key));
    const [notesResult, inboxResult, pendingResult, phoneResult] = await Promise.allSettled([
      readNotifications(client, null, Math.min(NOTES_MAX, Math.max(PAGE, notifications.length))),
      readInboxOrders(client, signal),
      card ? Promise.resolve({rows:[], more:false}) : readPending(client, null),
      readInboxPhones(client, owner, signal),
    ]);
    if (disposed) return;
    if (!quiet) refreshButton.setBusy(false);
    if (current !== version) return;
    const failures = [];
    if (notesResult.status === 'fulfilled') {
      notifications = notesResult.value.rows;
      notificationUnread = notesResult.value.unread;
      notesMore = notesResult.value.more;
      notesCursor = notifications.at(-1)?.id ?? null;
    } else failures.push('알림을 불러오지 못했어요.');
    if (inboxResult.status === 'fulfilled') {
      orders = inboxResult.value;
      for (const key of settledAtStart) if (!key.startsWith('iphone ')) moves.delete(key);
    } else failures.push('수신함을 불러오지 못했어요.');
    if (phoneResult.status === 'fulfilled') {
      phones = phoneResult.value;
      for (const key of settledAtStart) if (key.startsWith('iphone ')) moves.delete(key);
    } else failures.push('아이폰 알림을 불러오지 못했어요.');
    if (pendingResult.status === 'fulfilled') {
      pending = pendingResult.value.rows;
      pendingMore = pendingResult.value.more;
      pendingCursor = pending.at(-1) ?? null;
    } else failures.push('새 코멘트를 불러오지 못했어요.');
    if (failures.length === (card ? 3 : 4)) {
      if (!loaded) { setState('error', {message:'알림을 불러오지 못했어요.', retry:() => void load()}); return; }
      failed = true;
      draw();
      return;
    }
    loaded = true;
    failed = false;
    const titles = new Map();
    const [info, people] = await Promise.all([
      collectCommentInfo(client, pending, notifications), readWriters(client), readMessageBodies(client, notifications, messageBodies),
      readPostTitles(client, notifications, titles),
    ]);
    if (disposed || current !== version) return;
    postTitles = titles;
    commentInfo = info;
    writers = people;
    if (failures.length) notice.bad(failures.length === 1 ? failures[0] + ' 새로고침을 눌러 주세요.' : '일부를 불러오지 못했어요. 새로고침을 눌러 주세요.');
    else notice.clear('bad');
    draw();
  }

  // 신호를 받으면 바뀐 것만 다시 읽는다. 무엇인지 모르거나, 전부 읽는 중이거나, 앞선 읽기가 실패했으면 전부 읽는다.
  function applyChange(change) {
    if (!change) return void load({quiet:true});
    // 다른 화면에서 읽음·되돌리기 한 것. 여기서 아직 저장 중인 것은 그대로 둔다
    for (const [key, move] of change.moves) if (!moves.has(key) || moves.get(key).saved) moves.set(key, move);
    if (!change.notification && !change.comment) return void draw();
    if (!loaded || failed || loading) return void load({quiet:true});
    const at = version;
    patching = patching.then(() => patch(change, at));
  }

  async function patch({notification, comment}, at) {
    // 그 뒤에 시작한 전체 읽기가 있으면 거기에 담긴다
    const stale = () => disposed || at !== version;
    if (stale()) return;
    const id = typeof notification === 'string' ? notification : null;
    try {
      const [notes, changed] = await Promise.all([
        id ? readNotification(client, id)
          : notification ? readNotifications(client, null, Math.min(NOTES_MAX, Math.max(PAGE, notifications.length))) : null,
        comment && !card ? readPending(client, null) : null,
      ]);
      if (stale()) return;
      const before = new Set(notifications.map(item => String(item.id)));
      if (id) notifications = mergeNotification(notifications, id, notes.row, notesMore);
      else if (notes) { notifications = notes.rows; notesMore = notes.more; }
      if (notes) { notificationUnread = notes.unread; notesCursor = notifications.at(-1)?.id ?? null; }
      const added = notifications.filter(item => !before.has(String(item.id)));
      // 새로 온 코멘트 알림은 '새 코멘트' 목록도 바꾼다
      const comments = changed ?? (!card && added.some(item => !item.read_at && COMMENT_KINDS.has(item.kind))
        ? await readPending(client, null) : null);
      if (stale()) return;
      if (comments) {
        pending = comments.rows;
        pendingMore = comments.more;
        pendingCursor = pending.at(-1) ?? null;
      }
      // 새 줄의 내용만 읽는다
      const [info] = await Promise.all([collectCommentInfo(client, pending, added), readMessageBodies(client, added, messageBodies),
        readPostTitles(client, added, postTitles)]);
      const people = added.some(item => item.actor && !writers.has(item.actor)) ? await readWriters(client) : null;
      if (stale()) return;
      for (const [key, value] of info) commentInfo.set(key, value);
      if (people) writers = people;
      draw();
    } catch {
      if (!stale()) await load({quiet:true});
    }
  }

  async function loadMore() {
    if (loadingMore || disposed) return;
    loadingMore = true;
    draw();
    const current = version;
    try {
      if (tab === 'pending') {
        const next = await readPending(client, pendingCursor ? {created_at:pendingCursor.created_at, id:pendingCursor.id} : null);
        if (disposed || current !== version) return;
        const seen = new Set(pending.map(row => String(row.id)));
        pending = pending.concat(next.rows.filter(row => !seen.has(String(row.id))));
        pendingMore = next.more;
        if (next.rows.length) pendingCursor = next.rows.at(-1);
      } else {
        shown += PAGE;
        if (!notesMore) return;
        const next = await readNotifications(client, notesCursor);
        if (disposed || current !== version) return;
        const seen = new Set(notifications.map(item => String(item.id)));
        const added = next.rows.filter(item => !seen.has(String(item.id)));
        notifications = notifications.concat(added);
        notesMore = next.more;
        if (next.rows.length) notesCursor = next.rows.at(-1).id;
        notificationUnread = next.unread;
        const missing = [...new Set(added
          .filter(item => COMMENT_KINDS.has(item.kind) && item.source_id && !commentInfo.has(String(item.source_id)))
          .map(item => String(item.source_id)))];
        const [rows] = await Promise.all([readCommentInfo(client, missing), readMessageBodies(client, added, messageBodies),
          readPostTitles(client, added, postTitles)]);
        for (const row of rows) commentInfo.set(String(row.id), row);
      }
    } catch {
      if (!disposed) notice.bad('더 불러오지 못했어요. 다시 눌러 주세요.');
    } finally {
      loadingMore = false;
      if (!disposed) draw();
    }
  }

  // 화면 복귀는 watch.js가 '전부'로 알린다
  const onInboxChanged = event => { if (!disposed) applyChange(event.detail ?? null); };
  window.addEventListener('account-inbox-changed', onInboxChanged);

  void load();

  return {element, show:() => { void load({quiet:true}); }, dispose() {
    disposed = true;
    version++;
    stop.abort();
    phoneDetail.element.remove();
    sheet.dispose();
    archive.element.remove();
    window.removeEventListener('account-inbox-changed', onInboxChanged);
  }};
}
