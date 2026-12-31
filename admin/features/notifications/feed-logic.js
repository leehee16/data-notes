// 알림센터의 계산. DOM 없이 Node에서 시험한다.
// 계정 알림(list_notifications)과 수신함 항목(글·주문), 미해결 코멘트를 한 모양의 줄로 합친다.
// DB는 그대로 두고(list_notifications + inbox 뷰/RPC), 화면에서 하나의 목록으로 묶는다(#333).
// 아이폰 알림은 계정 알림처럼 읽어도 목록에 남는다(#375). 글·주문만 읽으면 '보관됨'으로 간다.
// 줄은 어디서(kindLabel) → 작성자 배지(from, badge) → 내용(title) · 곁말(note) → 시각(at) 순서다(#353).
import {rowKey, splitInbox} from '../../shared/inbox/inbox-logic.js';

export const KIND_LABELS = Object.freeze({message:'메시지', comment:'코멘트', post:'글', order:'구매', iphone:'아이폰', notice:'알림'});
// list_notifications의 kind → 줄 종류. 모르는 종류는 '알림'으로 보여 준다.
export const NOTIFICATION_KINDS = Object.freeze({
  'message.received':'message',
  'post.created':'post',
  'comment.created':'comment',
  'comment.reopened':'comment',
});
export const EVENT_TITLES = Object.freeze({
  'message.received':'새 메시지',
  'post.created':'새 글',
  'comment.created':'새 코멘트',
  'comment.reopened':'재개된 코멘트',
});
export const ACTION_LABELS = Object.freeze({
  message:'메시지 열기', comment:'글 보기', post:'글 보기', order:'주문 보기', iphone:'', notice:'',
});
// 같은 코멘트라도 다시 연 알림은 그렇다고 적는다.
export const EVENT_TAGS = Object.freeze({'comment.reopened':'다시 열림'});

const seoul = options => new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', ...options});
const monthDay = seoul({month:'long', day:'numeric'}), clock = seoul({hour:'2-digit', minute:'2-digit', hourCycle:'h23'});

// 짧은 한국 시각: "12월 30일 18:45" (메시지함·수신함과 같은 표기)
export function shortWhen(value) {
  const at = value instanceof Date ? value : new Date(typeof value === 'number' ? value : Date.parse(value));
  if (Number.isNaN(at.getTime())) return '';
  return `${monthDay.format(at)} ${clock.format(at)}`;
}

// 한 줄 미리보기: 줄바꿈과 여러 공백을 한 칸으로 접고, 길면 자른다.
export function excerpt(value, max = 80) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
}

const query = params => '?' + new URLSearchParams(params).toString();
export const postUrl = (id, base = '/editor/') => base + query({read:id});
export const commentUrl = (draftId, commentId, base = '/editor/') => base + query({read:draftId, comment:commentId});
export const messageUrl = (peer, base = '/messages/') => base + (peer ? query({peer}) : '');

const newest = (a, b) => Date.parse(b.at) - Date.parse(a.at) || String(b.key).localeCompare(String(a.key));

// 글은 쓴 이가 배지 자리에, 주문의 산 곳은 내용 옆 곁말에 온다.
function sender(row) {
  if (row.kind === 'post') return {from:row.from ?? '', badge:row.badge ?? null, note:'', draftId:row.id};
  return {from:'', badge:null, note:row.from ?? '', draftId:null};
}

// 아이폰 알림을 줄로 바꾼다. 앱 이름이 어디서 상자에 오고, 본문이 내용, 제목이 곁말이다.
// 읽은 것(viewed_at이 있음)도 남는다. moves: 방금 눌렀지만 아직 다시 읽지 않은 것
export function phoneRows(phones = [], moves = new Map()) {
  return (phones ?? []).map(phone => {
    const key = rowKey({kind:'iphone', id:phone.id}), readAt = moves.get(key)?.at ?? phone.viewed_at ?? null;
    const head = [phone.title, phone.subtitle].filter(Boolean).join(' · '), content = excerpt(phone.body, 120);
    return {
      key, source:'iphone', kind:'iphone', kindLabel:phone.app || KIND_LABELS.iphone, from:'', badge:null,
      id:phone.id, at:phone.at, title:content || excerpt(head, 120) || KIND_LABELS.notice, note:content ? excerpt(head, 60) : '',
      tag:'', draftId:null, unread:!readAt, readAt, action:ACTION_LABELS.iphone, href:null, order:null,
    };
  });
}

// 수신함(아직 열지 않은 글·주문)을 줄로 바꾼다.
export function inboxRows(posts = [], orders = [], moves = new Map()) {
  return splitInbox(posts, orders, moves).inbox.map(row => ({
    key:rowKey(row), source:'inbox', kind:row.kind, kindLabel:KIND_LABELS[row.kind],
    id:row.id, at:row.at, title:row.title, ...sender(row),
    tag:'', unread:true, readAt:null,
    action:ACTION_LABELS[row.kind], href:row.kind === 'post' ? postUrl(row.id) : null,
    order:row.kind === 'order' ? row.order : null,
  }));
}

// 보관됨(이미 읽은 글·주문)을 같은 모양의 줄로 바꾼다.
export function archivedInboxRows(posts = [], orders = [], moves = new Map()) {
  return splitInbox(posts, orders, moves).archived.map(row => ({
    key:rowKey(row), source:'inbox', kind:row.kind, kindLabel:KIND_LABELS[row.kind],
    id:row.id, at:row.at, title:row.title, ...sender(row),
    tag:'', unread:false, readAt:row.viewed,
    action:ACTION_LABELS[row.kind], href:row.kind === 'post' ? postUrl(row.id) : null,
    order:row.kind === 'order' ? row.order : null,
  }));
}

// 작성자 key → 화면 이름과 배지(blog.writers). 목록에 없으면 key를 그대로 쓴다.
const writerOf = (writers, key) => {
  const writer = key ? writers.get(key) : null;
  return {from:writer?.name || key || '', badge:writer?.badge ?? null};
};

// 계정 알림을 줄로 바꾼다. comments: 코멘트 id → {draft_id, title, content} (미해결 코멘트·코멘트 조회로 채운다)
// messages: 메시지 id → 본문, writers: 작성자 key → {name, badge}, titles: 글 id → 제목
export function notificationRows(notifications = [], comments = new Map(), messages = new Map(), writers = new Map(), titles = new Map()) {
  return (notifications ?? []).map(item => {
    const kind = NOTIFICATION_KINDS[item.kind] ?? 'notice';
    const info = kind === 'comment' ? comments.get(String(item.source_id)) ?? null : null;
    const row = {
      key:'notification ' + item.id, source:'notification', kind, kindLabel:KIND_LABELS[kind],
      id:item.id, at:item.created_at, title:'', ...writerOf(writers, item.actor),
      tag:EVENT_TAGS[item.kind] ?? '', note:'', draftId:null, unread:!item.read_at, readAt:item.read_at ?? null,
      action:ACTION_LABELS[kind], href:null, order:null,
    };
    if (kind === 'message') {
      row.title = excerpt(messages.get(String(item.source_id)), 120) || (EVENT_TITLES[item.kind] ?? '새 메시지');
      row.href = messageUrl(item.actor ?? null);
    } else if (kind === 'post') {
      row.title = titles.get(String(item.source_id)) || (EVENT_TITLES[item.kind] ?? '새 글');
      row.draftId = item.source_id ?? null;
      if (item.source_id) row.href = postUrl(item.source_id);
    } else if (kind === 'comment') {
      const content = excerpt(info?.content, 120);
      row.title = content || info?.title || EVENT_TITLES[item.kind] || '코멘트';
      row.note = content ? info.title ?? '' : '';
      row.draftId = info?.draft_id ?? null;
      if (info?.draft_id && item.source_id) row.href = commentUrl(info.draft_id, item.source_id);
    } else {
      row.title = EVENT_TITLES[item.kind] ?? item.kind ?? '알림';
    }
    return row;
  });
}

// 미해결 코멘트(list_pending_comments)를 같은 모양의 줄로 바꾼다. 읽음 상태는 없다.
export function pendingRows(comments = [], writers = new Map()) {
  return (comments ?? []).map(row => {
    const content = excerpt(row.content, 120), post = row.title || '제목 없는 글';
    return {
      key:'comment ' + row.id, source:'pending', kind:'comment', kindLabel:KIND_LABELS.comment,
      id:row.id, at:row.created_at, title:content || post, ...writerOf(writers, row.writer),
      tag:'', note:content ? post : '', draftId:row.draft_id ?? null, unread:false, readAt:null,
      action:ACTION_LABELS.comment, href:row.draft_id ? commentUrl(row.draft_id, row.id) : null, order:null,
    };
  });
}

// 수신함 항목(안 연 글·주문), 계정 알림, 아이폰 알림을 새것부터 한 목록으로 합친다.
export function buildFeed({notifications = [], orders = [], moves = new Map(), comments = new Map(), messages = new Map(), writers = new Map(), titles = new Map(), phones = []} = {}) {
  const inbox = inboxRows([], orders, moves);
  // 읽은 글 알림은 '보관됨'에서 본다
  const notes = notificationRows(notifications, comments, messages, writers, titles).filter(row => row.kind !== 'post' || row.unread);
  const rows = [...inbox, ...notes, ...phoneRows(phones, moves)].sort(newest);
  return {rows, inbox, unread:rows.filter(row => row.unread).length};
}

// '더 보기' 전까지 보일 줄: 최근 limit줄과, 그 뒤에 있어도 안 읽은 줄
export const visibleRows = (rows, limit) => rows.filter((row, at) => at < limit || row.unread);

// 탭 고르기: all 전체 · unread 안 읽음 · inbox 수신함(안 연 글·주문)
export function filterFeed(rows = [], tab = 'all') {
  if (tab === 'unread') return rows.filter(row => row.unread);
  if (tab === 'inbox') return rows.filter(row => row.source === 'inbox' || (row.source === 'notification' && row.kind === 'post'));
  return rows;
}

// 내용 옆 곁말: (다시 열림) · 글 제목이나 산 곳
export const rowContext = row => [row.tag, row.note].filter(Boolean).join(' · ');

const count = value => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
};

// 알림센터 메뉴의 미읽음 점: 계정 알림 수(notification_unread_count) + 안 연 글·주문과 안 읽은 아이폰 알림 수
export function combinedUnread({notifications = 0, inbox = 0} = {}) {
  return count(notifications) + count(inbox);
}

// 메뉴 이름표에 붙는 말. 0이면 빈 글자(점 없음).
export function unreadHint(total) {
  const number = count(total);
  return number ? `안 읽은 알림 ${number}건` : '';
}

// 메뉴 점의 계산: 한쪽을 못 읽었으면(null) 아는 쪽만으로 점을 정한다.
// 못 읽은 쪽이 있을 수 있는데 합이 0이면 null(보이던 점 유지), 둘 다 못 읽어도 null.
export function hintFor({notifications = null, inbox = null} = {}) {
  if (notifications === null && inbox === null) return null;
  const total = combinedUnread({notifications:notifications ?? 0, inbox:inbox ?? 0});
  if (total === 0 && (notifications === null || inbox === null)) return null;
  return unreadHint(total);
}
