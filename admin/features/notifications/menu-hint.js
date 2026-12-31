// 알림센터 메뉴의 미읽음 점(workspace.js가 부른다).
// 계정 알림(notification_unread_count)과 수신함 항목(안 연 글·주문)을 합쳐 하나의 점으로 알린다(#333).
// 한쪽을 못 읽었는데 합이 0이면 미읽음이 있을 수 있으니 던져서, 보이던 점을 그대로 둔다.
import {readInbox} from '../../shared/inbox/inbox-data.js';
import {inboxUnreadCount} from '../../shared/inbox/inbox-logic.js';
import {hintFor} from './feed-logic.js';

// 마지막으로 읽은 수신함(글·주문·아이폰). 무엇이 바뀌었는지 아는 신호(change)에는 다시 읽지 않고,
// 화면에서 읽음·되돌리기 한 것(moves)만 그 위에 얹어 센다. 전부 읽는 중이면 그 답을 기다리지 않고 새로 읽는다.
let kept = null, latest = 0, reading = 0;

async function readKept(client, owner, signal) {
  const mine = ++latest;
  reading++;
  try {
    const inbox = {owner, client, ...await readInbox(client, owner, signal), moves:new Map()};
    if (mine === latest) kept = inbox;
    return inbox;
  } catch (error) {
    if (mine === latest) kept = null;
    throw error;
  } finally { reading--; }
}

export async function notificationsMenuHint({client, owner, signal = () => AbortSignal.timeout(10000), change = null}) {
  const reuse = change && !reading && kept?.owner === owner && kept.client === client ? kept : null;
  if (reuse) for (const [key, move] of change.moves) reuse.moves.set(key, move);
  const [notesResult, inboxResult] = await Promise.allSettled([
    client.rpc('notification_unread_count').abortSignal(signal()),
    reuse ? Promise.resolve(reuse) : readKept(client, owner, signal),
  ]);
  const notes = notesResult.status === 'fulfilled' && !notesResult.value.error ? Number(notesResult.value.data) || 0 : null;
  const inbox = inboxResult.status === 'fulfilled' ? inboxUnreadCount(inboxResult.value.posts, inboxResult.value.orders, inboxResult.value.moves, inboxResult.value.phones) : null;
  const hint = hintFor({notifications:notes, inbox});
  if (hint === null) throw notesResult.reason ?? inboxResult.reason ?? new Error('unread unavailable');
  return hint;
}
