import {emptyChange, fromSignal, mergeChange} from './inbox-change.js';

// One private channel per workspace session. A missed signal is recovered on focus/reconnect.
// refreshHint(change)는 알림센터 메뉴의 미읽음 점(계정 알림 + 수신함 항목)을 다시 읽는다. onChange(change)는 화면에 바뀐 것을 알린다.
// change는 무엇이 바뀌었는지(inbox-change.js), null이면 전부다.
export function watchInbox(client, account, refreshHint, onChange) {
  let closed = false, timer, change = emptyChange();
  async function refresh() {
    const now = change;
    change = emptyChange();
    onChange(now);
    try { await refreshHint(now); } catch {}
  }
  function schedule(next) {
    change = mergeChange(change, next);
    clearTimeout(timer);
    if (!closed) timer = setTimeout(refresh, 80);
  }
  const all = () => schedule(null);
  function resume() { if (!document.hidden) all(); }
  // 알림센터 화면이나 대시보드 카드에서 수신함 항목을 읽음·되돌리기 하면 다른 쪽 화면과 메뉴의 점에 그 항목만 알린다
  const viewed = event => schedule(event.detail?.moves ? {...emptyChange(), moves:event.detail.moves} : null);
  const channel = client.channel('inbox:' + account, {config:{private:true}});
  channel.on('broadcast',{event:'changed'},message => schedule(fromSignal(message?.payload))).subscribe(status => {
    if (status === 'SUBSCRIBED') all();
  });
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('online',all);
  window.addEventListener('inbox-views-changed',viewed);
  all();
  return () => {
    closed = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange',resume);
    window.removeEventListener('online',all);
    window.removeEventListener('inbox-views-changed',viewed);
    void client.removeChannel(channel).catch(() => {});
  };
}
