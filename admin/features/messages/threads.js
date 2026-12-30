// 메시지함의 계산. DOM 없이 Node에서 시험한다.
// list_messages는 받은 상자·보낸 상자를 따로 돌려주므로, 여기서 상대별 한 스레드로 묶는다.

const seoul = options => new Intl.DateTimeFormat('ko-KR', {timeZone: 'Asia/Seoul', ...options});
const monthDay = seoul({month: 'long', day: 'numeric'});
const yearMonthDay = seoul({year: 'numeric', month: 'long', day: 'numeric'});
const clock = seoul({hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});

const asDate = value => value instanceof Date ? value : new Date(typeof value === 'number' ? value : Date.parse(value));
// 서울 날짜의 하루 번호(밀리초 → 일). 서머타임이 없어 9시간을 더하면 서울 날짜가 된다.
const seoulDay = at => Math.floor((at.getTime() + 9 * 3600000) / 86400000);

// 대화 목록의 짧은 시각: "12월 30일 18:45"
export function shortWhen(value) {
  const at = asDate(value);
  return `${monthDay.format(at)} ${clock.format(at)}`;
}

// 말풍선 옆 시각: "18:45"
export const clockTime = value => clock.format(asDate(value));

// 날짜 구분선을 넣을 기준(서울 날짜 "YYYY-MM-DD")
export function dayKey(value) {
  return new Date(asDate(value).getTime() + 9 * 3600000).toISOString().slice(0, 10);
}

// 날짜 구분선 글자: 오늘 · 어제 · 12월 30일 · 해가 다르면 2025년 12월 30일
export function dayLabel(value, now = Date.now()) {
  const at = asDate(value), ago = seoulDay(asDate(now)) - seoulDay(at);
  if (ago === 0) return '오늘';
  if (ago === 1) return '어제';
  const sameYear = new Date(asDate(now).getTime() + 9 * 3600000).getUTCFullYear()
    === new Date(at.getTime() + 9 * 3600000).getUTCFullYear();
  return sameYear ? monthDay.format(at) : yearMonthDay.format(at);
}

// 한 줄 미리보기: 줄바꿈과 여러 공백을 한 칸으로 접고, 길면 자른다.
export function previewText(body, max = 70) {
  const text = String(body ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
}

// list_messages의 두 상자(받은·보낸)에 direction을 붙인다. received는 내가 받은 것, sent는 내가 보낸 것.
export const fromBox = (rows, box) => (Array.isArray(rows) ? rows : [])
  .map(row => ({...row, direction: box === 'sent' ? 'sent' : 'received'}));

// 이 메시지의 대화 상대: 받은 것은 보낸 사람, 보낸 것은 받은 사람.
export const peerOf = message => message.direction === 'sent' ? message.recipient : message.sender;

// 받은 것과 보낸 것을 합쳐 id가 같은 것은 한 번만. 오래된 것부터, 같은 시각이면 id 순.
export function mergeMessages(received = [], sent = []) {
  const byId = new Map();
  for (const message of [...fromBox(received, 'received'), ...fromBox(sent, 'sent')]) {
    if (message?.id && !byId.has(message.id)) byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) =>
    Date.parse(a.created_at) - Date.parse(b.created_at) || String(a.id).localeCompare(String(b.id)));
}

// 상대별로 묶은 대화 목록. 마지막 메시지가 새것인 대화부터.
export function buildThreads(received = [], sent = []) {
  const threads = new Map();
  for (const message of mergeMessages(received, sent)) {
    const peer = peerOf(message);
    if (!threads.has(peer)) threads.set(peer, {peer, messages: []});
    threads.get(peer).messages.push(message);
  }
  return [...threads.values()].map(thread => {
    const last = thread.messages.at(-1);
    return {...thread, last, lastAt: last.created_at, preview: previewText(last.body)};
  }).sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt) || a.peer.localeCompare(b.peer));
}

// 고른 상대의 대화. 아직 메시지가 없으면 null.
export const threadFor = (threads, peer) => peer ? threads.find(thread => thread.peer === peer) ?? null : null;

// 대화 목록의 마지막 한 줄: 내가 마지막에 보냈으면 '나: '를 붙인다.
export const threadPreview = thread => thread.last?.direction === 'sent' ? '나: ' + thread.preview : thread.preview;

// 주소의 ?peer= 값. 비었거나 공백뿐이면 고른 대화가 없다(null).
export function peerFromSearch(search) {
  const value = (new URLSearchParams(search ?? '').get('peer') ?? '').trim();
  return value || null;
}

// 대화를 고른 주소. peer가 없으면 목록 주소 그대로.
export function peerUrl(pathname, peer) {
  return peer ? pathname + '?' + new URLSearchParams({peer}) : pathname;
}

// 받는 계정의 화면 이름. 목록에 없으면(권한이 바뀐 상대) 계정 이름을 그대로 보여 준다.
export function recipientName(recipients = [], peer) {
  return recipients.find(person => person.key === peer)?.name || peer || '';
}

// message_recipients는 key, name만 준다. 글쓴이 목록(blog.writers)의 배지를 key로 붙인다.
// 배지를 못 읽었거나 글쓴이 목록에 없으면 null로 두고 이름만 보여 준다.
export function withBadges(recipients = [], writers = []) {
  const badgeOf = new Map((writers ?? []).map(writer => [writer?.key, writer?.badge ?? null]));
  return (recipients ?? []).map(person => ({...person, badge: badgeOf.get(person.key) ?? person.badge ?? null}));
}

// 대화 상대의 이름·배지. 받는 계정 목록에 없으면 글쓴이 목록에서 찾고, 둘 다 없으면 계정 key를 이름으로 보여 준다.
export function accountFor(peer, recipients = [], writers = []) {
  if (!peer) return {key: '', name: '', badge: null};
  const person = (recipients ?? []).find(one => one.key === peer);
  const writer = (writers ?? []).find(one => one.key === peer);
  return {
    key: peer,
    name: person?.name || writer?.name || peer,
    badge: person?.badge ?? writer?.badge ?? null,
  };
}

// 왼쪽 목록: 대화가 있는 상대는 마지막 메시지가 새것인 대화부터,
// 아직 메시지가 없는 등록 계정은 그 아래에 이름 순으로 둔다.
export function buildDirectory(threads = [], recipients = [], unread = new Map(), writers = []) {
  const active = threads.map(thread => {
    const who = accountFor(thread.peer, recipients, writers);
    return {...thread, name: who.name, badge: who.badge, unread: unread.get(thread.peer) ?? 0};
  }).sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt) || a.peer.localeCompare(b.peer));
  const started = new Set(threads.map(thread => thread.peer));
  const unused = (recipients ?? [])
    .filter(person => person?.key && !started.has(person.key))
    .map(person => {
      const who = accountFor(person.key, recipients, writers);
      return {peer: person.key, name: who.name, badge: who.badge, unread: unread.get(person.key) ?? 0};
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'ko') || a.peer.localeCompare(b.peer));
  return {active, unused};
}

// 지금 이 상대에게 보낼 수 있는가(받는 계정 목록에 있는가).
export const canSendTo = (recipients = [], peer) => Boolean(peer) && recipients.some(person => person.key === peer);

// 안 읽은 '새 메시지' 알림을 상대별로 센다. 읽음 처리된 알림과 다른 종류는 세지 않는다.
export function unreadByPeer(notifications = []) {
  const counts = new Map();
  for (const item of notifications ?? []) {
    if (item?.kind === 'message.received' && !item.read_at && item.actor) {
      counts.set(item.actor, (counts.get(item.actor) ?? 0) + 1);
    }
  }
  return counts;
}
