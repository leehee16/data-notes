import {mountPendingComments} from './pending-comments.js';
import {button,el,page} from '../../design/ui.js';

const names = {'comment.created':'새 코멘트','comment.reopened':'재개된 코멘트','message.received':'새 메시지'};
// 알림센터는 알림만 보여 준다. 직접 메시지(DM)는 /messages/ 메시지함으로 분리했다(#335).
export function mountNotifications({client,setMenuHint}) {
  return mountInbox({client,setMenuHint});
}

function mountInbox({client,setMenuHint}) {
  const element = page({className:'notifications-page'});
  const heading = el('h1','알림센터'), status = el('p','불러오는 중…'), rows = el('ul');
  status.setAttribute('role','status');
  const cursors = [null];
  let version = 0, disposed = false, last = null;
  const retry = button('새로고침',{onClick:() => void refresh()});
  const all = button('모두 읽음',{onClick:() => void mark(null)});
  const prev = button('이전',{onClick:() => { cursors.pop(); void refresh(); }});
  const next = button('다음',{onClick:() => { cursors.push(last); void refresh(); }});
  element.append(heading,status,retry,all,rows,prev,next);
  const pending = el('section');
  element.append(el('h2','미해결 코멘트'),pending);
  const comments = mountPendingComments(client,pending);

  function clear() {
    rows.replaceChildren();
    prev.disabled = next.disabled = all.disabled = true;
  }
  async function refresh() {
    const current = ++version;
    void comments.refresh();
    try {
      const [list,count] = await Promise.all([
        client.rpc('list_notifications',{p_before:cursors.at(-1),p_limit:26}),
        client.rpc('notification_unread_count'),
      ]);
      if (disposed || current !== version) return;
      if (list.error || count.error) throw Error();
      const shown = list.data.slice(0,25);
      last = shown.at(-1)?.id;
      rows.replaceChildren(...shown.map(item => {
        const row = el('li');
        row.append(el('strong',names[item.kind] ?? '알림'), ' · ', item.actor ?? '계정', ' · ',
          new Date(item.created_at).toLocaleString('ko-KR'), ' ');
        if (item.kind === 'message.received') {
          const open = el('a','메시지 열기','button');
          open.href = item.actor ? '/messages/?' + new URLSearchParams({peer:item.actor}) : '/messages/';
          row.append(open);
        }
        row.append(item.read_at ? el('span','읽음') : button('읽음으로 표시',{onClick:() => void mark(item.id)}));
        return row;
      }));
      prev.disabled = cursors.length === 1;
      next.disabled = list.data.length <= 25;
      all.disabled = !count.data;
      status.textContent = shown.length ? '안 읽은 알림 ' + count.data + '건' : '표시할 알림이 없어요.';
      setMenuHint(count.data ? '안 읽은 알림 ' + count.data + '건' : '');
    } catch {
      if (disposed || current !== version) return;
      clear();
      prev.disabled = cursors.length === 1;
      status.textContent = '알림을 불러오지 못했어요.';
    }
  }
  async function mark(id) {
    try {
      const {error} = await client.rpc('mark_notifications_read',{p_id:id,p_all:id === null});
      if (error) throw error;
      if (!disposed) await refresh();
    } catch { if (!disposed) status.textContent = '읽음 상태를 저장하지 못했어요.'; }
  }
  clear();
  window.addEventListener('account-inbox-changed',refresh);
  void refresh();
  return {element,dispose() { disposed = true; comments.dispose(); window.removeEventListener('account-inbox-changed',refresh); }};
}
