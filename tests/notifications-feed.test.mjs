// 알림센터(#333): 수신함 항목(글·주문)과 계정 알림을 한 목록으로 합치기, 정렬, 짧은 한국 시각,
// 미해결 코멘트, 메뉴 미읽음 점(계정 알림 + 수신함) 계산.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  archivedInboxRows, buildFeed, combinedUnread, commentUrl, excerpt, filterFeed, hintFor,
  inboxRows, messageUrl, notificationRows, pendingRows, postUrl, rowContext, shortWhen, unreadHint, visibleRows,
} from '../admin/features/notifications/feed-logic.js';
import { notificationsMenuHint } from '../admin/features/notifications/menu-hint.js';
import { withPhoneViews } from '../admin/shared/inbox/inbox-data.js';

const postInbox = {
  id:'p1', title:'글 하나', created_at:'2026-12-30T08:00:00Z', writer_name:'Claude', writer_badge:'wave', viewed_at:null,
};
const orderInbox = {
  id:'o1', platform:'coupang', at:'2026-12-30T10:00:00Z', currency:'KRW',
  items:[{name:'저울', option:null, quantity:1, amount:'6590'}, {name:'케이블', option:null, quantity:1, amount:'3900'}],
  viewed_at:null,
};
const commentInfo = new Map([
  ['c-1', {id:'c-1', draft_id:'d1', title:'글 제목', content:'본문이 좀 어색해요\n다시 봐 주세요'}],
]);

test('시각은 한국 시간 짧은 표기(12월 30일 18:45)이고, 잘못된 값은 빈 글자다', () => {
  assert.equal(shortWhen('2026-12-30T09:45:00Z'), '12월 30일 18:45');
  assert.equal(shortWhen(new Date('2026-12-30T09:45:00Z')), '12월 30일 18:45');
  assert.equal(shortWhen('2026-01-01T15:30:00Z'), '1월 2일 00:30');
  assert.equal(shortWhen('nope'), '');
  assert.equal(shortWhen(null), '');
  assert.equal(excerpt('  첫 줄\n\n둘째   줄  '), '첫 줄 둘째 줄');
  assert.equal(excerpt('가'.repeat(12), 10), '가'.repeat(9) + '…');
  assert.equal(excerpt(null), '');
});

test('수신함 항목과 계정 알림을 한 목록으로 합치고 새것부터 놓는다', () => {
  const notifications = [
    {id:'10', kind:'message.received', actor:'dot', source_id:'m-1', created_at:'2026-12-30T09:00:00Z', read_at:null},
    {id:'9', kind:'comment.created', actor:'hojin', source_id:'c-1', created_at:'2026-12-29T01:00:00Z', read_at:'2026-12-29T02:00:00Z'},
    {id:'8', kind:'comment.reopened', actor:'claude', source_id:'c-2', created_at:'2026-12-28T01:00:00Z', read_at:null},
    {id:'7', kind:'order.shipped', actor:null, source_id:'o-9', created_at:'2026-12-27T01:00:00Z', read_at:null},
    {id:'11', kind:'post.created', actor:'claude', source_id:'p1', created_at:'2026-12-30T08:00:00Z', read_at:null},
    {id:'6', kind:'post.created', actor:'claude', source_id:'p0', created_at:'2026-12-26T01:00:00Z', read_at:'2026-12-26T02:00:00Z'},
  ];
  const {rows, inbox, unread} = buildFeed({notifications, orders:[orderInbox], comments:commentInfo,
    writers:new Map([['claude', {name:'Claude', badge:'wave'}]]), titles:new Map([['p1', '글 하나']])});
  // 읽은 글 알림(6)은 '보관됨'에서 보므로 목록에 없다
  assert.deepEqual(rows.map(row => row.key), [
    'order o1', 'notification 10', 'notification 11', 'notification 9', 'notification 8', 'notification 7',
  ]);
  assert.deepEqual(inbox.map(row => row.key), ['order o1']);
  assert.equal(unread, 5); // 안 연 주문 1 + 안 읽은 알림(11, 10, 8, 7) 4

  const order = rows[0];
  assert.equal(order.kindLabel, '구매');
  assert.equal(order.action, '주문 보기');
  assert.equal(order.title, '쿠팡에서 산 물건 2개');
  assert.equal(order.href, null);
  assert.equal(order.order.id, 'o1');
  assert.equal(order.unread, true);
  assert.equal(order.from, '');
  assert.equal(rowContext(order), '');

  const message = rows[1];
  assert.equal(message.kindLabel, '메시지');
  assert.equal(message.title, '새 메시지');
  assert.equal(message.action, '메시지 열기');
  assert.equal(message.href, '/messages/?peer=dot');
  assert.equal(message.unread, true);
  assert.equal(message.from, 'dot');
  assert.equal(message.badge, null);

  const post = rows[2];
  assert.equal(post.kindLabel, '글');
  assert.equal(post.title, '글 하나');
  assert.equal(post.from, 'Claude');
  assert.equal(post.badge, 'wave');
  assert.equal(post.action, '글 보기');
  assert.equal(post.href, '/editor/?read=p1');
  assert.equal(rowContext(post), '');

  const comment = rows[3];
  assert.equal(comment.kindLabel, '코멘트');
  assert.equal(comment.title, '본문이 좀 어색해요 다시 봐 주세요');
  assert.equal(comment.note, '글 제목');
  assert.equal(comment.from, 'hojin');
  assert.equal(comment.href, '/editor/?read=d1&comment=c-1');
  assert.equal(comment.action, '글 보기');
  assert.equal(comment.unread, false);

  const reopened = rows[4];
  assert.equal(reopened.title, '재개된 코멘트');
  assert.equal(reopened.tag, '다시 열림');
  assert.equal(reopened.href, null);
  assert.equal(reopened.unread, true);
  assert.equal(rowContext(reopened), '다시 열림');

  const unknown = rows[5];
  assert.equal(unknown.kindLabel, '알림');
  assert.equal(unknown.title, 'order.shipped');
  assert.equal(unknown.action, '');
  assert.equal(unknown.from, '');
});

test('안 읽은 수는 행마다 세고, 탭은 전체·안 읽음·수신함으로 거른다', () => {
  const notifications = [
    {id:'2', kind:'message.received', actor:'dot', source_id:'m-1', created_at:'2026-12-30T09:00:00Z', read_at:null},
    {id:'1', kind:'message.received', actor:'claude', source_id:'m-2', created_at:'2026-12-29T09:00:00Z', read_at:'2026-12-29T10:00:00Z'},
  ];
  notifications.push({id:'3', kind:'post.created', actor:'claude', source_id:'p1', created_at:'2026-12-28T09:00:00Z', read_at:null});
  const {rows, unread} = buildFeed({notifications, orders:[orderInbox]});
  assert.equal(rows.length, 4);
  assert.equal(unread, 3);
  assert.deepEqual(filterFeed(rows, 'all').map(row => row.key), rows.map(row => row.key));
  assert.deepEqual(filterFeed(rows, 'unread').map(row => row.key), ['order o1', 'notification 2', 'notification 3']);
  assert.deepEqual(filterFeed(rows, 'inbox').map(row => row.key), ['order o1', 'notification 3']);
  assert.equal(filterFeed(rows, 'unread').every(row => row.unread), true);
});

test('방금 읽음으로 옮긴 수신함 항목은 목록에서 빠지고 보관됨으로 간다', () => {
  const moves = new Map([['post p1', {at:'2026-12-30T11:00:00Z', saved:true}]]);
  const {rows, inbox} = buildFeed({notifications:[], orders:[orderInbox], moves});
  assert.deepEqual(inbox.map(row => row.key), ['order o1']);
  assert.deepEqual(rows.map(row => row.key), ['order o1']);
  assert.deepEqual(inboxRows([postInbox], [orderInbox], moves).map(row => row.key), ['order o1']);
  const archived = archivedInboxRows([postInbox], [orderInbox], moves);
  assert.deepEqual(archived.map(row => [row.key, row.unread, row.action]), [['post p1', false, '글 보기']]);
  assert.equal(archived[0].href, '/editor/?read=p1');
  assert.equal(archived[0].readAt, '2026-12-30T11:00:00Z');
});

test('미해결 코멘트는 같은 모양의 줄이 되고, 읽음 상태가 없다', () => {
  const rows = pendingRows([
    {id:'c-1', draft_id:'d1', title:'글 제목', writer:'hojin', content:'고칠 곳이 있어요', created_at:'2026-12-30T09:45:00Z'},
    {id:'c-2', draft_id:null, title:null, writer:'claude', content:'질문', created_at:'2026-12-29T09:45:00Z'},
  ]);
  assert.equal(rows[0].kindLabel, '코멘트');
  assert.equal(rows[0].source, 'pending');
  assert.equal(rows[0].title, '고칠 곳이 있어요');
  assert.equal(rows[0].note, '글 제목');
  assert.equal(rows[0].action, '글 보기');
  assert.equal(rows[0].href, '/editor/?read=d1&comment=c-1');
  assert.equal(rows[0].unread, false);
  assert.equal(rows[1].title, '질문');
  assert.equal(rows[1].note, '제목 없는 글');
  assert.equal(rows[1].href, null);
  assert.equal(rows[1].from, 'claude');
  assert.equal(pendingRows([]).length, 0);
});

test('메뉴 미읽음 점은 계정 알림 수와 수신함 안 연 수를 합쳐 하나로 알린다', () => {
  assert.equal(combinedUnread({notifications:2, inbox:1}), 3);
  assert.equal(combinedUnread({notifications:'2', inbox:'0'}), 2);
  assert.equal(combinedUnread({notifications:-1, inbox:'nope'}), 0);
  assert.equal(combinedUnread(), 0);
  assert.equal(unreadHint(0), '');
  assert.equal(unreadHint(3), '안 읽은 알림 3건');
  assert.equal(unreadHint(null), '');
  // 둘 다 읽었으면 빈 글자(점 없음)
  assert.equal(hintFor({notifications:0, inbox:0}), '');
  // 한쪽을 못 읽었어도 아는 쪽에 미읽음이 있으면 점을 붙인다
  assert.equal(hintFor({notifications:2, inbox:null}), '안 읽은 알림 2건');
  assert.equal(hintFor({notifications:null, inbox:1}), '안 읽은 알림 1건');
  // 못 읽은 쪽이 0일 수 있으면 보이던 점을 그대로 둔다(null → 던짐)
  assert.equal(hintFor({notifications:0, inbox:null}), null);
  assert.equal(hintFor({notifications:null, inbox:0}), null);
  assert.equal(hintFor({notifications:null, inbox:null}), null);
});

test('주소는 짧은 쿼리로 만들고 알림 종류만 맞춘다', () => {
  assert.equal(postUrl('p1'), '/editor/?read=p1');
  assert.equal(commentUrl('d1', 'c-1'), '/editor/?read=d1&comment=c-1');
  assert.equal(messageUrl('dot'), '/messages/?peer=dot');
  assert.equal(messageUrl(null), '/messages/');
  const rows = notificationRows([
    {id:'1', kind:'comment.created', actor:'hojin', source_id:'c-1', created_at:'2026-12-30T09:45:00Z', read_at:null},
  ], commentInfo);
  assert.equal(rows[0].href, '/editor/?read=d1&comment=c-1');
  assert.equal(rows[0].at, '2026-12-30T09:45:00Z');
});

// 메뉴 점(menu-hint.js)은 RPC·창구·수신함 뷰를 함께 읽는다. 가짜 client로 합치는 규칙까지 확인한다.
test('메뉴 미읽음 점은 계정 알림과 수신함을 함께 읽고, 못 읽으면 보이던 점을 남긴다', async () => {
  const thenable = value => ({
    select() { return this; }, eq() { return this; }, order() { return this; }, in() { return this; }, abortSignal() { return this; },
    then(ok, bad) { Promise.resolve().then(() => ok(value)).catch(bad); },
  });
  const makeClient = ({count}) => ({
    rpc: () => thenable(count === 'fail' ? {data:null, error:new Error('down')} : {data:count, error:null}),
    auth: {getSession: async () => ({data:{session:{access_token:'token'}}})},
    schema: () => ({
      from: () => thenable({data: [], error:null}),
    }),
  });
  const signal = () => AbortSignal.timeout(1000);
  const realFetch = globalThis.fetch;
  const withOrders = (orders, run) => {
    globalThis.fetch = async () => ({ok:true, json:async () => ({orders})});
    return run().finally(() => { globalThis.fetch = realFetch; });
  };
  const noOrders = run => {
    globalThis.fetch = async () => { throw new Error('offline'); };
    return run().finally(() => { globalThis.fetch = realFetch; });
  };
  const order = {id:'o1', platform:'coupang', at:'2026-12-30T10:00:00Z', currency:'KRW', items:[{name:'저울'}]};

  // 알림 2(새 글 포함) + 안 연 주문 1 = 3
  assert.equal(await withOrders([order], () => notificationsMenuHint({client:makeClient({count:2}), owner:'u1', signal})), '안 읽은 알림 3건');
  // 둘 다 비면 빈 글자(점 없음)
  assert.equal(await withOrders([], () => notificationsMenuHint({client:makeClient({count:0}), owner:'u1', signal})), '');
  // 알림 수를 못 읽어도 수신함에 안 연 것이 있으면 점을 붙인다
  assert.equal(await withOrders([order], () => notificationsMenuHint({client:makeClient({count:'fail'}), owner:'u1', signal})), '안 읽은 알림 1건');
  // 알림 수를 못 읽고 수신함도 비었거나 못 읽었으면 던져서 보이던 점을 지키게 한다
  await assert.rejects(() => withOrders([], () => notificationsMenuHint({client:makeClient({count:'fail'}), owner:'u1', signal})), /unread unavailable/);
  await assert.rejects(() => noOrders(() => notificationsMenuHint({client:makeClient({count:0}), owner:'u1', signal})), /offline/);
});

test('메시지 알림은 본문을 보이고, 작성자는 이름과 배지로 바꾼다(#353)', () => {
  const [row] = notificationRows(
    [{id:'1', kind:'message.received', actor:'muse', source_id:'m-1', created_at:'2026-12-30T09:00:00Z', read_at:null}],
    new Map(), new Map([['m-1', '초안 올렸어요\n확인해 주세요']]), new Map([['muse', {name:'뮤즈', badge:'muse'}]]),
  );
  assert.equal(row.title, '초안 올렸어요 확인해 주세요');
  assert.equal(row.from, '뮤즈');
  assert.equal(row.badge, 'muse');
});

test('아이폰 알림은 읽거나 24시간이 지나도 계정 알림처럼 목록에 읽음으로 남는다(#355, #375)', () => {
  const now = Date.parse('2026-12-30T12:00:00Z');
  const phones = withPhoneViews([
    {id:'new', at:'2026-12-30T11:00:00Z', app:'카카오톡', title:'보낸 사람', subtitle:null, body:'내용\n둘째 줄'},
    {id:'pressed', at:'2026-12-30T10:00:00Z', app:'토스', title:'입금', subtitle:null, body:null},
    {id:'old', at:'2026-12-29T11:00:00Z', app:null, title:null, subtitle:null, body:'지난 것'},
  ], [{item_id:'pressed', viewed_at:'2026-12-30T10:05:00Z'}], now);
  const {rows, unread, inbox} = buildFeed({phones});
  assert.equal(unread, 1);
  assert.deepEqual(rows.map(row => [row.id, row.kindLabel, row.title, row.unread]), [
    ['new', '카카오톡', '내용 둘째 줄', true], ['pressed', '토스', '입금', false], ['old', '아이폰', '지난 것', false],
  ]);
  assert.equal(rows[0].note, '보낸 사람');
  assert.deepEqual(inbox, []);
  assert.deepEqual(filterFeed(rows, 'inbox'), []);
  assert.deepEqual(archivedInboxRows([], [], new Map()), []);
  // 누른 순간에도 줄은 그 자리에 남고 읽음이 된다
  const moved = buildFeed({phones, moves:new Map([['iphone new', {at:'2026-12-30T12:00:00Z', saved:false}]])});
  assert.deepEqual(moved.rows.map(row => [row.id, row.unread]), [['new', false], ['pressed', false], ['old', false]]);
});

test('더 보기 전에는 최근 줄만 보이되 안 읽은 줄은 빼지 않는다(#375)', () => {
  const rows = [{key:'a', unread:false}, {key:'b', unread:false}, {key:'c', unread:false}, {key:'d', unread:true}];
  assert.deepEqual(visibleRows(rows, 2).map(row => row.key), ['a', 'b', 'd']);
  assert.deepEqual(visibleRows(rows, 10).map(row => row.key), ['a', 'b', 'c', 'd']);
});
