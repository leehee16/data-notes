import { createRefreshButton } from './design/refresh-button.js';

const bytes = new TextEncoder();
const time = new Intl.DateTimeFormat('ko-KR', {dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Seoul'});
const updatedTime = new Intl.DateTimeFormat('ko-KR', {
  hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23', timeZone:'Asia/Seoul',
});
const historyPageSize = 30;
const dashboardPageSize = 3;
const maxSize = 32 * 1024;
const table = 'clipboard_items';
const sourceLabels = {
  desktop_web: 'PC 브라우저',
  mobile_web: '모바일 브라우저',
};

export function browserDetails(client = navigator) {
  const ua = client.userAgent ?? '';
  const platform = client.userAgentData?.platform || client.platform || '';
  const brands = (client.userAgentData?.brands ?? []).map(entry => entry.brand).join(' ');
  const ipad = /iPad/i.test(ua) || (/Mac/i.test(platform) && client.maxTouchPoints > 1);
  const android = /Android/i.test(ua) || /^Android$/i.test(platform);
  const ios = ipad || /iPhone|iPod/i.test(ua);
  const os = ipad ? 'iPadOS' : ios ? 'iOS' : android ? 'Android'
    : /Win/i.test(platform || ua) ? 'Windows'
    : /Mac/i.test(platform || ua) ? 'macOS'
    : /CrOS|Chrome OS/i.test(ua + ' ' + platform) ? 'ChromeOS'
    : /Linux/i.test(platform || ua) ? 'Linux' : null;
  const browser = /SamsungBrowser\//i.test(ua) ? 'Samsung Internet'
    : /Edg(?:e|A|iOS)?\//i.test(ua) || /Microsoft Edge/i.test(brands) ? 'Edge'
    : /OPR\/|Opera|OPiOS/i.test(ua + ' ' + brands) ? 'Opera'
    : /Firefox\/|FxiOS\//i.test(ua) ? 'Firefox'
    : /Brave/i.test(brands) ? 'Brave'
    : /Chrome\/|CriOS\//i.test(ua) || /Google Chrome/i.test(brands) ? 'Chrome'
    : /Version\/.*Safari\//i.test(ua) ? 'Safari'
    : /Chromium/i.test(ua + ' ' + brands) ? 'Chromium' : null;
  const mobile = ios || android || client.userAgentData?.mobile || /Mobile/i.test(ua);
  return {source:mobile ? 'mobile_web' : 'desktop_web', browser, os};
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

function iconPath(className, d) {
  const ns = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(ns, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('fill', 'none');
  icon.setAttribute('stroke', 'currentColor');
  icon.setAttribute('stroke-width', '2');
  icon.setAttribute('stroke-linecap', 'round');
  icon.setAttribute('stroke-linejoin', 'round');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('class', className);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  icon.append(path);
  return icon;
}

function createRowPreview() {
  const popup = node('div', null, 'clipboard-hover-preview');
  popup.id = 'clipboard-hover-preview';
  popup.setAttribute('role', 'tooltip');
  popup.hidden = true;
  document.body.append(popup);
  let anchor, hovered, focused, dismissed, timer;
  function close() {
    anchor?.removeAttribute('aria-describedby');
    anchor = null;
    popup.hidden = true;
    popup.textContent = '';
  }
  function place() {
    if (!anchor?.isConnected) { close(); return; }
    const r = anchor.getBoundingClientRect();
    const scroller = anchor.closest('.clipboard-scroll').getBoundingClientRect();
    const pad = 8, gap = 6;
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    if (r.bottom <= Math.max(0, scroller.top) || r.top >= Math.min(height, scroller.bottom)) { close(); return; }
    const above = Math.max(0, r.top - pad - gap);
    const below = Math.max(0, height - r.bottom - pad - gap);
    const preferBelow = below >= Math.min(popup.scrollHeight + 2, 180) || below >= above;
    popup.style.maxHeight = Math.max(0, Math.min(320, preferBelow ? below : above)) + 'px';
    popup.style.left = Math.min(Math.max(pad, r.left), width - popup.offsetWidth - pad) + 'px';
    popup.style.top = (preferBelow ? r.bottom + gap : r.top - popup.offsetHeight - gap) + 'px';
  }
  function open(button, value) {
    clearTimeout(timer);
    if (button === dismissed) return;
    if (anchor && anchor !== button) close();
    anchor = button;
    popup.textContent = value;
    popup.hidden = false;
    button.setAttribute('aria-describedby', popup.id);
    place();
  }
  function scheduleClose() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (anchor && !popup.matches(':hover') && anchor !== hovered && anchor !== focused) close();
    }, 150);
  }
  popup.addEventListener('pointerenter', () => clearTimeout(timer));
  popup.addEventListener('pointerleave', scheduleClose);
  function escape(event) {
    if (event.key === 'Escape' && anchor) {
      dismissed = anchor;
      close();
      event.preventDefault();
    }
  }
  document.addEventListener('keydown', escape);
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);
  return {
    bind(button, value) {
      button.addEventListener('pointerenter', event => {
        if (event.pointerType === 'touch') return;
        hovered = button;
        open(button, value);
      });
      button.addEventListener('pointerleave', () => {
        if (hovered === button) hovered = null;
        if (dismissed === button && focused !== button) dismissed = null;
        scheduleClose();
      });
      button.addEventListener('focus', () => {
        if (!button.matches(':focus-visible')) return;
        focused = button;
        open(button, value);
      });
      button.addEventListener('blur', () => {
        if (focused === button) focused = null;
        if (dismissed === button && hovered !== button) dismissed = null;
        scheduleClose();
      });
    },
    reset() {
      clearTimeout(timer);
      hovered = focused = dismissed = null;
      close();
    },
    dispose() {
      this.reset();
      popup.remove();
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    },
  };
}

export function mountClipboard(client, owner, {quick = false, historyUrl = '/data-notes/clipboard/', watchChanges} = {}) {
  const element = node('section', null, 'workspace-section clipboard-card');
  element.id = 'clipboard';
  element.setAttribute('aria-labelledby', 'clipboard-heading');
  const title = node(quick ? 'h1' : 'h2', '클립보드', quick ? 'quota-sr-only' : undefined);
  title.id = 'clipboard-heading';
  const head = node('div', null, 'workspace-section-head');
  const updated = node('span', null, 'clipboard-updated');
  const updatedValue = node('time', '—');
  updated.append('마지막 갱신 ', updatedValue);
  const refreshButton = createRefreshButton('클립보드 새로고침');
  refreshButton.element.addEventListener('click', refresh);
  const form = node('form', null, 'clipboard-form');
  form.setAttribute('aria-label', '클립보드 입력');
  const field = node('textarea', null, 'control clipboard-input');
  field.rows = 1;
  field.placeholder = '붙여넣어 바로 저장';
  field.setAttribute('aria-label', '저장할 텍스트 또는 링크');
  const send = action(null);
  send.classList.add('clipboard-send');
  send.type = 'submit';
  send.disabled = true;
  send.title = '저장';
  send.setAttribute('aria-label', '저장');
  send.append(iconPath('clipboard-send-arrow', 'M12 19V5m-6 6 6-6 6 6'));
  const message = node('span', null, 'clipboard-message');
  message.setAttribute('role', 'status');
  form.append(field, send);
  head.append(title, form);
  if (!quick) head.append(refreshButton.element);

  const list = node('ul', null, 'clipboard-list');
  const listStatus = node('p', '저장한 항목을 불러오는 중입니다.', 'clipboard-list-status');
  listStatus.setAttribute('role', 'status');
  const more = action('더 보기', () => { limit = seen.length + historyPageSize; refresh(); });
  more.hidden = true;
  const copyTitle = node(quick ? 'h2' : 'h3', quick ? '복사 목록' : '최근 항목', 'clipboard-pane-title');
  copyTitle.id = 'clipboard-copy-heading';
  const copyHead = node('div', null, 'clipboard-pane-head');
  const copyActions = node('div', null, 'workspace-actions');
  if (quick) {
    copyActions.append(updated, refreshButton.element);
    copyHead.append(copyTitle, copyActions);
  } else {
    copyTitle.classList.add('quota-sr-only');
    copyHead.append(copyTitle);
  }
  const copyMessage = node('p', null, 'clipboard-copy-message');
  copyMessage.setAttribute('role', 'status');
  const saved = node('section', null, 'clipboard-saved');
  saved.setAttribute('aria-labelledby', copyTitle.id);
  const scroll = node('div', null, 'clipboard-scroll');
  scroll.append(listStatus, copyMessage, list, more);
  saved.append(copyHead);
  if (quick) {
    const search = node('input', null, 'control clipboard-search');
    search.type = 'search';
    search.placeholder = '전체 클립보드 검색';
    search.setAttribute('aria-label', '전체 클립보드 검색');
    search.maxLength = 200;
    search.addEventListener('input', () => {
      const next = search.value.trim();
      if (next === term) return;
      term = next;
      revision++;
      request?.abort();
      limit = historyPageSize;
      more.hidden = true;
      list.replaceChildren();
      seen = [];
      for (const timer of rowTimers.values()) clearTimeout(timer);
      rowTimers.clear();
      copyMessage.removeAttribute('data-error');
      copyMessage.textContent = '';
      listStatus.textContent = '목록을 불러오는 중입니다.';
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { searchTimer = null; refresh(); }, 240);
    });
    saved.append(search);
  }
  saved.append(scroll);
  if (!quick) {
    const all = node('a', '전체 보기', 'clipboard-all');
    all.href = historyUrl;
    saved.append(all);
  }
  element.append(head, message, saved);

  let disposed = false, joined = false, running = false, pending = false;
  let writing = false, limit = quick ? historyPageSize : dashboardPageSize;
  let request, write, channel, seen = [], term = '', revision = 0, searchTimer;
  const rowTimers = new Map();
  const preview = quick ? null : createRowPreview();
  const sameRows = (rows) => rows.length === seen.length && rows.every((row, i) => row.id === seen[i].id);
  function render(rows) {
    const recent = rows.slice(0, limit);
    if (!sameRows(recent)) {
      seen = recent;
      preview?.reset();
      for (const timer of rowTimers.values()) clearTimeout(timer);
      rowTimers.clear();
      copyMessage.textContent = '';
      list.replaceChildren(...recent.map(row => {
        const entry = node('li', null, 'clipboard-row');
        const text = node('span', row.content, 'clipboard-text');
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
              copy.setAttribute('aria-label', '항목 복사');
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
        copy.setAttribute('aria-label', '항목 복사');
        const feedback = node('span', null, 'clipboard-copy-feedback');
        feedback.setAttribute('aria-hidden', 'true');
        if (quick) feedback.append(node('span', '복사', 'clipboard-copy-label'));
        feedback.append(iconPath('clipboard-copy-check', 'm20 6-11 11-5-5'));
        const body = node('span', null, 'clipboard-row-body');
        const meta = node('span', null, 'clipboard-row-meta');
        meta.append(stamp);
        const source = [row.browser, row.os].filter(Boolean).join(' · ') ||
          (row.source && Object.hasOwn(sourceLabels, row.source) ? sourceLabels[row.source] : '');
        if (source || !quick) meta.append(node('span', source || '—', 'clipboard-source'));
        body.append(text, meta);
        copy.setAttribute('aria-label', '항목 복사');
        copy.append(body, feedback);
        preview?.bind(copy, row.content);
        entry.append(copy);
        return entry;
      }));
    }
    listStatus.textContent = recent.length ? '' : term ? '검색 결과가 없습니다.' : '아직 저장한 항목이 없습니다.';
    more.hidden = !quick || rows.length <= limit;
  }

  async function refresh() {
    if (disposed || searchTimer) return;
    if (running) { pending = true; return; }
    running = true;
    more.disabled = true;
    refreshButton.setBusy(true);
    do {
      pending = false;
      const current = revision;
      const controller = request = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const rows = [];
        const wanted = limit + 1;
        // Escape PostgreSQL regex operators so punctuation is searched literally.
        const pattern = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        while (rows.length < wanted) {
          const offset = rows.length;
          const count = Math.min(wanted - offset, 300);
          let query = client.from(table).select('id,content,created_at,source,browser,os')
            .eq('user_id', owner).order('created_at', {ascending:false}).order('id', {ascending:false});
          if (pattern) query = query.filter('content', 'imatch', pattern);
          const {data, error} = await query.range(offset, offset + count - 1).abortSignal(controller.signal);
          if (error) throw error;
          if (disposed || current !== revision) break;
          rows.push(...(data ?? []));
          if ((data?.length ?? 0) < count) break;
        }
        if (!disposed && current === revision) {
          render(rows);
          const now = new Date();
          updatedValue.dateTime = now.toISOString();
          updatedValue.textContent = updatedTime.format(now);
          updatedValue.title = time.format(now) + ' KST';
        }
      } catch {
        if (!disposed && current === revision) listStatus.textContent = '목록을 불러오지 못했습니다.';
      } finally {
        clearTimeout(timeout);
      }
    } while (pending && !disposed && !searchTimer);
    running = false;
    if (!disposed) {
      more.disabled = false;
      refreshButton.setBusy(false);
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (disposed || writing) return;
    const content = field.value;
    if (!content.trim()) return;
    if (bytes.encode(content).length > maxSize) {
      message.dataset.kind = 'error';
      message.textContent = '한 번에 32KB까지 저장할 수 있습니다.'; return;
    }
    writing = true;
    send.disabled = true;
    message.textContent = '저장 중';
    message.dataset.kind = 'pending';
    write = new AbortController();
    try {
      const {error} = await client.from(table).insert({content, ...browserDetails()}).abortSignal(write.signal);
      if (error) throw error;
      if (!disposed) {
        if (field.value === content) field.value = '';
        message.dataset.kind = 'success';
        message.textContent = field.value ? '저장했습니다. 남은 입력은 Enter로 저장하세요.' : '저장했습니다.';
        refresh();
      }
    } catch {
      if (!disposed) {
        message.dataset.kind = 'error';
        message.textContent = '저장하지 못했습니다. Enter로 다시 시도하세요.';
      }
    } finally {
      writing = false;
      syncSend();
    }
  });
  function syncSend() { send.disabled = writing || !field.value.trim(); }
  field.addEventListener('input', syncSend);
  field.addEventListener('paste', event => {
    const pasted = event.clipboardData?.getData('text/plain');
    if (!pasted) return;
    event.preventDefault();
    field.setRangeText(pasted, field.selectionStart, field.selectionEnd, 'end');
    syncSend();
    if (!writing) form.requestSubmit();
  });
  field.addEventListener('keydown', event => {
    if (!event.isComposing && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  function resume() { if (document.visibilityState === 'visible') refresh(); }
  let stopWatching;
  function connectionChanged(state) {
    if (disposed) return;
    joined = state === 'SUBSCRIBED';
    if (joined) refresh();
  }
  function connect() {
    try {
      if (watchChanges) stopWatching = watchChanges(refresh, connectionChanged);
      else {
        channel = client.channel('clipboard:' + owner, {config:{private:true}});
        channel.on('broadcast', {event:'changed'}, refresh).subscribe(connectionChanged);
      }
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
    preview?.dispose();
    request?.abort();
    write?.abort();
    clearTimeout(searchTimer);
    clearInterval(timer);
    for (const timeout of rowTimers.values()) clearTimeout(timeout);
    rowTimers.clear();
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', resume);
    window.removeEventListener('focus', resume);
    stopWatching?.();
    if (channel) void client.removeChannel(channel).catch(() => {});
  }};
}
