import { createRefreshButton } from './design/refresh-button.js';

const bytes = new TextEncoder();
const time = new Intl.DateTimeFormat('ko-KR', {dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Seoul'});
const pageSize = 20;
const maxSize = 32 * 1024;
const table = 'clipboard_items';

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

export function mountClipboard(client, owner, {quick = false} = {}) {
  const element = node('section', null, 'workspace-section clipboard-card');
  element.id = 'clipboard';
  element.setAttribute('aria-labelledby', 'clipboard-heading');
  const title = node(quick ? 'h1' : 'h2', '클립보드');
  title.id = 'clipboard-heading';
  const head = node('div', null, 'workspace-section-head');
  const connection = node('span', '연결 중', 'clipboard-connection');
  const refreshButton = createRefreshButton('클립보드 새로고침');
  refreshButton.element.addEventListener('click', refresh);
  const headActions = node('div', null, 'workspace-actions');
  headActions.append(connection, refreshButton.element);
  head.append(title, headActions);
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
  form.append(field, toolbar);

  const list = node('ul', null, 'clipboard-list');
  const listStatus = node('p', '저장한 항목을 불러오는 중입니다.', 'clipboard-list-status');
  listStatus.setAttribute('role', 'status');
  const more = action('더 보기', () => { limit += pageSize; refresh(); });
  more.hidden = true;
  element.append(head, form, listStatus, list, more);

  let disposed = false, joined = false, running = false, pending = false;
  let writing = false, limit = pageSize, request, write, channel, seen = [];
  const sameRows = (rows) => rows.length === seen.length && rows.every((row, i) => row.id === seen[i].id);
  function render(rows) {
    const recent = rows.slice(0, limit);
    if (!sameRows(recent)) {
      seen = recent;
      list.replaceChildren(...recent.map(row => {
        const entry = node('li', null, 'clipboard-row');
        const text = node('p', row.content, 'clipboard-text');
        const stamp = node('time', time.format(new Date(row.created_at)), 'clipboard-date');
        stamp.dateTime = row.created_at;
        const copy = action('복사', async () => {
          try {
            await navigator.clipboard.writeText(row.content);
            if (!disposed) message.textContent = '복사했습니다.';
          } catch {
            if (!disposed) message.textContent = '자동 복사에 실패했습니다. 텍스트를 선택해 복사해 주세요.';
          }
        });
        const body = node('div');
        body.append(text, stamp);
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
        const {data, error} = await client.from(table).select('id,content,created_at')
          .eq('user_id', owner).order('created_at', {ascending:false}).order('id', {ascending:false})
          .limit(limit + 1).abortSignal(request.signal);
        if (error) throw error;
        if (!disposed) render(data ?? []);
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
      const {error} = await client.from(table).insert({content}).abortSignal(write.signal);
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
        connection.textContent = joined ? '실시간' : '다시 연결 중';
        connection.toggleAttribute('data-live', joined);
        if (joined) refresh();
      });
    } catch {
      connection.textContent = '다시 연결 중';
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
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', resume);
    window.removeEventListener('focus', resume);
    if (channel) void client.removeChannel(channel).catch(() => {});
  }};
}
