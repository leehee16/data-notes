// One private channel per workspace session. A missed signal is recovered on focus/reconnect.
// refreshHint()는 알림센터 메뉴의 미읽음 점(계정 알림 + 수신함 항목)을 다시 읽는다. onChange()는 화면에 바뀐 것을 알린다.
export function watchInbox(client, account, refreshHint, onChange) {
  let closed = false, timer;
  async function refresh() {
    onChange();
    try { await refreshHint(); } catch {}
  }
  function schedule() {
    clearTimeout(timer);
    if (!closed) timer = setTimeout(refresh, 80);
  }
  function resume() { if (!document.hidden) schedule(); }
  const channel = client.channel('inbox:' + account, {config:{private:true}});
  channel.on('broadcast',{event:'changed'},schedule).subscribe(status => {
    if (status === 'SUBSCRIBED') schedule();
  });
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('online',schedule);
  // 알림센터 화면이나 대시보드 카드에서 수신함 항목을 읽음·되돌리기 하면 알림센터 메뉴의 점도 다시 센다
  window.addEventListener('inbox-views-changed',schedule);
  schedule();
  return () => {
    closed = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange',resume);
    window.removeEventListener('online',schedule);
    window.removeEventListener('inbox-views-changed',schedule);
    void client.removeChannel(channel).catch(() => {});
  };
}
