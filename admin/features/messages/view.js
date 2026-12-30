// 메시지함: 알림센터에서 분리한 직접 메시지(DM) 화면.
// 왼쪽은 상대별 대화 목록(마지막 메시지 새것부터), 오른쪽은 고른 상대의 스레드와 입력창이다.
// 받은 상자·보낸 상자를 각각 list_messages로 읽어 상대별 스레드로 묶는다(새 DB 함수 없음).
// 주소의 ?peer=<계정>으로 고른 대화를 열고, 알림센터의 '메시지 열기'가 이 주소로 온다.
import {button, el, page, pageHead} from '../../design/ui.js';
import {swapStep} from '../../back.js';
import {
  buildThreads, canSendTo, clockTime, dayKey, dayLabel, peerFromSearch, peerUrl,
  recipientName, shortWhen, threadFor, threadPreview, unreadByPeer,
} from './threads.js';

const PAGE = 100; // list_messages가 한 번에 주는 최대 줄 수
const MAX_LENGTH = 4000;

export function mountMessages({client}) {
  const element = page({className: 'messages-page'});
  const head = pageHead('메시지', {onRefresh: () => void load()});
  element.append(head.element);

  const shell = el('div', null, 'messages-shell');

  // ── 왼쪽: 대화 목록 ──
  const listPane = el('aside', null, 'messages-list');
  listPane.setAttribute('aria-label', '대화 목록');
  const listHead = el('div', null, 'messages-list-head');
  const listTitle = el('h2', '메시지', 'messages-list-title');
  const newButton = button('새 메시지', {small: true, className: 'messages-new', onClick: () => toggleNew()});
  newButton.setAttribute('aria-expanded', 'false');
  listHead.append(listTitle, newButton);

  const newForm = el('form', null, 'messages-new-form');
  newForm.hidden = true;
  const newField = el('label', null, 'ui-field');
  const recipient = el('select', null, 'control messages-recipient');
  recipient.setAttribute('aria-label', '받는 계정');
  newField.append(el('span', '받는 계정'), recipient);
  const newActions = el('div', null, 'messages-new-actions');
  const startButton = button('대화 시작', {primary: true, small: true, submit: true});
  const cancelButton = button('취소', {small: true, onClick: () => closeNew(true)});
  newActions.append(startButton, cancelButton);
  newForm.append(newField, newActions);

  const listStatus = el('p', '불러오는 중…', 'ui-status messages-list-status');
  listStatus.setAttribute('role', 'status');
  const retryButton = button('다시 시도', {small: true, className: 'messages-retry', onClick: () => void load()});
  const listState = el('div', null, 'messages-list-state');
  listState.append(listStatus, retryButton);
  const threadList = el('ul', null, 'messages-threads');
  const listMore = el('div', null, 'messages-list-more');
  const moreButton = button('이전 메시지 더 보기', {small: true, onClick: () => void loadOlder()});
  listMore.append(moreButton);
  listMore.hidden = true;
  listPane.append(listHead, newForm, listState, threadList, listMore);

  // ── 오른쪽: 대화 스레드 ──
  const threadPane = el('section', null, 'messages-thread');
  threadPane.setAttribute('aria-label', '대화');
  const threadHead = el('header', null, 'messages-thread-head');
  const backButton = button('‹', {small: true, className: 'messages-back', onClick: () => backToList()});
  backButton.setAttribute('aria-label', '대화 목록으로');
  const peerBox = el('div', null, 'messages-peer');
  const peerName = el('strong', null, 'messages-peer-name');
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

  let received = [], sent = [], recipients = [], notifications = [], threads = [], unread = new Map();
  let peer = peerFromSearch(location.search);
  let loaded = false, loadFailed = false, olderFailed = false, loading = 0, older = false, busy = false, disposed = false;
  let recvMore = false, sentMore = false, recvCursor = null, sentCursor = null;
  let pendingRequest = null, successTimer;

  // ── 그리기 ──
  const handleOf = key => key ? '@' + key : '';

  function setStatus(node, text, tone) {
    node.textContent = text;
    if (tone) node.dataset.tone = tone; else delete node.dataset.tone;
  }

  function threadRow(thread) {
    const item = el('li');
    const node = el('button', null, 'messages-thread-item');
    node.type = 'button';
    node.dataset.peer = thread.peer;
    if (thread.peer === peer) node.setAttribute('aria-current', 'true');
    const name = recipientName(recipients, thread.peer);
    const avatar = el('span', Array.from(name)[0] ?? '?', 'messages-avatar');
    avatar.setAttribute('aria-hidden', 'true');
    const text = el('span', null, 'messages-thread-text');
    const top = el('span', null, 'messages-thread-top');
    const when = el('time', shortWhen(thread.lastAt), 'messages-thread-time');
    when.dateTime = thread.lastAt;
    top.append(el('strong', name, 'messages-thread-name'), el('span', handleOf(thread.peer), 'messages-handle'), when);
    const bottom = el('span', null, 'messages-thread-bottom');
    const count = unread.get(thread.peer) ?? 0;
    if (count) {
      const badge = el('span', count > 99 ? '99+' : String(count), 'messages-unread');
      badge.setAttribute('aria-label', '안 읽은 메시지 ' + count + '개');
      bottom.append(badge);
    }
    bottom.append(el('span', threadPreview(thread), 'messages-thread-preview'));
    text.append(top, bottom);
    node.append(avatar, text);
    node.addEventListener('click', () => openConversation(thread.peer));
    item.append(node);
    return item;
  }

  function drawList() {
    const active = document.activeElement;
    const focusedPeer = threadList.contains(active) ? active.dataset.peer : null;
    if (!loaded) {
      setStatus(listStatus, loadFailed ? '메시지를 불러오지 못했어요.' : '불러오는 중…', loadFailed ? 'bad' : null);
      listStatus.hidden = false;
      retryButton.hidden = !loadFailed;
      listState.hidden = false;
    } else {
      const bad = loadFailed || olderFailed;
      const note = loadFailed ? '새로 불러오지 못했어요. 새로고침을 눌러 주세요.'
        : olderFailed ? '이전 메시지를 불러오지 못했어요. 다시 눌러 주세요.'
        : threads.length ? '' : '대화가 없어요. 새 메시지로 대화를 시작해 보세요.';
      setStatus(listStatus, note, bad ? 'bad' : null);
      listStatus.hidden = !note;
      retryButton.hidden = true;
      listState.hidden = !note;
    }
    threadList.replaceChildren(...threads.map(threadRow));
    listMore.hidden = !(recvMore || sentMore);
    moreButton.disabled = older;
    if (focusedPeer) [...threadList.querySelectorAll('.messages-thread-item')]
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
        : threads.length ? '왼쪽에서 대화를 선택하세요.'
        : '아직 대화가 없어요. 새 메시지로 대화를 시작해 보세요.';
      return;
    }
    threadHead.hidden = threadBody.hidden = false;
    compose.hidden = false;
    placeholder.hidden = true;
    const name = recipientName(recipients, peer);
    peerName.textContent = name;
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

  function fillRecipients() {
    const chosen = recipient.value;
    recipient.replaceChildren(
      new Option(recipients.length ? '받는 계정 선택' : '보낼 수 있는 계정이 없어요', ''),
      ...recipients.map(person => new Option(person.name + ' (' + person.key + ')', person.key)),
    );
    recipient.value = recipients.some(person => person.key === chosen) ? chosen : '';
    recipient.disabled = recipients.length === 0;
    startButton.disabled = !recipient.value;
  }

  async function load({quiet = false} = {}) {
    const version = ++loading;
    if (!quiet) head.setBusy(true);
    if (!loaded && !quiet) { loadFailed = false; drawList(); }
    try {
      const [people, recv, sentRows, notes] = await Promise.all([
        readRecipients(), fetchPage('received', null), fetchPage('sent', null), readNotifications(),
      ]);
      if (disposed || version !== loading) return;
      recipients = people;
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
      fillRecipients();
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
      if (!disposed && version === loading && !quiet) head.setBusy(false);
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

  // ── 새 메시지 ──
  function toggleNew() {
    if (newForm.hidden) openNew(); else closeNew();
  }
  function openNew() {
    fillRecipients();
    newForm.hidden = false;
    newButton.setAttribute('aria-expanded', 'true');
    recipient.focus();
  }
  function closeNew(refocus = false) {
    newForm.hidden = true;
    newButton.setAttribute('aria-expanded', 'false');
    recipient.value = '';
    if (refocus) newButton.focus({preventScroll: true});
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
    closeNew();
    swapStep(peerUrl(location.pathname, peer));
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
    swapStep(peerUrl(location.pathname, null));
    draw();
    threadList.querySelector('.messages-thread-item')?.focus({preventScroll: true});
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
  newForm.addEventListener('submit', event => {
    event.preventDefault();
    if (recipient.value) openConversation(recipient.value);
  });
  recipient.addEventListener('change', () => { startButton.disabled = !recipient.value; });
  element.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !newForm.hidden) closeNew(true);
  });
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

  return {element, dispose() {
    disposed = true;
    loading++;
    clearTimeout(successTimer);
    window.removeEventListener('account-inbox-changed', onInbox);
  }};
}
