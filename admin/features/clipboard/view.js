// 클립보드 화면과 대시보드 클립보드 카드. 실시간 변경 알림 채널 하나를 둘이 같이 쓴다.
import { mountClipboard } from './clipboard.js';

let channel, connection, channelClient;
const watchers = new Set();

function watcher(client, owner) {
  return (refresh, connectionChanged) => {
    const entry = {refresh, connectionChanged};
    watchers.add(entry);
    if (!channel) {
      channelClient = client;
      channel = client.channel('clipboard:' + owner, {config:{private:true}});
      channel.on('broadcast', {event:'changed'}, () => {
        for (const listener of watchers) listener.refresh();
      }).subscribe(state => {
        connection = state;
        for (const listener of watchers) listener.connectionChanged(state);
      });
    } else if (connection) connectionChanged(connection);
    return () => { watchers.delete(entry); };
  };
}

// 로그아웃하거나 계정이 바뀌면 작업공간이 부른다.
export function teardown() {
  if (channel) {
    const old = channel, client = channelClient;
    channel = connection = channelClient = null;
    void client.removeChannel(old).catch(() => {});
  }
  watchers.clear();
}

export function mountClipboardView({client, owner, hrefOf}) {
  const clipboard = mountClipboard(client, owner, {quick:true, historyUrl:hrefOf('clipboard'), watchChanges:watcher(client, owner)});
  const element = document.createElement('div');
  element.className = 'clipboard-quick';
  const cards = document.createElement('div');
  cards.className = 'workspace-cards';
  cards.append(clipboard.element);
  element.append(cards);
  return {element, dispose() { clipboard.dispose(); }};
}

export function dashboardWidgets({client, owner, hrefOf}) {
  const clipboard = mountClipboard(client, owner, {quick:false, historyUrl:hrefOf('clipboard'), watchChanges:watcher(client, owner)});
  return {
    widgets:[{key:'clipboard', order:20, name:'클립보드', element:clipboard.element, tile:true}],
    dispose() { clipboard.dispose(); },
  };
}
