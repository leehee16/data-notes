import { createRefreshButton } from './design/refresh-button.js';

const bytes = new TextEncoder();
const time = new Intl.DateTimeFormat('ko-KR', {dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Seoul'});
const updatedTime = new Intl.DateTimeFormat('ko-KR', {
  hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23', timeZone:'Asia/Seoul',
});
const pageSize = 20;
const maxSize = 32 * 1024;
const table = 'clipboard_items';
const sourceLabels = {
  desktop_web: 'PC 브라우저',
  mobile_web: '모바일 브라우저',
};

function browserSource(browser = navigator) {
  const ua = browser.userAgent ?? '';
  const platform = browser.userAgentData?.platform ?? browser.platform ?? '';
  const mobile = browser.userAgentData?.mobile ||
    /Android|iPhone|iPod|iPad|Mobile/i.test(ua) ||
    (/Mac/i.test(platform) && browser.maxTouchPoints > 1);
  return mobile ? 'mobile_web' : 'desktop_web';
}

function node(tag, text, className) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function action(label, onClick, primary = false) {
  const button = node('button', label, primary ? 'button button-primary' : 'button');
  button.type = 'button';
  if (onClick) button.addEventListener('click', onClick);
  return button;
}

function checkIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(ns, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('fill', 'none');
  icon.setAttribute('stroke', 'currentColor');
  icon.setAttribute('stroke-width', '2');
  icon.setAttribute('stroke-linecap', 'round');
  icon.setAttribute('stroke-linejoin', 'round');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('class', 'clipboard-copy-check');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'm20 6-11 11-5-5');
  icon.append(path);
  return icon;
}

export function mountClipboard(client, owner, {quick = false} = {}) {
  const element = node('section', null, 'workspace-section clipboard-card');
  element.id = 'clipboard';
  element.setAttribute('aria-labelledby', 'clipboard-heading');
  const title = node(quick ? 'h1' : 'h2', '클립보드');
  title.id = 'clipboard-heading';
  const head = node('div', null, 'workspace-section-head');
  const updated = node('span', null, 'clipboard-updated');
  const updatedValue = node('time', '—');
  updated.append('마지막 갱신 ', updatedValue);
  const refreshButton = createRefreshButton('클립보드 새로고침');
  refreshButton.element.addEventListener('click', refresh);
  head.append(title);
  const form = node('form', null, 'clipboard-form');
  const field = node('textarea', null, 'control clipboard-input');
  field.rows = 3;
  field.placeholder = '텍스트 또는 링크 붙여넣기';
  field.setAttribute('aria-label', '저장할 텍스트 또는 링크');
  const send = action('저장', null, true);
  send.type = 'submit';
  const toolbar = node('div', null, 'clipboard-actions');
  const message = node('span', null, 'clipboard-message');
  message.setAttribute('role', 'status');
  toolbar.append(send, message);
  const inputTitle = node(quick ? 'h2' : 'h3', '입력', 'clipboard-pane-title');
  inputTitle.id = 'clipboard-input-heading';
  form.setAttribute('aria-labelledby', inputTitle.id);
  form.append(inputTitle, field, toolbar);

  const list = node('ul', null, 'clipboard-list');
  const listStatus = node('p', '저장한 항목을 불러오는 중입니다.', 'clipboard-list-status');
  listStatus.setAttribute('role', 'status');
  const more = action('더 보기', () => { limit += pageSize; refresh(); });
  more.hidden = true;
  const copyTitle = node(quick ? 'h2' : 'h3', '복사 목록', 'clipboard-pane-title');
  copyTitle.id = 'clipboard-copy-heading';
  const copyHead = node('div', null, 'clipboard-pane-head');
  const copyActions = node('div', null, 'workspace-actions');
  copyActions.append(updated, refreshButton.element);
  copyHead.append(copyTitle, copyActions);
  const copyMessage = node('p', null, 'clipboard-copy-message');
  copyMessage.setAttribute('role', 'status');
  const saved = node('section', null, 'clipboard-saved');
  saved.setAttribute('aria-labelledby', copyTitle.id);
  saved.append(copyHead, listStatus, copyMessage, list, more);
  const panes = node('div', null, 'clipboard-panes');
  panes.append(form, saved);
  element.append(head, panes);

  let disposed = false, joined = false, running = false, pending = false;
  let writing = false, limit = pageSize, request, write, channel, seen = [];
  const rowTimers = new Map();
  const sameRows = (rows) => rows.length === seen.length && rows.every((row, i) => row.id === seen[i].id);
  function render(rows) {
    const recent = rows.slice(0, limit);
    if (!sameRows(recent)) {
      seen = recent;
      for (const timer of rowTimers.values()) clearTimeout(timer);
      rowTimers.clear();
      copyMessage.textContent = '';
      list.replaceChildren(...recent.map(row => {
        const entry = node('li', null, 'clipboard-row');
        const text = node('p', row.content, 'clipboard-text');
        const stamp = node('time', time.format(new Date(row.created_at)), 'clipboard-date');
        stamp.dateTime = row.created_at;
        const copy = action(null, async () => {
          if (copy.hasAttribute('data-copy-pending')) return;
          copy.setAttribute('data-copy-pending', '');
          try {
            await navigator.clipboard.writeText(row.content);
            if (disposed || !copy.isConnected) return;
            clearTimeout(rowTimers.get(copy));
            copy.setAttribute('data-copied', '');
            copy.setAttribute('aria-label', '복사 완료');
            copyMessage.removeAttribute('data-error');
            copyMessage.textContent = '복사했습니다.';
            rowTimers.set(copy, setTimeout(() => {
              copy.removeAttribute('data-copied');
              copy.setAttribute('aria-label', '복사');
              rowTimers.delete(copy);
              if (!rowTimers.size && !copyMessage.hasAttribute('data-error')) copyMessage.textContent = '';
            }, 1500));
          } catch {
            if (!disposed && copy.isConnected) {
              copyMessage.setAttribute('data-error', '');
              copyMessage.textContent = '복사하지 못했습니다. 텍스트를 선택해 복사해 주세요.';
            }
          } finally {
            copy.removeAttribute('data-copy-pending');
          }
        });
        copy.classList.add('clipboard-copy');
        copy.setAttribute('aria-label', '복사');
        copy.append(node('span', '복사', 'clipboard-copy-label'), checkIcon());
        const body = node('div');
        const meta = node('div', null, 'clipboard-row-meta');
        meta.append(stamp);
        if (row.source && Object.hasOwn(sourceLabels, row.source)) {
          meta.append(node('span', sourceLabels[row.source], 'clipboard-source'));
        }
        body.append(text, meta);
        entry.append(body, copy);
        return entry;
      }));
    }
    listStatus.textContent = recent.length ? '' : '아직 저장한 항목이 없습니다.';
    more.hidden = rows.length <= limit;
  }

  async function refresh() {
    if (disposed) return;
    if (running) { pending = true; return; }
    running = true;
    refreshButton.setBusy(true);
    do {
      pending = false;
      request = new AbortController();
      const timeout = setTimeout(() => request.abort(), 10000);
      try {
        const {data, error} = await client.from(table).select('id,content,created_at,source')
          .eq('user_id', owner).order('created_at', {ascending:false}).order('id', {ascending:false})
          .limit(limit + 1).abortSignal(request.signal);
        if (error) throw error;
        if (!disposed) {
          render(data ?? []);
          const now = new Date();
          updatedValue.dateTime = now.toISOString();
          updatedValue.textContent = updatedTime.format(now);
          updatedValue.title = time.format(now) + ' KST';
        }
      } catch {
        if (!disposed) listStatus.textContent = '목록을 불러오지 못했습니다.';
      } finally {
        clearTimeout(timeout);
      }
    } while (pending && !disposed);
    running = false;
    if (!disposed) refreshButton.setBusy(false);
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (disposed || writing) return;
    const content = field.value;
    if (!content.trim()) { message.textContent = '텍스트나 링크를 붙여넣어 주세요.'; return; }
    if (bytes.encode(content).length > maxSize) { message.textContent = '한 번에 32KB까지 저장할 수 있습니다.'; return; }
    writing = true;
    send.disabled = true;
    message.textContent = '저장 중';
    write = new AbortController();
    try {
      const {error} = await client.from(table).insert({content, source:browserSource()}).abortSignal(write.signal);
      if (error) throw error;
      if (!disposed) {
        if (field.value === content) field.value = '';
        message.textContent = '저장했습니다.';
        refresh();
      }
    } catch {
      if (!disposed) message.textContent = '저장을 확인하지 못했습니다. 입력은 그대로 남겨두었습니다.';
    } finally {
      writing = false;
      send.disabled = false;
    }
  });
  field.addEventListener('keydown', (event) => {
    if (!event.isComposing && event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  function resume() { if (document.visibilityState === 'visible') refresh(); }
  function connect() {
    try {
      channel = client.channel('clipboard:' + owner, {config:{private:true}});
      channel.on('broadcast', {event:'changed'}, refresh).subscribe(state => {
        if (disposed) return;
        joined = state === 'SUBSCRIBED';
        if (joined) refresh();
      });
    } catch {
      joined = false;
    }
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  window.addEventListener('focus', resume);
  const timer = setInterval(() => { if (!joined) resume(); }, 15000);
  refresh();
  connect();

  return {element, dispose() {
    disposed = true;
    request?.abort();
    write?.abort();
    clearInterval(timer);
    for (const timeout of rowTimers.values()) clearTimeout(timeout);
    rowTimers.clear();
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', resume);
    window.removeEventListener('focus', resume);
    if (channel) void client.removeChannel(channel).catch(() => {});
  }};
}
