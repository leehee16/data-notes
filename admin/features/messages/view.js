// 메시지함: 알림센터에서 분리한 직접 메시지(DM). 보던 화면 위의 팝업으로 연다(#354). 주소는 바꾸지 않는다.
// 왼쪽은 상대별 대화 목록(마지막 메시지 새것부터)과 아직 대화가 없는 등록 계정 목록, 오른쪽은 고른 상대의 스레드와 입력창이다.
// 받은 상자·보낸 상자를 각각 list_messages로 읽어 상대별 스레드로 묶는다(새 DB 함수 없음).
// 등록 계정을 누르면 바로 그 계정과의 대화를 열고 보낼 수 있다(받는 계정 고르기 드롭다운 없음).
// 알림센터의 '메시지 열기'는 /messages/?peer=<계정> 링크이고, 작업공간이 params로 넘겨 그 대화를 고른 팝업을 연다.
import {button, el} from '../../design/ui.js';
import {createRefreshButton} from '../../design/refresh-button.js';
import {badgeDrawing, writerMark, writerName} from '../../design/badges.js';
import {
  accountFor, buildDirectory, buildThreads, canSendTo, clockTime, dayKey, dayLabel, peerFromSearch,
  shortWhen, threadFor, threadPreview, unreadByPeer, withBadges,
} from './threads.js';

const PAGE = 100; // list_messages가 한 번에 주는 최대 줄 수
const MAX_LENGTH = 4000;

export function mountMessages({client, params}) {
  const element = el('div', null, 'messages-page');
  const refreshButton = createRefreshButton('메시지 새로고침');
  refreshButton.element.addEventListener('click', () => void load());

  const shell = el('div', null, 'messages-shell');

  // ── 왼쪽: 대화 목록 + 등록된 계정 목록 ──
  const listPane = el('aside', null, 'messages-list');
  listPane.setAttribute('aria-label', '대화 목록');
  const listHead = el('div', null, 'messages-list-head');
  const listTitle = el('h3', '대화', 'messages-list-title');
  listHead.append(listTitle, refreshButton.element);

  const listStatus = el('p', '불러오는 중…', 'ui-status messages-list-status');
  listStatus.setAttribute('role', 'status');
  const retryButton = button('다시 시도', {small: true, className: 'messages-retry', onClick: () => void load()});
  const listState = el('div', null, 'messages-list-state');
  listState.append(listStatus, retryButton);
  const listScroll = el('div', null, 'messages-scroll');
  const threadList = el('ul', null, 'messages-threads');
  const directory = el('section', null, 'messages-directory');
  directory.setAttribute('aria-label', '등록된 계정');
  const directoryTitle = el('h3', '등록된 계정', 'messages-directory-title');
  const accountList = el('ul', null, 'messages-accounts');
  directory.append(directoryTitle, accountList);
  listScroll.append(threadList, directory);
  const listMore = el('div', null, 'messages-list-more');
  const moreButton = button('이전 메시지 더 보기', {small: true, onClick: () => void loadOlder()});
  listMore.append(moreButton);
  listMore.hidden = true;
  listPane.append(listHead, listState, listScroll, listMore);

  // ── 오른쪽: 대화 스레드 ──
  const threadPane = el('section', null, 'messages-thread');
  threadPane.setAttribute('aria-label', '대화');
  const threadHead = el('header', null, 'messages-thread-head');
  const backButton = button('‹', {small: true, className: 'messages-back', onClick: () => backToList()});
  backButton.setAttribute('aria-label', '대화 목록으로');
  const peerBox = el('div', null, 'messages-peer');
  const peerName = el('span', null, 'messages-peer-name');
  const peerHandle = el('span', null, 'messages-peer-handle');
  peerBox.append(peerName, peerHandle);
  threadHead.append(backButton, peerBox);

  const threadBody = el('div', null, 'messages-thread-body');
  threadBody.setAttribute('aria-label', '대화 내용');

  const placeholder = el('div', null, 'messages-placeholder');
  const placeholderText = el('p', '불러오는 중…', 'ui-empty');
  placeholder.append(placeholderText);

  const compose = el('div', null, 'messages-compose');
  const composer = el('form', null, 'messages-composer');
  const input = el('textarea', null, 'control messages-input');
  input.rows = 1;
  input.maxLength = MAX_LENGTH;
  input.placeholder = '메시지를 입력하세요';
  input.setAttribute('aria-label', '메시지 입력');
  const sendButton = button('보내기', {primary: true, small: true, submit: true, className: 'messages-send'});
  composer.append(input, sendButton);
  const composerFoot = el('div', null, 'messages-composer-foot');
  const sendStatus = el('p', null, 'ui-status messages-send-status');
  sendStatus.setAttribute('role', 'status');
  const hint = el('span', 'Ctrl+Enter로 보내기', 'messages-hint');
  composerFoot.append(sendStatus, hint);
  compose.append(composer, composerFoot);

  threadPane.append(threadHead, threadBody, placeholder, compose);
  shell.append(listPane, threadPane);
  element.append(shell);

  let received = [], sent = [], recipients = [], writerRows = [], notifications = [], threads = [], unread = new Map();
  let directoryData = {active: [], unused: []};
  let peer = peerFromSearch(params?.toString());
  let loaded = false, loadFailed = false, olderFailed = false, loading = 0, older = false, busy = false, disposed = false;
  let recvMore = false, sentMore = false, recvCursor = null, sentCursor = null;
  let pendingRequest = null, successTimer;

  // ── 그리기 ──
  const handleOf = key => key ? '@' + key : '';

  function setStatus(node, text, tone) {
    node.textContent = text;
    if (tone) node.dataset.tone = tone; else delete node.dataset.tone;
  }

  // 계정의 기존 배지 그림(badges.js)을 아바타 자리에 그대로 쓴다. 배지가 없으면 이름 첫 글자.
  function avatarNode(name, badge) {
    const mark = writerMark(name, badge);
    mark.classList.add('messages-avatar');
    if (badgeDrawing(badge)) mark.classList.add('messages-avatar-badge');
    mark.setAttribute('aria-hidden', 'true');
    mark.removeAttribute('role');
    mark.removeAttribute('aria-label');
    return mark;
  }

  function unreadBadge(count) {
    const badge = el('span', count > 99 ? '99+' : String(count), 'messages-unread');
    badge.setAttribute('aria-label', '안 읽은 메시지 ' + count + '개');
    return badge;
  }

  function threadRow(thread) {
    const item = el('li');
    const node = el('button', null, 'messages-thread-item');
    node.type = 'button';
    node.dataset.peer = thread.peer;
    if (thread.peer === peer) node.setAttribute('aria-current', 'true');
    const text = el('span', null, 'messages-thread-text');
    const top = el('span', null, 'messages-thread-top');
    const when = el('time', shortWhen(thread.lastAt), 'messages-thread-time');
    when.dateTime = thread.lastAt;
    top.append(el('strong', thread.name, 'messages-thread-name'), el('span', handleOf(thread.peer), 'messages-handle'), when);
    const bottom = el('span', null, 'messages-thread-bottom');
    const count = thread.unread ?? 0;
    if (count) bottom.append(unreadBadge(count));
    bottom.append(el('span', threadPreview(thread), 'messages-thread-preview'));
    text.append(top, bottom);
    node.append(avatarNode(thread.name, thread.badge), text);
    node.addEventListener('click', () => openConversation(thread.peer));
    item.append(node);
    return item;
  }

  // 아직 메시지가 없는 등록 계정. 누르면 바로 그 계정과의 빈 대화를 열어 첫 메시지를 보낼 수 있다.
  function accountRow(account) {
    const item = el('li');
    const node = el('button', null, 'messages-account-item');
    node.type = 'button';
    node.dataset.peer = account.peer;
    if (account.peer === peer) node.setAttribute('aria-current', 'true');
    const text = el('span', null, 'messages-thread-text');
    const top = el('span', null, 'messages-thread-top');
    top.append(el('strong', account.name, 'messages-thread-name'), el('span', handleOf(account.peer), 'messages-handle'));
    const bottom = el('span', null, 'messages-thread-bottom');
    if (account.unread) bottom.append(unreadBadge(account.unread));
    bottom.append(el('span', '새 대화 시작', 'messages-account-hint'));
    text.append(top, bottom);
    node.append(avatarNode(account.name, account.badge), text);
    node.addEventListener('click', () => openConversation(account.peer));
    item.append(node);
    return item;
  }

  function drawList() {
    const active = document.activeElement;
    const focusedPeer = listScroll.contains(active) ? active.dataset.peer : null;
    if (!loaded) {
      setStatus(listStatus, loadFailed ? '메시지를 불러오지 못했어요.' : '불러오는 중…', loadFailed ? 'bad' : null);
      listStatus.hidden = false;
      retryButton.hidden = !loadFailed;
      listState.hidden = false;
    } else {
      const bad = loadFailed || olderFailed;
      const note = loadFailed ? '새로 불러오지 못했어요. 새로고침을 눌러 주세요.'
        : olderFailed ? '이전 메시지를 불러오지 못했어요. 다시 눌러 주세요.'
        : directoryData.active.length ? ''
        : directoryData.unused.length ? '아직 대화가 없어요. 등록된 계정을 눌러 대화를 시작하세요.'
        : '대화가 없어요. 보낼 수 있는 계정이 없어요.';
      setStatus(listStatus, note, bad ? 'bad' : null);
      listStatus.hidden = !note;
      retryButton.hidden = true;
      listState.hidden = !note;
    }
    threadList.replaceChildren(...directoryData.active.map(threadRow));
    directory.hidden = !directoryData.unused.length;
    accountList.replaceChildren(...directoryData.unused.map(accountRow));
    listMore.hidden = !(recvMore || sentMore);
    moreButton.disabled = older;
    if (focusedPeer) [...listScroll.querySelectorAll('.messages-thread-item, .messages-account-item')]
      .find(node => node.dataset.peer === focusedPeer)?.focus({preventScroll: true});
  }

  function bubble(message) {
    const mine = message.direction === 'sent';
    const row = el('div', null, 'messages-row ' + (mine ? 'messages-row-sent' : 'messages-row-received'));
    const group = el('div', null, 'messages-bubble-group');
    const text = el('p', message.body, 'messages-bubble');
    const time = el('time', clockTime(message.created_at), 'messages-time');
    time.dateTime = message.created_at;
    group.append(text, time);
    row.append(group);
    return row;
  }

  function threadState(text) {
    return el('p', text, 'ui-empty messages-thread-state');
  }

  function drawThread() {
    if (!peer) {
      threadHead.hidden = threadBody.hidden = true;
      compose.hidden = true;
      placeholder.hidden = false;
      placeholderText.textContent = !loaded ? '불러오는 중…'
        : loadFailed ? '메시지를 불러오지 못했어요. 새로고침을 눌러 주세요.'
        : directoryData.active.length ? '왼쪽에서 대화를 선택하세요.'
        : directoryData.unused.length ? '왼쪽의 등록된 계정을 눌러 새 대화를 시작하세요.'
        : '아직 대화가 없어요.';
      return;
    }
    threadHead.hidden = threadBody.hidden = false;
    compose.hidden = false;
    placeholder.hidden = true;
    const who = accountFor(peer, recipients, writerRows);
    peerName.replaceChildren(writerName(who.name, who.badge));
    peerHandle.textContent = handleOf(peer);
    peerHandle.hidden = !peer;

    const thread = threadFor(threads, peer);
    const messages = thread?.messages ?? [];
    if (!loaded) {
      threadBody.replaceChildren(threadState(loadFailed ? '메시지를 불러오지 못했어요. 새로고침을 눌러 주세요.' : '불러오는 중…'));
      return;
    }
    const rows = [];
    if (!messages.length) rows.push(threadState(canSendTo(recipients, peer)
      ? '아직 대화가 없어요. 첫 메시지를 보내 보세요.' : '이 상대와 주고받은 메시지가 없어요.'));
    let lastDay = null;
    for (const message of messages) {
      const key = dayKey(message.created_at);
      if (key !== lastDay) {
        rows.push(el('div', dayLabel(message.created_at), 'messages-day'));
        lastDay = key;
      }
      rows.push(bubble(message));
    }
    threadBody.replaceChildren(...rows);
  }

  function updateComposer() {
    const canSend = canSendTo(recipients, peer);
    input.disabled = busy || !canSend;
    sendButton.disabled = busy || !canSend || !input.value.trim();
    sendButton.setAttribute('aria-busy', String(busy));
    if (peer && loaded && !canSend) setStatus(sendStatus, '이 계정에는 메시지를 보낼 수 없어요.', null);
    else if (sendStatus.textContent === '이 계정에는 메시지를 보낼 수 없어요.') setStatus(sendStatus, '', null);
  }

  function draw() {
    threads = buildThreads(received, sent);
    unread = unreadByPeer(notifications);
    directoryData = buildDirectory(threads, recipients, unread, writerRows);
    element.dataset.view = peer ? 'thread' : 'list';
    drawList();
    drawThread();
    updateComposer();
  }

  function scrollThreadBottom() {
    threadBody.scrollTop = threadBody.scrollHeight;
  }

  function autosize() {
    input.style.height = 'auto';
    if (!compose.hidden) input.style.height = Math.min(Math.max(input.scrollHeight, 44), 160) + 'px';
  }

  // ── 불러오기 ──
  async function fetchPage(box, before) {
    const {data, error} = await client.rpc('list_messages', {p_box: box, p_limit: PAGE, p_before: before, p_id: null});
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  }

  async function readRecipients() {
    const {data, error} = await client.rpc('message_recipients');
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  }

  async function readNotifications() {
    try {
      const {data, error} = await client.rpc('list_notifications', {p_before: null, p_limit: 100});
      if (error) throw error;
      return Array.isArray(data) ? data : [];
    } catch {
      return notifications; // 알림을 못 읽어도 메시지는 그대로 보여 준다
    }
  }

  // 계정 배지(blog.writers: key, name, badge). 못 읽으면 배지 없이 이름·첫 글자로 보여 준다.
  async function readWriters() {
    try {
      const {data, error} = await client.schema('blog').from('writers').select('key,name,badge');
      if (error) throw error;
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  async function load({quiet = false} = {}) {
    const version = ++loading;
    if (!quiet) refreshButton.setBusy(true);
    if (!loaded && !quiet) { loadFailed = false; drawList(); }
    try {
      const [people, recv, sentRows, notes, writerData] = await Promise.all([
        readRecipients(), fetchPage('received', null), fetchPage('sent', null), readNotifications(), readWriters(),
      ]);
      if (disposed || version !== loading) return;
      writerRows = writerData;
      recipients = withBadges(people, writerData);
      received = recv;
      sent = sentRows;
      notifications = notes;
      recvMore = recv.length >= PAGE;
      sentMore = sentRows.length >= PAGE;
      recvCursor = recv.length ? recv.at(-1).id : null;
      sentCursor = sentRows.length ? sentRows.at(-1).id : null;
      const first = !loaded;
      loaded = true;
      loadFailed = false;
      olderFailed = false;
      draw();
      autosize();
      if (peer) {
        if (first) scrollThreadBottom();
        void markReadForPeer(peer);
      }
    } catch {
      if (disposed || version !== loading) return;
      if (quiet && loaded) return;
      loadFailed = true;
      drawList();
    } finally {
      if (!disposed && version === loading && !quiet) refreshButton.setBusy(false);
    }
  }

  async function loadOlder() {
    if (disposed || older || !(recvMore || sentMore)) return;
    older = true;
    olderFailed = false;
    const version = loading;
    drawList();
    try {
      const [recv, sentRows] = await Promise.all([
        recvMore && recvCursor ? fetchPage('received', recvCursor) : [],
        sentMore && sentCursor ? fetchPage('sent', sentCursor) : [],
      ]);
      if (disposed || version !== loading) return;
      const height = threadBody.scrollHeight, top = threadBody.scrollTop;
      if (recvMore) {
        received = received.concat(recv);
        recvMore = recv.length >= PAGE;
        if (recv.length) recvCursor = recv.at(-1).id;
      }
      if (sentMore) {
        sent = sent.concat(sentRows);
        sentMore = sentRows.length >= PAGE;
        if (sentRows.length) sentCursor = sentRows.at(-1).id;
      }
      draw();
      // 위에 이전 메시지가 붙어도 읽던 자리를 지킨다
      if (peer) threadBody.scrollTop = threadBody.scrollHeight - height + top;
    } catch {
      if (!disposed) olderFailed = true;
    } finally {
      older = false;
      if (!disposed) drawList();
    }
  }

  // ── 알림 읽음: 이 상대의 '새 메시지' 알림을 읽은 것으로 표시한다 ──
  async function markReadForPeer(peerKey) {
    const unreadNotes = notifications.filter(item =>
      item.kind === 'message.received' && !item.read_at && item.actor === peerKey);
    if (!unreadNotes.length) return;
    for (const item of unreadNotes) item.read_at = new Date().toISOString();
    unread = unreadByPeer(notifications);
    drawList();
    try {
      for (const item of unreadNotes) {
        const {error} = await client.rpc('mark_notifications_read', {p_id: item.id, p_all: false});
        if (error) throw error;
      }
    } catch {
      if (!disposed) void load({quiet: true}); // 다음 읽기에서 실제 상태를 다시 맞춘다
    }
  }

  // ── 대화 열기·닫기 ──
  function openConversation(nextPeer) {
    if (disposed || busy || !nextPeer) return;
    if (nextPeer !== peer) {
      peer = nextPeer;
      input.value = '';
      pendingRequest = null;
      clearTimeout(successTimer);
      setStatus(sendStatus, '', null);
      autosize();
    }
    draw();
    scrollThreadBottom();
    void markReadForPeer(peer);
  }

  function backToList() {
    if (busy) return;
    peer = null;
    input.value = '';
    pendingRequest = null;
    clearTimeout(successTimer);
    setStatus(sendStatus, '', null);
    draw();
    listScroll.querySelector('.messages-thread-item, .messages-account-item')?.focus({preventScroll: true});
  }

  // ── 보내기 ──
  async function send() {
    if (disposed || busy) return;
    const target = peer, body = input.value;
    if (!target || !canSendTo(recipients, target) || !body.trim()) return;
    // 실패가 응답 유실일 수도 있다. 같은 대상·같은 내용이면 같은 요청 번호를 다시 쓴다.
    if (!pendingRequest || pendingRequest.p_recipient !== target || pendingRequest.p_body !== body) {
      pendingRequest = {p_recipient: target, p_body: body, p_request_id: crypto.randomUUID()};
    }
    busy = true;
    clearTimeout(successTimer);
    setStatus(sendStatus, '보내는 중…', null);
    updateComposer();
    try {
      const {error} = await client.rpc('send_message', pendingRequest);
      if (disposed) return;
      if (error) throw error;
      pendingRequest = null;
      input.value = '';
      autosize();
      setStatus(sendStatus, '보냈어요.', 'ok');
      await load({quiet: true});
      if (disposed) return;
      scrollThreadBottom();
      successTimer = setTimeout(() => {
        if (!disposed && sendStatus.textContent === '보냈어요.') setStatus(sendStatus, '', null);
      }, 4000);
    } catch (error) {
      if (!disposed) setStatus(sendStatus, error?.code === '42501'
        ? '발송 권한과 받는 계정을 확인하세요.'
        : '발송을 확인하지 못했어요. 내용과 수신자를 그대로 두고 다시 보내세요.', 'bad');
    } finally {
      busy = false;
      if (!disposed) updateComposer();
    }
  }

  // ── 동작 ──
  composer.addEventListener('submit', event => { event.preventDefault(); void send(); });
  input.addEventListener('input', () => { autosize(); updateComposer(); });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      void send();
    }
  });

  const onInbox = () => { if (!disposed && !busy) void load({quiet: true}); };
  window.addEventListener('account-inbox-changed', onInbox);

  draw();
  void load();

  // changed: 쓰던 메시지가 있으면 팝업을 닫기 전에 묻는다
  return {element, changed:() => Boolean(input.value.trim()), dispose() {
    disposed = true;
    loading++;
    clearTimeout(successTimer);
    window.removeEventListener('account-inbox-changed', onInbox);
  }};
}
