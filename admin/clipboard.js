import { createListPager, listPageSize, revealPageTop } from './design/list-pager.js';
import { createRefreshButton } from './design/refresh-button.js';

const bytes = new TextEncoder();
const time = new Intl.DateTimeFormat('ko-KR', {dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Seoul'});
const updatedTime = new Intl.DateTimeFormat('ko-KR', {
  hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23', timeZone:'Asia/Seoul',
});
const dashboardPageSize = 3;
const savedCardLimit = 3;
const archiveColumns = 'id,content,created_at,archived_at,source,browser,os,kind';
const maxSize = 32 * 1024;
const table = 'clipboard_items';
const itemColumns = 'id,content,created_at,source,browser,os';
const itemCrudColumns = itemColumns + ',updated_at,deleted_at';
const archiveTable = 'clipboard_archive';
const archiveKinds = {link:'링크', long_text:'긴 글', text:'텍스트'};
const aiLabels = {pending:'AI 정리 대기', processing:'AI 정리 중',
  complete:'AI 정리 완료', failed:'AI 정리 실패 · 원문은 보관됨'};
const archiveGlyphs = {plus:'M12 5v14M5 12h14',check:'m5 12 4 4 10-10',
  ring:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',cross:'m6 6 12 12M18 6 6 18'};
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
  let anchor, focused, dismissed, pointer;
  function close() {
    anchor?.removeAttribute('aria-describedby');
    anchor = null;
    pointer = null;
    popup.hidden = true;
    popup.textContent = '';
  }
  function place() {
    if (!anchor?.isConnected) { close(); return; }
    const r = anchor.getBoundingClientRect();
    const scroller = anchor.closest('.clipboard-scroll').getBoundingClientRect();
    const pad = 8, gap = 14;
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    if (r.bottom <= Math.max(0, scroller.top) || r.top >= Math.min(height, scroller.bottom)) { close(); return; }
    const aboveY = pointer?.y ?? r.top;
    const belowY = pointer?.y ?? r.bottom;
    const above = aboveY - pad - gap;
    const below = height - belowY - pad - gap;
    const useAbove = above >= Math.min(popup.scrollHeight + 2, 150) || above >= below;
    popup.style.maxHeight = Math.max(0, Math.min(320, useAbove ? above : below)) + 'px';
    const x = pointer ? pointer.x - popup.offsetWidth / 2 : r.left;
    popup.style.left = Math.max(pad, Math.min(x, width - popup.offsetWidth - pad)) + 'px';
    popup.style.top = (useAbove ? aboveY - gap - popup.offsetHeight : belowY + gap) + 'px';
  }
  function open(button, value, event) {
    if (button === dismissed) return;
    if (anchor !== button) {
      close();
      anchor = button;
      popup.textContent = value;
      popup.hidden = false;
      button.setAttribute('aria-describedby', popup.id);
    }
    pointer = event ? {x:event.clientX, y:event.clientY} : null;
    place();
  }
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
      function follow(event) {
        if (event.pointerType !== 'touch') open(button, value, event);
      }
      button.addEventListener('pointerenter', follow);
      button.addEventListener('pointermove', follow);
      button.addEventListener('pointerleave', () => {
        if (dismissed === button && focused !== button) dismissed = null;
        if (anchor === button) {
          if (focused === button) open(button, value);
          else close();
        }
      });
      button.addEventListener('focus', () => {
        if (!button.matches(':focus-visible')) return;
        focused = button;
        open(button, value);
      });
      button.addEventListener('blur', () => {
        if (focused === button) focused = null;
        if (dismissed === button) dismissed = null;
        if (anchor === button && !pointer) close();
      });
    },
    reset() {
      focused = dismissed = null;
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
  refreshButton.element.addEventListener('click', () => refresh(true));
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
  const pager = quick ? createListPager(list, '클립보드 목록 페이지', direction => {
    if (disposed || running) return;
    revealOnRender = pager.element.contains(document.activeElement) ? 'button' : 'swipe';
    page += direction;
    void refresh();
  }) : null;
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
  scroll.append(listStatus, copyMessage, list);
  if (pager) scroll.append(pager.element);
  saved.append(copyHead);
  let mode = 'all', savedCards, savedCardsStatus, savedCardsList, openArchive, trashTab;
  let crudAvailable = null;
  let shownCards = [];
  const detail = quick ? node('dialog', null, 'clipboard-detail') : null;
  let detailText, detailTitle, detailResult, detailRequest, detailActions, detailStatus, openRow, mutation;
  if (quick) {
    detailTitle = node('h2', '클립보드 원문');
    detailTitle.id = 'clipboard-detail-heading';
    detail.setAttribute('aria-labelledby', detailTitle.id);
    detailText = node('pre');
    detailResult = node('section', null, 'clipboard-ai-result');
    detailResult.hidden = true;
    detailActions = node('div', null, 'clipboard-detail-actions');
    detailStatus = node('p', null, 'clipboard-detail-status');
    detailStatus.setAttribute('role', 'status');
    detail.append(detailTitle, action('닫기', () => { if (!mutation) detail.close(); }), detailResult,
      detailText, detailActions, detailStatus);
    detail.addEventListener('cancel', event => { if (mutation) event.preventDefault(); });
    detail.addEventListener('close', () => {
      detailRequest?.abort();
      openRow = null;
      detailText.textContent = '';
      detailResult.replaceChildren();
      detailResult.hidden = true;
      detailActions.replaceChildren();
      detailStatus.textContent = '';
      detailStatus.removeAttribute('data-error');
    });
    const views = node('div', null, 'clipboard-views');
    views.setAttribute('role', 'group');
    views.setAttribute('aria-label', '클립보드 보기');
    const allTab = action('전체', () => changeView('all'));
    const archiveTab = action('보관함', () => changeView('archive'));
    trashTab = action('휴지통', () => changeView('trash'));
    trashTab.hidden = true;
    allTab.setAttribute('aria-pressed', 'true');
    archiveTab.setAttribute('aria-pressed', 'false');
    trashTab.setAttribute('aria-pressed', 'false');
    views.append(allTab, archiveTab, trashTab);
    saved.append(views);
    const search = node('input', null, 'control clipboard-search');
    search.type = 'search';
    search.placeholder = '전체 클립보드 검색';
    search.setAttribute('aria-label', '전체 클립보드 검색');
    search.maxLength = 200;
    search.addEventListener('input', () => {
      const next = search.value.trim();
      if (next === term) return;
      term = next;
      resetList();
      searchTimer = setTimeout(() => { searchTimer = null; refresh(); }, 240);
    });
    function changeView(next) {
      if (mode === next) return;
      mode = next;
      allTab.setAttribute('aria-pressed', String(next === 'all'));
      archiveTab.setAttribute('aria-pressed', String(next === 'archive'));
      trashTab.setAttribute('aria-pressed', String(next === 'trash'));
      search.placeholder = next === 'archive' ? '보관함 검색' : next === 'trash' ? '휴지통 검색' : '전체 클립보드 검색';
      search.setAttribute('aria-label', search.placeholder);
      resetList();
      refresh();
    }
    saved.append(search);
    savedCards = node('section', null, 'clipboard-saved-cards');
    const savedTitle = node('h3', '보관한 항목', 'clipboard-pane-title');
    savedTitle.id = 'clipboard-saved-cards-heading';
    savedCards.setAttribute('aria-labelledby', savedTitle.id);
    const savedCardsHead = node('div', null, 'clipboard-pane-head');
    openArchive = action('보관함 전체 보기', () => {
      changeView('archive');
      search.focus({preventScroll:true});
    });
    savedCardsHead.append(savedTitle, openArchive);
    savedCardsStatus = node('p', '보관한 항목을 불러오는 중입니다.', 'clipboard-list-status');
    savedCardsStatus.setAttribute('role', 'status');
    savedCardsList = node('ul', null, 'clipboard-saved-grid');
    openArchive.hidden = true;
    savedCards.append(savedCardsHead, savedCardsStatus, savedCardsList);
    saved.append(savedCards);
  }
  saved.append(scroll);
  if (!quick) {
    const all = node('a', '전체 보기', 'clipboard-all');
    all.href = historyUrl;
    saved.append(all);
  }
  element.append(head, message, saved);
  if (detail) element.append(detail);

  let disposed = false, running = false, pending = false;
  let writing = false, page = 0, shownPage = 0, revealOnRender;
  const limit = quick ? listPageSize : dashboardPageSize;
  let request, write, channel, seen = [], term = '', revision = 0, searchTimer;
  const rowTimers = new Map();
  const preview = createRowPreview();
  const archiveStates = new Map();
  const saving = new Set();
  const archiveRequests = new Set();
  function resetList() {
    if (savedCards) savedCards.hidden = mode !== 'all' || Boolean(term);
    revision++;
    request?.abort();
    clearTimeout(searchTimer);
    searchTimer = null;
    page = shownPage = 0;
    revealOnRender = null;
    pager?.update(0, false);
    list.replaceChildren();
    preview.reset();
    seen = [];
    for (const timer of rowTimers.values()) clearTimeout(timer);
    rowTimers.clear();
    copyMessage.removeAttribute('data-error');
    copyMessage.textContent = '';
    listStatus.textContent = '목록을 불러오는 중입니다.';
  }
  const sameRows = (rows) => rows.length === seen.length && rows.every((row, i) =>
    row.id === seen[i].id && row.archived === seen[i].archived && row.ai_state === seen[i].ai_state &&
    row.content === seen[i].content && row.updated_at === seen[i].updated_at && row.deleted_at === seen[i].deleted_at);
  function setArchiveButton(button, state) {
    const saved = state !== 'available' && state !== 'saving';
    const label = aiLabels[state] || (saved ? '원문 보관 완료' :
      state === 'saving' ? '보관 중' : '보관함에 저장');
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-disabled', String(state !== 'available'));
    button.dataset.state = state;
    button.dataset.glyph = state === 'complete' ? 'ring' : state === 'failed' ? 'cross' : saved ? 'check' : 'plus';
    if (!button.firstChild) {
      for (const [glyph,path] of Object.entries(archiveGlyphs)) {
        button.append(iconPath('clipboard-archive-icon clipboard-glyph-' + glyph, path));
      }
    }
  }
  function appendResult(container, entry) {
    const {output, completed_at} = entry;
    if (completed_at && !Number.isNaN(Date.parse(completed_at))) {
      const stamp = node('time', time.format(new Date(completed_at)), 'clipboard-ai-label');
      stamp.dateTime = completed_at;
      container.append(stamp);
    }
    if (typeof output.title === 'string' && output.title) container.append(node('h3', output.title));
    if (typeof output.summary === 'string' && output.summary) container.append(node('p', output.summary));
    const tags = Array.isArray(output.tags) ? output.tags.filter(tag => typeof tag === 'string').slice(0,12) : [];
    if (tags.length) container.append(node('p', tags.map(tag => '#' + tag).join(' '), 'clipboard-ai-label'));
  }
  async function showDetail(row) {
    preview.reset();
    openRow = row;
    detailTitle.textContent = row.deleted_at ? '휴지통 항목' : '클립보드 원문';
    detailText.textContent = row.content;
    detailText.hidden = false;
    detailStatus.textContent = '';
    detailStatus.removeAttribute('data-error');
    showItemActions(row);
    detailResult.hidden = true;
    detailResult.replaceChildren();
    detail.showModal();
    if (!row.archiveId) return;
    detailResult.hidden = false;
    detailResult.append(node('p', aiLabels[row.ai_state] || 'AI 미처리', 'clipboard-ai-label'));
    if (!row.ai_state) return;
    const controller = detailRequest = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const {data, error} = await client.rpc('clipboard_ai_result_history', {
        p_archive_id:row.archiveId,
      }).abortSignal(controller.signal);
      if (disposed || controller.signal.aborted || detailRequest !== controller || !detail.open) return;
      if (error) {
        detailResult.append(node('p', 'AI 결과를 불러오지 못했습니다.'));
        return;
      }
      const results = (data ?? []).filter(item => item.output && typeof item.output === 'object');
      if (!results.length) return;
      const [latest, ...previous] = results;
      if (row.ai_state !== 'complete') detailResult.append(node('p', '최근 성공 결과', 'clipboard-ai-label'));
      appendResult(detailResult, latest);
      if (previous.length) {
        const history = node('details', null, 'clipboard-ai-history');
        history.append(node('summary', '이전 정리 결과 (' + previous.length + ')'));
        for (const result of previous) {
          const version = node('div', null, 'clipboard-ai-version');
          appendResult(version, result);
          history.append(version);
        }
        detailResult.append(history);
      }
    } catch {
      if (!disposed && !controller.signal.aborted && detailRequest === controller && detail.open) {
        detailResult.append(node('p', 'AI 결과를 불러오지 못했습니다.'));
      }
    } finally { clearTimeout(timeout); }
  }
  function showItemActions(row) {
    detailActions.replaceChildren();
    detailText.hidden = false;
    // Saved cards and the archive are independent snapshots, not editable temporary rows.
    if (!crudAvailable || !row.updated_at || mode === 'archive') return;
    if (row.deleted_at) {
      detailActions.append(action('복원', () => void mutateItem(row, 'restore')));
      return;
    }
    detailActions.append(action('수정', () => showItemEditor(row)),
      action('휴지통으로 이동', () => {
        detailActions.replaceChildren(
          node('p', '휴지통으로 옮길까요? 이미 보관한 사본은 그대로 남습니다.'),
          action('취소', () => showItemActions(row)),
          action('이동', () => void mutateItem(row, 'trash'), true));
        detailActions.querySelector('button').focus();
      }));
  }
  function showItemEditor(row) {
    const edit = node('form', null, 'clipboard-detail-edit');
    const input = node('textarea', null, 'control clipboard-edit-input');
    input.setAttribute('aria-label', '클립보드 내용 수정');
    input.rows = 7;
    input.value = row.content;
    const submit = action('변경 저장', null, true);
    submit.type = 'submit';
    const buttons = node('div', null, 'clipboard-detail-actions');
    buttons.append(action('취소', () => showItemActions(row)), submit);
    edit.append(input, buttons);
    edit.addEventListener('submit', event => {
      event.preventDefault();
      const content = input.value;
      if (!content.trim() || bytes.encode(content).length > maxSize) {
        detailStatus.setAttribute('data-error', '');
        detailStatus.textContent = '빈 내용은 저장할 수 없으며, 최대 32KB까지 저장할 수 있습니다.';
        return;
      }
      if (content === row.content) { showItemActions(row); return; }
      void mutateItem(row, 'edit', content);
    });
    detailText.hidden = true;
    detailActions.replaceChildren(edit);
    input.focus();
  }
  async function mutateItem(row, operation, content) {
    if (disposed || mutation || openRow !== row || !crudAvailable || !row.updated_at) return;
    const controller = mutation = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const controls = [...detail.querySelectorAll('button,textarea')];
    controls.forEach(control => { control.disabled = true; });
    detailStatus.removeAttribute('data-error');
    detailStatus.textContent = '저장 중입니다.';
    const patch = operation === 'edit' ? {content} :
      {deleted_at:operation === 'trash' ? new Date().toISOString() : null};
    try {
      let query = client.from(table).update(patch).eq('user_id', owner)
        .eq('id', row.id).eq('updated_at', row.updated_at);
      query = operation === 'restore' ? query.not('deleted_at', 'is', null) : query.is('deleted_at', null);
      const {data, error} = await query.select('id').abortSignal(controller.signal);
      if (disposed) return;
      if (error) throw error;
      if (!data?.length) {
        detailStatus.setAttribute('data-error', '');
        detailStatus.textContent = '다른 기기에서 이 항목이 바뀌었습니다. 창을 닫고 다시 열어 주세요.';
        // Never retry a stale edit against newer content.
        detailActions.replaceChildren();
        refresh();
        return;
      }
      detail.close();
      message.dataset.kind = 'success';
      message.textContent = {edit:'수정했습니다.',trash:'휴지통으로 옮겼습니다.',restore:'복원했습니다.'}[operation];
      if (trashTab && operation === 'restore') trashTab.focus({preventScroll:true});
      if (operation !== 'restore') refreshButton.element.focus({preventScroll:true});
      refresh();
    } catch {
      if (!disposed) {
        detailStatus.setAttribute('data-error', '');
        detailStatus.textContent = '변경을 확인하지 못했습니다. 목록을 새로고침한 뒤 다시 확인해 주세요.';
        refresh();
      }
    } finally {
      clearTimeout(timeout);
      controls.forEach(control => { control.disabled = false; });
      mutation = null;
    }
  }
  async function archive(row, button) {
    if (disposed || archiveStates.has(row.id) || saving.has(row.id)) return;
    saving.add(row.id);
    setArchiveButton(button, 'saving');
    const controller = new AbortController();
    archiveRequests.add(controller);
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const {data, error} = await client.rpc('archive_clipboard_item', {item_id:row.id}).abortSignal(controller.signal);
      if (error || data !== true) throw error || new Error('Item unavailable');
      if (disposed) return;
      archiveStates.set(row.id, {archiveId:null,status:null});
      row.archived = true;
      row.ai_state = null;
      setArchiveButton(button, 'saved');
      copyMessage.removeAttribute('data-error');
      copyMessage.textContent = '보관함에 저장했습니다.';
      refresh();
    } catch {
      if (disposed) return;
      setArchiveButton(button, 'available');
      copyMessage.setAttribute('data-error', '');
      copyMessage.textContent = '보관하지 못했습니다. 다시 눌러 주세요.';
    } finally {
      clearTimeout(timeout);
      archiveRequests.delete(controller);
      saving.delete(row.id);
    }
  }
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
        if (mode === 'trash') {
          const removed = node('time', '삭제 ' + time.format(new Date(row.deleted_at)), 'clipboard-source');
          removed.dateTime = row.deleted_at;
          meta.append(removed);
        } else if (mode === 'archive') {
          const classification = [archiveKinds[row.kind],
            aiLabels[row.ai_state] || 'AI 미처리'].filter(Boolean);
          meta.append(node('span', classification.join(' · '), 'clipboard-source'));
        }
        body.append(text, meta);
        copy.setAttribute('aria-label', '항목 복사');
        copy.append(body, feedback);
        preview?.bind(copy, row.content);
        entry.append(copy);
        if (quick) {
          const expand = action(null, () => void showDetail(row));
          expand.classList.add('clipboard-archive-action');
          expand.title = mode === 'trash' ? '휴지통 항목 보기' : '원문 보기';
          expand.setAttribute('aria-label', expand.title);
          expand.append(iconPath('clipboard-archive-icon', 'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4'));
          entry.append(expand);
        }
        if (mode === 'all') {
          const keep = action(null, () => void archive(row, keep));
          keep.classList.add('clipboard-archive-action', 'clipboard-archive-keep');
          setArchiveButton(keep, row.archived ? row.ai_state || 'saved' : saving.has(row.id) ? 'saving' : 'available');
          entry.append(keep);
        }
        return entry;
      }));
    }
    listStatus.textContent = recent.length ? '' : term ? '검색 결과가 없습니다.' :
      mode === 'trash' ? '휴지통이 비어 있습니다.' :
      mode === 'archive' ? '아직 보관한 항목이 없습니다.' : '아직 저장한 항목이 없습니다.';
    pager?.update(page, rows.length > limit);
  }

  async function loadSavedCards(current, signal) {
    try {
      const {data, error} = await client.from(archiveTable).select(archiveColumns)
        .eq('user_id', owner).order('archived_at', {ascending:false}).order('id', {ascending:false})
        .range(0, savedCardLimit - 1).abortSignal(signal);
      if (error) throw error;
      if (disposed || current !== revision) return;
      const rows = data ?? [];
      const states = new Map();
      if (rows.length) {
        const {data:statuses} = await client.rpc('clipboard_archive_states', {
          source_ids:[], archive_ids:rows.map(row => row.id),
        }).abortSignal(signal);
        for (const entry of statuses ?? []) states.set(entry.archive_id, entry.status);
      }
      if (disposed || current !== revision) return;
      const cards = rows.map(row => ({...row, archiveId:row.id, ai_state:states.get(row.id) ?? null}));
      savedCardsStatus.textContent = cards.length ? '' : '아직 보관한 항목이 없습니다.';
      openArchive.hidden = !cards.length;
      if (cards.length === shownCards.length && cards.every((row, i) =>
        row.id === shownCards[i].id && row.ai_state === shownCards[i].ai_state)) return;
      shownCards = cards;
      savedCardsList.replaceChildren(...cards.map(row => {
        const item = node('li');
        const button = action(null, () => void showDetail(row));
        button.classList.add('clipboard-saved-card');
        const stamp = node('time', time.format(new Date(row.archived_at)));
        stamp.dateTime = row.archived_at;
        const meta = node('span', null, 'clipboard-saved-card-meta');
        meta.append(node('span', archiveKinds[row.kind] || '텍스트'), stamp);
        button.append(node('span', row.content, 'clipboard-saved-card-text'), meta);
        item.append(button);
        return item;
      }));
    } catch {
      if (!disposed && current === revision) savedCardsStatus.textContent = '보관한 항목을 불러오지 못했습니다.';
    }
  }

  async function refresh(manual = false) {
    if (disposed) return;
    if (searchTimer) {
      if (!manual) return;
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    if (manual) refreshButton.setBusy(true);
    if (running) { pending = true; return; }
    running = true;
    pager?.setBusy(true);
    do {
      pending = false;
      const current = revision;
      const activeMode = mode;
      const controller = request = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      const cardsTask = savedCards && activeMode === 'all' && !term
        ? loadSavedCards(current, controller.signal) : null;
      try {
        const rows = [];
        const wanted = limit + 1;
        // Escape PostgreSQL regex operators so punctuation is searched literally.
        const pattern = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        while (true) {
          const offset = page * limit;
          const count = wanted;
          const archived = activeMode === 'archive';
          const orderColumn = archived ? 'archived_at' : activeMode === 'trash' ? 'deleted_at' : 'created_at';
          const fetchPage = withCrud => {
            let query = client.from(archived ? archiveTable : table)
              .select(archived ? archiveColumns : withCrud ? itemCrudColumns : itemColumns)
              .eq('user_id', owner).order(orderColumn, {ascending:false}).order('id', {ascending:false});
            if (withCrud) query = activeMode === 'trash' ? query.not('deleted_at', 'is', null) : query.is('deleted_at', null);
            if (pattern) query = query.filter('content', 'imatch', pattern);
            return query.range(offset, offset + count - 1).abortSignal(controller.signal);
          };
          let {data, error} = await fetchPage(!archived && crudAvailable !== false);
          if (!archived && activeMode === 'all' && crudAvailable === null &&
              error?.code === '42703' && /(?:deleted_at|updated_at)/.test(error.message)) {
            ({data, error} = await fetchPage(false));
            if (!error) crudAvailable = false;
          }
          if (error) throw error;
          if (disposed || current !== revision) break;
          if (!archived && crudAvailable === null) {
            crudAvailable = true;
            if (trashTab) trashTab.hidden = false;
          }
          if (!data?.length && page > 0) { page--; continue; }
          rows.push(...(data ?? []));
          break;
        }
        if (rows.length && activeMode !== 'trash' && !disposed && current === revision) {
          const displayed = rows.slice(0, limit);
          const byArchive = activeMode === 'archive';
          for (let i = 0; i < displayed.length; i += 150) {
            const ids = displayed.slice(i, i + 150).map(row => row.id);
            const {data, error} = await client.rpc('clipboard_archive_states', {
              source_ids:byArchive ? [] : ids, archive_ids:byArchive ? ids : [],
            }).abortSignal(controller.signal);
            if (error || disposed || current !== revision) break;
            for (const state of data ?? []) {
              archiveStates.set(byArchive ? state.archive_id : state.clipboard_item_id, {
                archiveId:state.archive_id,status:state.status,
              });
            }
          }
          for (const row of displayed) {
            const state = archiveStates.get(row.id);
            row.archiveId = byArchive ? row.id : state?.archiveId ?? null;
            row.archived = byArchive || Boolean(state);
            row.ai_state = state?.status ?? null;
          }
        }
        if (!disposed && current === revision) {
          if (sameRows(rows.slice(0, limit))) {
            for (const [i,row] of rows.slice(0, limit).entries()) Object.assign(seen[i], row);
          }
          shownPage = page;
          render(rows);
          if (revealOnRender && rows.length) revealPageTop(list, revealOnRender === 'button');
          revealOnRender = null;
          const now = new Date();
          updatedValue.dateTime = now.toISOString();
          updatedValue.textContent = updatedTime.format(now);
          updatedValue.title = time.format(now) + ' KST';
        }
      } catch {
        if (!disposed && current === revision) {
          page = shownPage;
          revealOnRender = null;
          listStatus.textContent = '목록을 불러오지 못했습니다.';
        }
      } finally {
        if (cardsTask) await cardsTask;
        clearTimeout(timeout);
      }
    } while (pending && !disposed && !searchTimer);
    running = false;
    if (!disposed) {
      pager?.setBusy(false);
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
        if (page) resetList();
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
    if (state === 'SUBSCRIBED') refresh();
  }
  function connect() {
    try {
      if (watchChanges) stopWatching = watchChanges(refresh, connectionChanged);
      else {
        channel = client.channel('clipboard:' + owner, {config:{private:true}});
        channel.on('broadcast', {event:'changed'}, () => refresh()).subscribe(connectionChanged);
      }
    } catch { /* Manual refresh still works without Realtime. */ }
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  window.addEventListener('focus', resume);
  refresh();
  connect();

  return {element, dispose() {
    disposed = true;
    preview?.dispose();
    request?.abort();
    write?.abort();
    for (const controller of archiveRequests) controller.abort();
    archiveRequests.clear();
    archiveStates.clear();
    detailRequest?.abort();
    mutation?.abort();
    clearTimeout(searchTimer);
    for (const timeout of rowTimers.values()) clearTimeout(timeout);
    rowTimers.clear();
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', resume);
    window.removeEventListener('focus', resume);
    stopWatching?.();
    if (channel) void client.removeChannel(channel).catch(() => {});
  }};
}
