// One private channel per workspace session. A missed signal is recovered on focus/reconnect.
export function watchInbox(client, account, onCount, onChange) {
  let closed = false, version = 0, timer;
  async function refresh() {
    const request = ++version;
    onChange();
    try {
      const {data,error} = await client.rpc('notification_unread_count');
      if (!closed && request === version && !error) onCount(data);
    } catch {}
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
  schedule();
  return () => {
    closed = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange',resume);
    window.removeEventListener('online',schedule);
    void client.removeChannel(channel).catch(() => {});
  };
}
