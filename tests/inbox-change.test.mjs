// 알림센터: 신호에 담긴 것만 다시 읽는다(무엇이 바뀌었나, 펼친 목록에 한 건 넣기, 메뉴 미읽음 점).
import test from 'node:test';
import assert from 'node:assert/strict';
import {changesUnread, emptyChange, fromSignal, mergeChange, mergeNotification} from '../admin/features/notifications/inbox-change.js';
import {notificationsMenuHint} from '../admin/features/notifications/menu-hint.js';
import {watchInbox} from '../admin/features/notifications/watch.js';

test('DB 신호를 읽고, 모르는 것과 옛 빈 신호는 전부(null)로 본다', () => {
  assert.equal(fromSignal({}), null);
  assert.equal(fromSignal({id:'uuid'}), null);
  assert.equal(fromSignal(undefined), null);
  assert.equal(fromSignal({kind:'notification', ids:['41'], id:'uuid'}).notification, '41');
  assert.equal(fromSignal({kind:'notification', ids:['41', '42']}).notification, true);
  assert.equal(fromSignal({kind:'notification'}).notification, true);
  assert.equal(fromSignal({kind:'comment', ids:['c-1']}).comment, true);
});

test('잠깐 사이의 신호를 모은다. 서로 다른 알림은 목록으로, 모르는 것이 섞이면 전부로', () => {
  const one = id => fromSignal({kind:'notification', ids:[id]});
  const comment = fromSignal({kind:'comment'});
  assert.equal(mergeChange(emptyChange(), one('1')).notification, '1');
  assert.equal(mergeChange(one('1'), one('1')).notification, '1');
  assert.equal(mergeChange(one('1'), one('2')).notification, true);
  assert.deepEqual([mergeChange(one('1'), comment).notification, mergeChange(one('1'), comment).comment], ['1', true]);
  assert.equal(mergeChange(one('1'), null), null);
  assert.equal(mergeChange(null, one('1')), null);
  assert.equal(changesUnread(comment), false);
  assert.equal(changesUnread(one('1')), true);
  assert.equal(changesUnread(null), true);
});

test('다시 읽은 한 건만 목록에서 바꾸고, 안 보이는 알림은 빼고, 안 펼친 범위의 것은 넣지 않는다', () => {
  const row = (id, read_at = null) => ({id, read_at});
  const rows = [row('10'), row('9')];
  assert.deepEqual(mergeNotification(rows, '9', row('9', 'now')), [row('10'), row('9', 'now')]);
  assert.deepEqual(mergeNotification(rows, '11', row('11')), [row('11'), row('10'), row('9')]);
  assert.deepEqual(mergeNotification(rows, '10', null), [row('9')]);
  assert.equal(mergeNotification(rows, '3', row('3'), true), rows);
  assert.deepEqual(mergeNotification(rows, '3', row('3'), false), [row('10'), row('9'), row('3')]);
});

test('알림만 바뀐 신호에는 수신함을 다시 읽지 않고 안 읽음 수만 읽는다', async () => {
  const reads = [];
  let unread = 1;
  const query = data => ({select:() => query(data), eq:() => query(data), in:() => query(data), order:() => query(data),
    abortSignal:() => query(data), then:resolve => resolve({data, error:null})});
  const client = {
    rpc:name => ({abortSignal:async () => { reads.push(name); return {data:unread, error:null}; }}),
    schema:() => ({from:table => { reads.push(table); return query([]); }}),
    auth:{getSession:async () => ({data:{session:null}})},
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ok:true, json:async () => ({orders:[{id:'o1', platform:'coupang', at:new Date().toISOString(), currency:'KRW', items:[{name:'저울'}]}]})});
  // 주문 창구는 로그인 토큰이 있어야 부른다. 아이폰 알림은 주인 번호가 다르면 읽지 않는다
  client.auth.getSession = async () => ({data:{session:{access_token:'t', user:{id:'other'}}}});
  try {
    const ask = change => notificationsMenuHint({client, owner:'me', signal:() => AbortSignal.timeout(1000), change});
    assert.equal(await ask(null), '안 읽은 알림 2건');
    reads.length = 0;
    unread = 2;
    assert.equal(await ask(fromSignal({kind:'notification', ids:['5']})), '안 읽은 알림 3건');
    assert.deepEqual(reads, ['notification_unread_count']);
    reads.length = 0;
    assert.equal(await ask({...emptyChange(), moves:new Map([['order o1', {at:'2026-12-31T00:00:00Z'}]])}), '안 읽은 알림 2건');
    assert.deepEqual(reads, ['notification_unread_count']);
    reads.length = 0;
    assert.equal(await ask(null), '안 읽은 알림 3건');
    assert.ok(reads.includes('inbox_views'));
  } finally { globalThis.fetch = realFetch; }
});

test('watchInbox는 신호에 담긴 것을 화면에 전하고, 접속하거나 옛 신호면 전부라고 알린다', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const before = {window:globalThis.window, document:globalThis.document};
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), {hidden:false});
  let receive, status;
  const channel = {on:(type, filter, callback) => { receive = callback; return channel; }, subscribe:callback => { status = callback; return channel; }};
  const client = {channel:() => channel, removeChannel:async () => {}};
  const seen = [];
  try {
    const stop = watchInbox(client, 'me', async () => {}, change => seen.push(change));
    const flush = () => t.mock.timers.tick(80);
    flush();
    receive({payload:{kind:'notification', ids:['7'], id:'uuid'}}); flush();
    receive({payload:{id:'uuid'}}); flush();
    status('SUBSCRIBED'); receive({payload:{kind:'comment'}}); flush();
    window.dispatchEvent(new CustomEvent('inbox-views-changed', {detail:{moves:new Map([['post p1', {at:null}]])}})); flush();
    stop();
    assert.deepEqual(seen.map(change => change && [change.notification, change.comment, change.moves.size]),
      [null, ['7', false, 0], null, null, [false, false, 1]]);
  } finally { Object.assign(globalThis, before); }
});
