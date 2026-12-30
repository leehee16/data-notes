import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accountFor, buildDirectory, buildThreads, canSendTo, clockTime, dayKey, dayLabel, mergeMessages,
  peerFromSearch, peerOf, peerUrl, previewText, recipientName, shortWhen, threadFor, threadPreview,
  unreadByPeer, withBadges,
} from '../admin/features/messages/threads.js';

const receive = (id, sender, body, created_at) => ({id, sender, recipient: 'hojin', body, created_at});
const send = (id, recipient, body, created_at) => ({id, sender: 'hojin', recipient, body, created_at});

test('받은 것과 보낸 것을 상대별 한 스레드로 묶고, 마지막이 새것인 대화부터 놓는다', () => {
  const received = [
    receive('r1', 'dot', '안녕\n하세요', '2026-12-30T09:45:00Z'),
    receive('r2', 'claude', '오래된 메시지', '2026-12-29T01:00:00Z'),
  ];
  const sent = [
    send('s1', 'dot', '반가워요', '2026-12-30T09:47:00Z'),
    send('s2', 'claude', '오늘 일정 확인 부탁', '2026-12-30T10:00:00Z'),
  ];
  const threads = buildThreads(received, sent);
  assert.deepEqual(threads.map(thread => thread.peer), ['claude', 'dot']);
  const dot = threadFor(threads, 'dot');
  assert.deepEqual(dot.messages.map(message => [message.id, message.direction]), [['r1', 'received'], ['s1', 'sent']]);
  assert.equal(dot.last.id, 's1');
  assert.equal(dot.preview, '반가워요');
  assert.equal(threadPreview(dot), '나: 반가워요');
  assert.equal(threads[0].preview, '오늘 일정 확인 부탁');
  assert.equal(threads[0].lastAt, '2026-12-30T10:00:00Z');
  assert.equal(threadFor(threads, 'nobody'), null);
  assert.equal(threadFor(threads, null), null);
});

test('같은 메시지가 두 상자에 겹쳐 와도 한 번만 세고, 오래된 것부터 줄 세운다', () => {
  const one = receive('same', 'dot', '한 번', '2026-12-30T09:45:00Z');
  assert.equal(mergeMessages([one], [one]).length, 1);
  assert.equal(mergeMessages([one], [one])[0].direction, 'received');
  const merged = mergeMessages(
    [receive('b', 'dot', '둘째', '2026-12-30T09:50:00Z')],
    [send('a', 'dot', '첫째', '2026-12-30T09:40:00Z'), send('c', 'dot', '셋째', '2026-12-30T09:55:00Z')],
  );
  assert.deepEqual(merged.map(message => message.id), ['a', 'b', 'c']);
  assert.equal(peerOf(merged[0]), 'dot');
  assert.equal(peerOf(merged[1]), 'dot');
});

test('시각은 한국 시간으로 짧게 적고, 날짜 구분선은 오늘·어제·날짜로 나눈다', () => {
  assert.equal(shortWhen('2026-12-30T09:45:00Z'), '12월 30일 18:45');
  assert.equal(clockTime('2026-12-30T09:45:00Z'), '18:45');
  assert.equal(dayKey('2026-12-30T15:30:00Z'), '2026-12-31');
  const at = '2026-12-30T09:45:00Z';
  assert.equal(dayLabel(at, Date.parse('2026-12-30T12:00:00+09:00')), '오늘');
  assert.equal(dayLabel(at, Date.parse('2026-12-31T00:10:00+09:00')), '어제');
  assert.equal(dayLabel('2026-12-25T09:00:00+09:00', Date.parse('2026-12-30T12:00:00+09:00')), '12월 25일');
  assert.equal(dayLabel(at, Date.parse('2027-01-05T12:00:00+09:00')), '2026년 12월 30일');
});

test('한 줄 미리보기는 줄바꿈을 접고 길면 자른다', () => {
  assert.equal(previewText('  첫 줄\n\n둘째   줄  '), '첫 줄 둘째 줄');
  assert.equal(previewText('가'.repeat(12), 10), '가'.repeat(9) + '…');
  assert.equal(previewText(null), '');
});

test('주소의 peer로 대화를 고르고, 고른 상대의 주소를 만든다', () => {
  assert.equal(peerFromSearch('?peer=dot'), 'dot');
  assert.equal(peerFromSearch('?x=1&peer=%20claude%20'), 'claude');
  assert.equal(peerFromSearch('?peer='), null);
  assert.equal(peerFromSearch('?peer=%20%20'), null);
  assert.equal(peerFromSearch('?other=dot'), null);
  assert.equal(peerFromSearch(''), null);
  assert.equal(peerUrl('/messages/', 'dot'), '/messages/?peer=dot');
  assert.equal(peerUrl('/messages/', null), '/messages/');
  assert.equal(peerUrl('/messages/', 'a b'), '/messages/?peer=a+b');
  assert.equal(peerFromSearch(peerUrl('/messages/', 'dot').slice('/messages/'.length)), 'dot');
});

test('받는 계정 이름과 보낼 수 있는지, 안 읽은 새 메시지 수를 센다', () => {
  const people = [{key: 'dot', name: '닷'}, {key: 'claude', name: 'Claude'}];
  assert.equal(recipientName(people, 'dot'), '닷');
  assert.equal(recipientName(people, 'gone'), 'gone');
  assert.equal(canSendTo(people, 'dot'), true);
  assert.equal(canSendTo(people, 'gone'), false);
  assert.equal(canSendTo(people, null), false);
  const counts = unreadByPeer([
    {id: '1', kind: 'message.received', actor: 'dot', read_at: null},
    {id: '2', kind: 'message.received', actor: 'dot', read_at: null},
    {id: '3', kind: 'message.received', actor: 'dot', read_at: '2026-12-30T10:00:00Z'},
    {id: '4', kind: 'comment.created', actor: 'dot', read_at: null},
    {id: '5', kind: 'message.received', actor: 'claude', read_at: null},
  ]);
  assert.deepEqual([...counts], [['dot', 2], ['claude', 1]]);
});

test('등록 계정 목록에 글쓴이 배지를 붙이고, 상대의 이름·배지를 찾는다', () => {
  const writers = [
    {key: 'dot', name: '닷', badge: 'dot'},
    {key: 'claude', name: 'Claude', badge: 'wave'},
    {key: 'muse', name: '뮤즈', badge: 'muse'},
  ];
  const people = withBadges([{key: 'dot', name: '닷'}, {key: 'claude', name: 'Claude'}], writers);
  assert.deepEqual(people, [
    {key: 'dot', name: '닷', badge: 'dot'},
    {key: 'claude', name: 'Claude', badge: 'wave'},
  ]);
  // 배지가 없는 계정은 null, 목록에 이름이 있으면 그대로 둔다
  assert.deepEqual(withBadges([{key: 'zed', name: 'Zed'}], writers), [{key: 'zed', name: 'Zed', badge: null}]);
  assert.deepEqual(accountFor('claude', people, writers), {key: 'claude', name: 'Claude', badge: 'wave'});
  // 받는 계정 목록에 없어도 글쓴이 목록에서 찾고, 둘 다 없으면 계정 key를 이름으로 보여 준다
  assert.deepEqual(accountFor('muse', people, writers), {key: 'muse', name: '뮤즈', badge: 'muse'});
  assert.deepEqual(accountFor('gone', people, writers), {key: 'gone', name: 'gone', badge: null});
  assert.deepEqual(accountFor(null, people, writers), {key: '', name: '', badge: null});
});

test('대화가 있는 상대는 최근 순, 메시지가 없는 등록 계정은 그 아래에 이름 순으로 합친다', () => {
  const recipients = [
    {key: 'dot', name: '닷', badge: 'dot'},
    {key: 'claude', name: 'Claude', badge: 'wave'},
    {key: 'muse', name: '뮤즈', badge: 'muse'},
    {key: 'pickle', name: '피클', badge: 'pickle'},
    {key: 'zed', name: 'Zed', badge: null},
  ];
  const received = [
    receive('r1', 'dot', '안녕', '2026-12-30T09:45:00Z'),
    receive('r2', 'claude', '예전 메시지', '2026-12-29T09:45:00Z'),
    receive('r3', 'gone', '나간 상대의 메시지', '2026-12-28T09:45:00Z'),
  ];
  const sent = [send('s1', 'claude', '새 소식', '2026-12-30T10:00:00Z')];
  const threads = buildThreads(received, sent);
  const unread = unreadByPeer([
    {id: 'n1', kind: 'message.received', actor: 'dot', read_at: null},
    {id: 'n2', kind: 'message.received', actor: 'dot', read_at: null},
    {id: 'n3', kind: 'message.received', actor: 'claude', read_at: '2026-12-30T11:00:00Z'},
  ]);
  const {active, unused} = buildDirectory(threads, recipients, unread);
  // 대화가 있는 상대는 마지막 메시지가 새것부터. 받는 계정 목록에 없는 상대도 대화가 있으면 그대로 보인다
  assert.deepEqual(active.map(item => item.peer), ['claude', 'dot', 'gone']);
  assert.equal(active[0].name, 'Claude');
  assert.equal(active[0].badge, 'wave');
  assert.equal(active[0].unread, 0);
  assert.equal(active[0].preview, '새 소식');
  assert.equal(active[1].name, '닷');
  assert.equal(active[1].badge, 'dot');
  assert.equal(active[1].unread, 2);
  assert.equal(active[2].name, 'gone');
  assert.equal(active[2].unread, 0);
  // 메시지가 아직 없는 등록 계정만 아래에. 대화가 생긴 계정은 빠지고 이름 순(가나다 → 라틴)으로 놓인다
  assert.deepEqual(unused.map(item => item.peer), ['muse', 'pickle', 'zed']);
  assert.deepEqual(unused.map(item => item.name), ['뮤즈', '피클', 'Zed']);
  assert.equal(unused[0].badge, 'muse');
  assert.equal(unused[2].badge, null);
  assert.equal(unused[0].unread, 0);
  // 대화가 없고 등록 계정만 있으면 모두 아래 목록에 선다
  const onlyUnused = buildDirectory([], recipients, new Map());
  assert.deepEqual(onlyUnused.active, []);
  assert.deepEqual(onlyUnused.unused.map(item => item.peer), ['dot', 'muse', 'pickle', 'claude', 'zed']);
});
