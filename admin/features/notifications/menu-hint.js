// 알림센터 메뉴의 미읽음 점(workspace.js가 부른다).
// 계정 알림(notification_unread_count)과 수신함 항목(안 연 글·주문)을 합쳐 하나의 점으로 알린다(#333).
// 한쪽을 못 읽었는데 합이 0이면 미읽음이 있을 수 있으니 던져서, 보이던 점을 그대로 둔다.
import {readInbox} from '../../shared/inbox/inbox-data.js';
import {inboxUnreadCount} from '../../shared/inbox/inbox-logic.js';
import {hintFor} from './feed-logic.js';

export async function notificationsMenuHint({client, owner, signal = () => AbortSignal.timeout(10000)}) {
  const [notesResult, inboxResult] = await Promise.allSettled([
    client.rpc('notification_unread_count').abortSignal(signal()),
    readInbox(client, owner, signal),
  ]);
  const notes = notesResult.status === 'fulfilled' && !notesResult.value.error ? Number(notesResult.value.data) || 0 : null;
  const inbox = inboxResult.status === 'fulfilled' ? inboxUnreadCount(inboxResult.value.posts, inboxResult.value.orders, undefined, inboxResult.value.phones) : null;
  const hint = hintFor({notifications:notes, inbox});
  if (hint === null) throw notesResult.reason ?? inboxResult.reason ?? new Error('unread unavailable');
  return hint;
}
