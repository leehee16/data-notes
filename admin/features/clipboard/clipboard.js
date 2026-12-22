import { createClipboardMemo } from './clipboard-memo.js';
import { categoryLabels, codeCategories, createCategoryFilter, createValueStrip, idsForCategory, loadInsights, renderInsightPanel, rowBadges, rowTitle } from './clipboard-insight.js';
import { createListPager, listPageSize, revealPageTop } from '../../design/list-pager.js';
import { createRefreshButton } from '../../design/refresh-button.js';
import { chips, pageHead } from '../../design/ui.js';

const bytes = new TextEncoder();
const time = new Intl.DateTimeFormat('ko-KR', {dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Seoul'});
const relative = new Intl.RelativeTimeFormat('ko-KR', {numeric:'auto'});
const shortDate = new Intl.DateTimeFormat('ko-KR', {month:'short', day:'numeric', timeZone:'Asia/Seoul'});
// "방금", "5분 전", "1시간 전", "어제", "3일 전", 일주일이 넘으면 "12월 3일"
function relativeTime(value, now = Date.now()) {
  const seconds = Math.round((Date.parse(value) - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return '방금';
  if (abs < 3600) return relative.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return relative.format(Math.round(seconds / 3600), 'hour');
  if (abs < 7 * 86400) return relative.format(Math.round(seconds / 86400), 'day');
  return shortDate.format(new Date(value));
}
const updatedTime = new Intl.DateTimeFormat('ko-KR', {
  hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23', timeZone:'Asia/Seoul',
});
// 대시보드 카드는 안에서 스크롤해 최근 항목을 더 봄
const dashboardPageSize = 20;
const archiveColumns = 'id,clipboard_item_id,content,created_at,archived_at,source,browser,os,kind';
const maxSize = 32 * 1024;
const table = 'clipboard_items';
const itemColumns = 'id,content,created_at,source,browser,os';
const itemCrudColumns = itemColumns + ',updated_at,deleted_at';
// 휴지통 항목은 옮긴 지 30일 뒤 DB 정리 작업이 지움
const trashDays = 30;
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

// 보기 탭(전체·보관함·휴지통): 공통 칩 모양. 누른 탭은 aria-pressed로 표시.
function tab(label, onClick) {
  const button = node('button', label, 'ui-chip');
  button.type = 'button';
  button.addEventListener('click', onClick);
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

export function mountClipboard(client, owner, {quick = false, historyUrl = '/clipboard/', watchChanges} = {}) {
  // 클립보드 화면은 공통 카드, 대시보드 칸은 대시보드 틀(workspace-section) 그대로.
  const element = node('section', null, quick ? 'ui-card clipboard-card' : 'workspace-section clipboard-card');
  element.id = 'clipboard';
  element.setAttribute('aria-labelledby', 'clipboard-heading');
  const title = quick ? null : node('h2', '클립보드');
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
  if (title) head.append(title);
  head.append(form);
  if (!quick) head.append(refreshButton.element);
  // 클립보드 화면: 제목 줄은 공통 부품(제목 · 마지막 갱신 · 새로고침)
  const pageTitle = quick ? pageHead('클립보드', {actions:[updated, refreshButton.element]}) : null;
  (pageTitle?.heading ?? title).id = 'clipboard-heading';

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
  if (quick) {
    copyHead.append(copyTitle);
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
  let mode = 'all', trashTab, categoryFilter = '', valueStrip, categoryBar;
  let crudAvailable = null;
  const detail = quick ? node('dialog', null, 'clipboard-detail') : null;
  let detailText, detailTitle, detailResult, detailAiBody, detailMemo, detailRequest, detailActions, detailStatus, openRow, mutation;
  let detailField, detailCopyStatus, detailCopyTimer;
  if (quick) {
    detailTitle = node('h2', '클립보드 원문');
    detailTitle.id = 'clipboard-detail-heading';
    detail.setAttribute('aria-labelledby', detailTitle.id);
    detailText = node('span', null, 'clipboard-detail-original');
    detailField = action(null, () => { if (openRow) void copyDetail(openRow); });
    detailField.classList.add('clipboard-copy', 'clipboard-detail-field');
    detailField.setAttribute('aria-label', '원문 복사');
    detailField.append(detailText, copyFeedback(true));
    detailCopyStatus = node('p', null, 'clipboard-copy-message');
    detailCopyStatus.setAttribute('role', 'status');
    detailMemo = createClipboardMemo(client, owner);
    detailResult = node('section', null, 'clipboard-note-panel');
    const aiHeading = node('h3', '정리');
    aiHeading.id = 'clipboard-ai-memo-heading';
    detailResult.setAttribute('aria-labelledby', aiHeading.id);
    detailAiBody = node('div', null, 'clipboard-ai-result');
    detailResult.append(aiHeading, detailAiBody);
    const memos = node('div', null, 'clipboard-memo-grid');
    memos.append(detailResult, detailMemo.element);
    detailActions = node('div', null, 'clipboard-detail-actions');
    detailStatus = node('p', null, 'clipboard-detail-status');
    detailStatus.setAttribute('role', 'status');
    detail.append(detailTitle, action('닫기', () => { if (!mutation) detail.close(); }), detailField, detailCopyStatus,
      memos, detailActions, detailStatus);
    detail.addEventListener('cancel', event => { if (mutation) event.preventDefault(); });
    detail.addEventListener('close', () => {
      detailRequest?.abort();
      openRow = null;
      detailText.textContent = '';
      resetDetailCopy();
      detailMemo.close();
      detailAiBody.replaceChildren();
      detailActions.replaceChildren();
      detailStatus.textContent = '';
      detailStatus.removeAttribute('data-error');
    });
    const views = node('div', null, 'ui-chips clipboard-view-tabs');
    views.setAttribute('role', 'group');
    views.setAttribute('aria-label', '클립보드 보기');
    const allTab = tab('전체', () => changeView('all'));
    const archiveTab = tab('보관함', () => changeView('archive'));
    trashTab = tab('휴지통', () => changeView('trash'));
    trashTab.hidden = true;
    allTab.setAttribute('aria-pressed', 'true');
    archiveTab.setAttribute('aria-pressed', 'false');
    trashTab.setAttribute('aria-pressed', 'false');
    views.append(allTab, archiveTab, trashTab);
    saved.append(views);
    const trashViews = node('div', null, 'ui-chips clipboard-view-tabs');
    trashViews.setAttribute('role', 'group');
    trashViews.setAttribute('aria-label', '휴지통 구분');
    trashViews.hidden = true;
    const originalTrash = tab('클립보드 원문', () => changeView('trash'));
    const archiveTrash = tab('보관함 사본', () => changeView('archive-trash'));
    trashViews.append(originalTrash, archiveTrash);
    saved.append(trashViews);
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
    // 탭마다 검색어·분류·페이지를 따로 기억하고, 돌아오면 그대로 되살린다.
    const tabState = new Map();
    function changeView(next) {
      if (mode === next) return;
      tabState.set(mode, {term, category:categoryFilter, page:shownPage});
      const back = tabState.get(next) ?? {term:'', category:'', page:0};
      mode = next;
      term = back.term;
      search.value = back.term;
      categoryFilter = back.category;
      categoryBar?.set(back.category);
      allTab.setAttribute('aria-pressed', String(next === 'all'));
      archiveTab.setAttribute('aria-pressed', String(next === 'archive'));
      const inTrash = next === 'trash' || next === 'archive-trash';
      trashTab.setAttribute('aria-pressed', String(inTrash));
      trashViews.hidden = !inTrash;
      originalTrash.setAttribute('aria-pressed', String(next === 'trash'));
      archiveTrash.setAttribute('aria-pressed', String(next === 'archive-trash'));
      categoryBar.element.hidden = next === 'archive-trash';
      search.placeholder = next === 'archive' ? '보관함 검색' : inTrash ? '휴지통 검색' : '전체 클립보드 검색';
      search.setAttribute('aria-label', search.placeholder);
      resetList();
      page = back.page;
      refresh();
    }
    categoryBar = createCategoryFilter(client, value => {
      if (value === categoryFilter) return;
      categoryFilter = value;
      resetList();
      refresh();
    }, chips);
    valueStrip = createValueStrip(client, copyText);
    saved.append(valueStrip.element, search, categoryBar.element);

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
    row.content === seen[i].content && row.updated_at === seen[i].updated_at && row.deleted_at === seen[i].deleted_at &&
    row.insight?.updated_at === seen[i].insight?.updated_at);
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
    resetDetailCopy();
    detailTitle.textContent = row.deleted_at ? '휴지통 항목' : '클립보드 원문';
    detailText.textContent = row.content;
    detailField.hidden = false;
    detailStatus.textContent = '';
    detailStatus.removeAttribute('data-error');
    showItemActions(row);
    detailAiBody.replaceChildren();
    detail.showModal();
    void detailMemo.open(row.clipboard_item_id || row.id, Boolean(row.deleted_at));
    renderInsightPanel(detailAiBody, row.insight, copyText, insightActions(row));
    // 예전(v1) 보관함 AI 결과는 정리 결과가 없을 때만 보여줌
    if (row.insight || !row.archiveId || !row.ai_state) return;
    const controller = detailRequest = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const {data, error} = await client.rpc('clipboard_ai_result_history', {
        p_archive_id:row.archiveId,
      }).abortSignal(controller.signal);
      if (disposed || controller.signal.aborted || detailRequest !== controller || !detail.open) return;
      if (error) {
        detailAiBody.append(node('p', 'AI 결과를 불러오지 못했습니다.'));
        return;
      }
      const results = (data ?? []).filter(item => item.output && typeof item.output === 'object');
      if (!results.length) return;
      const [latest, ...previous] = results;
      if (row.ai_state !== 'complete') detailAiBody.append(node('p', '최근 성공 결과', 'clipboard-ai-label'));
      appendResult(detailAiBody, latest);
      if (previous.length) {
        const history = node('details', null, 'clipboard-ai-history');
        history.append(node('summary', '이전 정리 결과 (' + previous.length + ')'));
        for (const result of previous) {
          const version = node('div', null, 'clipboard-ai-version');
          appendResult(version, result);
          history.append(version);
        }
        detailAiBody.append(history);
      }
    } catch {
      if (!disposed && !controller.signal.aborted && detailRequest === controller && detail.open) {
        detailAiBody.append(node('p', 'AI 결과를 불러오지 못했습니다.'));
      }
    } finally { clearTimeout(timeout); }
  }
  // 종류 직접 고르기, AI로 넘기기 (휴지통·보관 휴지통 항목은 안 함)
  function insightActions(row) {
    if (row.deleted_at) return null;
    const itemId = row.clipboard_item_id || row.id;
    const redraw = () => { if (openRow === row && detail.open) renderInsightPanel(detailAiBody, row.insight, copyText, insightActions(row)); };
    async function call(fn, args, patch, done) {
      detailStatus.removeAttribute('data-error');
      detailStatus.textContent = '저장하는 중…';
      try {
        const {data, error} = await client.rpc(fn, args);
        if (error || data !== true) throw error || new Error('refused');
        row.insight = {...(row.insight || {clipboard_item_id:itemId}), ...patch};
        detailStatus.textContent = done;
        redraw();
        void refresh();
      } catch {
        detailStatus.dataset.error = 'true';
        detailStatus.textContent = '저장하지 못했습니다. 다시 시도해 주세요.';
      }
    }
    return {
      pick: (category) => call('set_clipboard_item_category', {p_item_id:itemId, p_category:category},
        {status: ['ai_requested', 'processing'].includes(row.insight?.status) ? row.insight.status : 'done', source:'manual', category, keep:'keep'},
        `'${categoryLabels[category]}' 종류로 골랐어요.`),
      requestAi: () => call('request_clipboard_item_ai', {p_item_id:itemId},
        {status:'ai_requested', ai_requested_at:new Date().toISOString()}, 'AI로 넘겼어요. 5분 안에 이름과 할 일이 채워져요.'),
    };
  }
  async function copyText(value, button) {
    try {
      await navigator.clipboard.writeText(value);
      if (disposed) return;
      button.setAttribute('data-copied', '');
      setTimeout(() => button.removeAttribute('data-copied'), 1500);
      copyMessage.removeAttribute('data-error');
      copyMessage.textContent = '복사했습니다.';
    } catch {
      if (disposed) return;
      copyMessage.setAttribute('data-error', '');
      copyMessage.textContent = '클립보드에 쓰지 못했습니다. 브라우저 권한을 확인해 주세요.';
    }
  }
  function copyFeedback(showIcon) {
    const feedback = node('span', null, 'clipboard-copy-feedback');
    feedback.setAttribute('aria-hidden', 'true');
    if (showIcon) feedback.append(iconPath('clipboard-copy-icon', 'M8 8h12v12H8zM16 8V4H4v12h4'));
    feedback.append(iconPath('clipboard-copy-check', 'm20 6-11 11-5-5'));
    return feedback;
  }
  function resetDetailCopy() {
    clearTimeout(detailCopyTimer);
    detailField?.removeAttribute('data-copied');
    if (detailCopyStatus) {
      detailCopyStatus.textContent = '';
      detailCopyStatus.removeAttribute('data-error');
    }
  }
  async function copyDetail(row) {
    try {
      await navigator.clipboard.writeText(row.content);
      if (disposed || !detail.open || openRow !== row) return;
      resetDetailCopy();
      detailField.setAttribute('data-copied', '');
      detailCopyStatus.textContent = '원문을 복사했습니다.';
      detailCopyTimer = setTimeout(resetDetailCopy, 1500);
    } catch {
      if (disposed || !detail.open || openRow !== row) return;
      resetDetailCopy();
      detailCopyStatus.setAttribute('data-error', '');
      detailCopyStatus.textContent = '클립보드에 쓰지 못했습니다. 브라우저 권한을 확인해 주세요.';
    }
  }
  function showItemActions(row) {
    detailActions.replaceChildren();
    detailField.hidden = false;
    // 보관은 "남겨 둘 것" 표시. 목록 버튼을 줄이려고 상세 창에서만 함.
    if (mode === 'all' && !row.deleted_at) {
      const keep = action(row.archived ? '보관됨' : '보관함에 저장');
      keep.disabled = Boolean(row.archived);
      keep.addEventListener('click', async () => {
        keep.disabled = true;
        keep.textContent = '보관 중';
        const marker = document.createElement('span');
        await archive(row, marker);
        keep.textContent = row.archived ? '보관됨' : '보관함에 저장';
        keep.disabled = Boolean(row.archived);
      });
      detailActions.append(keep);
    }
    if (mode === 'archive' || mode === 'archive-trash') {
      if (mode === 'archive-trash') {
        const restore = action('보관함으로 복원');
        restore.onclick = () => void moveArchiveSnapshot(row, false, restore);
        detailActions.append(restore);
      } else {
        detailActions.append(action('삭제', () => {
          const confirm = action('이동', null, true);
          confirm.onclick = () => void moveArchiveSnapshot(row, true, confirm);
          detailActions.replaceChildren(
            node('p', '보관함 사본만 휴지통으로 옮깁니다.'),
            action('취소', () => showItemActions(row)), confirm);
          detailActions.querySelector('button').focus();
        }));
      }
      return;
    }
    // Saved cards and the archive are independent snapshots, not editable temporary rows.
    if (!crudAvailable || !row.updated_at) return;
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
  async function moveArchiveSnapshot(row, trashed, control) {
    control.disabled = true;
    detailStatus.textContent = '';
    detailStatus.removeAttribute('data-error');
    try {
      const {data, error} = await client.rpc('clipboard_archive_set_trashed', {p_archive_id:row.id, p_trashed:trashed});
      if (error || data !== true) throw error || new Error('Archive unavailable');
      if (disposed) return;
      archiveStates.delete(row.clipboard_item_id);
      archiveStates.delete(row.id);
      if (detail.open && openRow === row) detail.close();
      copyMessage.textContent = trashed ? '보관본을 휴지통으로 옮겼습니다.' : '보관함으로 복원했습니다.';
      refresh();
    } catch {
      if (disposed || !detail.open || openRow !== row) return;
      detailStatus.setAttribute('data-error', '');
      detailStatus.textContent = trashed ? '보관본을 옮기지 못했습니다.' : '보관본을 복원하지 못했습니다.';
      control.disabled = false;
    }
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
    detailField.hidden = true;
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
  // 밀어서 보관(왼쪽)·휴지통(오른쪽). 5초 동안 되돌리기를 띄우고, 그 뒤에 실제로 저장함.
  const undoDelay = 5000;
  const pendingTrash = new Set();
  let pendingMove = null;
  const undoBar = node('div', null, 'clipboard-undo');
  const undoText = node('span', null, 'clipboard-undo-text');
  undoText.setAttribute('role', 'status');
  const undoButton = action('되돌리기', () => cancelMove());
  undoBar.append(undoText, undoButton);
  undoBar.hidden = true;
  if (quick) element.append(undoBar);
  function hideUndo() { undoBar.hidden = true; undoText.textContent = ''; }
  async function commitMove(move) {
    clearTimeout(move.timer);
    if (pendingMove === move) { pendingMove = null; hideUndo(); }
    try {
      if (move.op === 'archive') {
        const {data, error} = await client.rpc('archive_clipboard_item', {item_id:move.row.id});
        if (error || data !== true) throw error || new Error('Item unavailable');
        archiveStates.set(move.row.id, {archiveId:null,status:null});
        move.row.archived = true;
      } else {
        const {data, error} = await client.from(table).update({deleted_at:new Date().toISOString()})
          .eq('user_id', owner).eq('id', move.row.id).is('deleted_at', null).select('id');
        if (error) throw error;
        if (!data?.length) throw new Error('Item changed');
      }
    } catch {
      if (!disposed) {
        copyMessage.setAttribute('data-error', '');
        copyMessage.textContent = move.op === 'archive' ? '보관하지 못했습니다.' : '휴지통으로 옮기지 못했습니다.';
      }
    } finally {
      pendingTrash.delete(move.row.id);
      if (!disposed) refresh();
    }
  }
  function queueMove(row, op) {
    if (pendingMove) void commitMove(pendingMove);
    if (op === 'archive' && row.archived) {
      copyMessage.removeAttribute('data-error');
      copyMessage.textContent = '이미 보관한 항목입니다.';
      return;
    }
    if (op === 'trash' && !crudAvailable) return;
    const move = {row, op};
    move.timer = setTimeout(() => void commitMove(move), undoDelay);
    pendingMove = move;
    if (op === 'trash') {
      pendingTrash.add(row.id);
      list.querySelector(`[data-row-id="${CSS.escape(row.id)}"]`)?.setAttribute('hidden', '');
    }
    undoText.textContent = op === 'archive' ? '보관함에 저장합니다.' : '휴지통으로 옮겼습니다.';
    undoBar.hidden = false;
  }
  function cancelMove() {
    const move = pendingMove;
    if (!move) return;
    clearTimeout(move.timer);
    pendingMove = null;
    pendingTrash.delete(move.row.id);
    const entry = list.querySelector(`[data-row-id="${CSS.escape(move.row.id)}"]`);
    if (entry) {
      entry.removeAttribute('hidden');
      entry.removeAttribute('style');
      const track = entry.querySelector('.clipboard-swipe-track');
      if (track) { track.removeAttribute('data-committed'); alignTrack(track); }
    }
    hideUndo();
  }
  // 밀기는 행마다 가로 스크롤 트랙(scroll-snap)으로: [휴지통 | 내용 | 보관]
  // 손가락을 그대로 따라가고, 반 넘게 밀면 그쪽으로 붙고, 아니면 튕겨 돌아옴(브라우저 기본 동작).
  const trashIcon = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';
  const archiveIcon = 'M4 7h16M6 7v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7M9 4h6l1 3H8z M10 12h4';
  const swipeObservers = new Set();
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  function alignTrack(track) {
    const content = track.querySelector('.clipboard-swipe-content');
    if (content && !track.hasAttribute('data-committed')) track.scrollLeft = content.offsetLeft;
  }
  function alignTracks() { for (const track of list.querySelectorAll('.clipboard-swipe-track')) alignTrack(track); }
  const trackResize = quick && 'ResizeObserver' in window ? new ResizeObserver(alignTracks) : null;
  trackResize?.observe(list);
  function settleSwipe(entry, track, content, row, op) {
    navigator.vibrate?.(8);
    if (op === 'trash' && crudAvailable) {
      const ms = reducedMotion?.matches ? 120 : 260;
      entry.style.height = entry.offsetHeight + 'px';
      entry.style.overflow = 'hidden';
      void entry.offsetHeight;
      entry.style.transition = `height ${ms}ms ease, opacity ${ms}ms ease, margin ${ms}ms ease, padding ${ms}ms ease`;
      Object.assign(entry.style, {height:'0px', opacity:'0', marginTop:'0px', paddingTop:'0px', borderTopWidth:'0px'});
      setTimeout(() => queueMove(row, 'trash'), ms);
      return;
    }
    if (op === 'archive') queueMove(row, 'archive');
    setTimeout(() => {
      track.removeAttribute('data-committed');
      track.scrollTo({left:content.offsetLeft, behavior:reducedMotion?.matches ? 'auto' : 'smooth'});
    }, 320);
  }
  function bindMouseDrag(track, content) {
    // 컴퓨터 마우스로 끌기: 스크롤 위치를 직접 옮기고, 놓으면 35% 넘었는지로 결정
    let start = null;
    track.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      start = {x:event.clientX, left:track.scrollLeft, moved:false, id:event.pointerId};
    });
    track.addEventListener('pointermove', event => {
      if (!start || event.pointerId !== start.id) return;
      const dx = event.clientX - start.x;
      if (!start.moved) {
        if (Math.abs(dx) < 6) return;
        start.moved = true;
        track.setPointerCapture(event.pointerId);
        track.style.scrollSnapType = 'none';
        track.setAttribute('data-dragging', '');
      }
      track.scrollLeft = start.left - dx;
    });
    const end = () => {
      if (!start) return;
      const drag = start;
      start = null;
      if (!drag.moved) return;
      const width = track.clientWidth;
      const offset = track.scrollLeft - content.offsetLeft;
      const target = Math.abs(offset) >= width * .35 ? (offset < 0 ? 0 : content.offsetLeft + width) : content.offsetLeft;
      track.scrollTo({left:target, behavior:'smooth'});
      track.setAttribute('data-dragged', '');
      setTimeout(() => track.removeAttribute('data-dragged'), 60);
      setTimeout(() => {
        track.style.scrollSnapType = '';
        track.removeAttribute('data-dragging');
      }, 420);
    };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
    // 끌기 직후의 클릭(복사)은 무시
    track.addEventListener('click', event => {
      if (!track.hasAttribute('data-dragged')) return;
      event.preventDefault();
      event.stopPropagation();
    }, true);
  }
  function wrapSwipe(entry, row) {
    const track = node('div', null, 'clipboard-swipe-track');
    track.dataset.noPageSwipe = '';
    const content = node('div', null, 'clipboard-swipe-content');
    content.append(...entry.childNodes);
    const side = (op, label, d) => {
      const element = node('div', null, 'clipboard-swipe-side');
      element.dataset.op = op;
      element.setAttribute('aria-hidden', 'true');
      element.append(iconPath('clipboard-swipe-icon', d), node('span', label));
      return element;
    };
    const trashSide = side('trash', '휴지통', trashIcon);
    const keepSide = side('archive', row.archived ? '이미 보관됨' : '보관', archiveIcon);
    track.append(trashSide, content, keepSide);
    entry.classList.add('clipboard-swipe-row');
    entry.append(track);
    // 사람이 이 행을 만진 직후에만 확정 (배치가 바뀌며 저절로 붙는 경우 막기)
    let touchedAt = 0;
    const touch = () => { touchedAt = Date.now(); };
    for (const type of ['pointerdown', 'pointermove', 'touchstart', 'touchmove', 'wheel']) track.addEventListener(type, touch, {passive:true});
    track.addEventListener('scroll', () => {
      const offset = track.scrollLeft - content.offsetLeft;
      if (Math.abs(offset) < 1) {
        entry.removeAttribute('data-swipe');
        entry.removeAttribute('data-swipe-ready');
        return;
      }
      entry.dataset.swipe = offset < 0 ? 'trash' : 'archive';
      entry.toggleAttribute('data-swipe-ready', Math.abs(offset) >= track.clientWidth * .5);
    }, {passive:true});
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      for (const item of entries) {
        // 사용자가 실제로 민 경우에만 (숨김·폭 0 상태의 오작동 방지)
        if (item.intersectionRatio < .95 || track.hasAttribute('data-committed') ||
            !entry.hasAttribute('data-swipe') || !item.boundingClientRect.width ||
            Date.now() - touchedAt > 1500) {
          if (item.intersectionRatio >= .95 && !track.hasAttribute('data-committed') && Date.now() - touchedAt > 1500) alignTrack(track);
          continue;
        }
        track.setAttribute('data-committed', '');
        settleSwipe(entry, track, content, row, item.target.dataset.op);
      }
    }, {root:track, threshold:[.95]});
    observer.observe(trashSide);
    observer.observe(keepSide);
    swipeObservers.add(observer);
    bindMouseDrag(track, content);
  }

  function render(rows) {
    // 중복으로 정리된 항목은 기본 목록에서 숨김 (검색·분류·보관함에서는 보임)
    const merged = mode === 'all' && !term && !categoryFilter ? rows.filter(row => row.insight?.keep === 'merge').length : 0;
    const recent = rows.filter(row => !pendingTrash.has(row.id) && !(merged && row.insight?.keep === 'merge')).slice(0, limit);
    if (!sameRows(recent)) {
      seen = recent;
      preview?.reset();
      for (const timer of rowTimers.values()) clearTimeout(timer);
      rowTimers.clear();
      copyMessage.textContent = '';
      for (const observer of swipeObservers) observer.disconnect();
      swipeObservers.clear();
      list.replaceChildren(...recent.map(row => {
        const entry = node('li', null, 'clipboard-row');
        entry.dataset.rowId = row.id;
        if (row.insight?.keep) entry.dataset.keep = row.insight.keep;
        const text = node('span', row.content, 'clipboard-text');
        if (codeCategories.has(row.insight?.category)) text.classList.add('clipboard-text-code');
        const heading = rowTitle(row.insight, row.content);
        const stamp = node('time', relativeTime(row.created_at), 'clipboard-date');
        stamp.title = time.format(new Date(row.created_at)) + ' KST';
        stamp.dataset.relative = row.created_at;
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
              copyMessage.textContent = '클립보드에 쓰지 못했습니다. 브라우저 권한을 확인해 주세요.';
            }
          } finally {
            copy.removeAttribute('data-copy-pending');
          }
        });
        copy.classList.add('clipboard-copy');
        copy.setAttribute('aria-label', '항목 복사');
        const feedback = copyFeedback(quick);
        const body = node('span', null, 'clipboard-row-body');
        const meta = node('span', null, 'clipboard-row-meta');
        meta.append(stamp);
        const source = [row.browser, row.os].filter(Boolean).join(' · ') ||
          (row.source && Object.hasOwn(sourceLabels, row.source) ? sourceLabels[row.source] : '');
        if (source || !quick) meta.append(node('span', source || '—', 'clipboard-source'));
        if (mode === 'trash') {
          const left = Math.ceil((Date.parse(row.deleted_at) + trashDays * 864e5 - Date.now()) / 864e5);
          const removed = node('time', left > 0 ? left + '일 뒤 삭제' : '곧 삭제', 'clipboard-source');
          removed.dateTime = row.deleted_at;
          meta.append(removed);
        }
        const tags = node('span', null, 'clipboard-row-tags');
        tags.append(...rowBadges(row.insight));
        if (heading) body.append(heading);
        body.append(text, tags, meta);
        copy.setAttribute('aria-label', '항목 복사');
        copy.append(body, feedback);
        preview?.bind(copy, row.content);
        entry.append(copy);
        const swipeable = quick && mode === 'all' && !row.deleted_at;
        if (quick) {
          const expand = action(null, () => void showDetail(row));
          expand.classList.add('clipboard-archive-action');
          expand.title = (mode === 'trash' || mode === 'archive-trash') ? '휴지통 항목 보기' : '원문 보기';
          expand.setAttribute('aria-label', expand.title);
          expand.append(iconPath('clipboard-archive-icon', 'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4'));
          entry.append(expand);
        }
        if (quick && mode === 'trash' && row.deleted_at && crudAvailable) {
          // 휴지통에서는 상세를 열지 않고 바로 되살리기
          const back = action(null, async () => {
            back.disabled = true;
            const {data, error} = await client.from(table).update({deleted_at:null})
              .eq('user_id', owner).eq('id', row.id).not('deleted_at', 'is', null).select('id');
            if (disposed) return;
            copyMessage.toggleAttribute('data-error', Boolean(error || !data?.length));
            copyMessage.textContent = error || !data?.length ? '되살리지 못했습니다.' : '되살렸습니다.';
            refresh();
          });
          back.classList.add('clipboard-archive-action', 'clipboard-restore-action');
          back.title = '되살리기';
          back.setAttribute('aria-label', back.title);
          back.append(iconPath('clipboard-archive-icon', 'M4 10a8 8 0 1 1 2.3 5.7M4 4v6h6'));
          entry.insertBefore(back, entry.lastElementChild);
        }
        if (swipeable) wrapSwipe(entry, row);
        return entry;
      }));
      alignTracks();
    }
    listStatus.textContent = recent.length ? (merged ? `중복 ${merged}개는 숨겼어요.` : '') : term ? '검색 결과가 없습니다.' :
      mode === 'trash' ? '휴지통이 비어 있습니다.' :
      mode === 'archive' ? '아직 보관한 항목이 없습니다.' :
      mode === 'archive-trash' ? '휴지통에 보관본이 없습니다.' :
      crudAvailable ? '목록이 비었습니다. 지운 항목은 휴지통에서 30일 동안 되살릴 수 있어요.' : '아직 저장한 항목이 없습니다.';
    pager?.update(page, rows.length > limit);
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
      try {
        const rows = [];
        const wanted = limit + 1;
        const searchTerm = term;
        const activeCategory = activeMode === 'archive-trash' ? '' : categoryFilter;
        const categoryIds = activeCategory ? await idsForCategory(client, activeCategory, controller.signal) : null;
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
            if (categoryIds) query = query.in(archived ? 'clipboard_item_id' : 'id', categoryIds.length ? categoryIds : ['00000000-0000-0000-0000-000000000000']);
            return query.range(offset, offset + count - 1).abortSignal(controller.signal);
          };
          // 검색은 원문·내 메모·정리 결과(제목·분류·프로젝트·태그·명령어·호스트)를 함께 찾는 RPC로.
          // 분류 필터와 같이 쓰면 검색 결과를 앞에서부터 읽으며 먼저 거르고, 그다음 페이지를 자른다.
          const searchCategory = searchTerm && activeCategory && activeMode !== 'archive-trash';
          const searchFiltered = async () => {
            const chunk = 200, matched = [];
            for (let from = 0; matched.length < offset + count && from < 20000; from += chunk) {
              const r = await client.rpc('search_clipboard_items', {
                p_view: activeMode, p_term: searchTerm, p_offset: from, p_limit: chunk,
              }).abortSignal(controller.signal);
              if (r.error) return {data:null, error:r.error};
              const got = r.data ?? [];
              matched.push(...got.filter(row => row.item?.insight?.category === activeCategory));
              if (got.length < chunk) break;
            }
            return {data:matched.slice(offset, offset + count), error:null};
          };
          let {data, error} = activeMode === 'archive-trash'
            ? await client.rpc('clipboard_archive_trash_page', {p_offset:offset, p_limit:count, p_term:searchTerm}).abortSignal(controller.signal)
            : searchCategory
            ? await searchFiltered()
            : searchTerm
            ? await client.rpc('search_clipboard_items', {
                p_view: activeMode, p_term: searchTerm, p_offset: offset, p_limit: count,
              }).abortSignal(controller.signal)
            : await fetchPage(!archived && crudAvailable !== false);
          if ((searchTerm || activeMode === 'archive-trash') && !error) {
            data = (data ?? []).map(row => ({...row.item, insight: row.item.insight ?? null}));
            if (activeCategory && !searchCategory) data = data.filter(row => row.insight?.category === activeCategory);
          }
          if (!searchTerm && !archived && activeMode === 'all' && crudAvailable === null &&
              error?.code === '42703' && /(?:deleted_at|updated_at)/.test(error.message)) {
            ({data, error} = await fetchPage(false));
            if (!error) crudAvailable = false;
          }
          if (error) throw error;
          if (disposed || current !== revision) break;
          if (!archived && activeMode !== 'archive-trash' && crudAvailable === null) {
            crudAvailable = true;
            if (trashTab) trashTab.hidden = false;
          }
          if (!data?.length && page > 0) { page--; continue; }
          rows.push(...(data ?? []));
          break;
        }
        if (rows.length && activeMode !== 'archive-trash' && !searchTerm && !disposed && current === revision) {
          const shown = rows.slice(0, limit);
          const insights = await loadInsights(client, shown.map(row => activeMode === 'archive' ? row.clipboard_item_id : row.id), controller.signal);
          for (const row of shown) row.insight = insights.get(activeMode === 'archive' ? row.clipboard_item_id : row.id) ?? null;
        }
        if (rows.length && activeMode !== 'trash' && activeMode !== 'archive-trash' && !disposed && current === revision) {
          const displayed = rows.slice(0, limit);
          const byArchive = activeMode === 'archive';
          for (let i = 0; i < displayed.length; i += 150) {
            const ids = displayed.slice(i, i + 150).map(row => row.id);
            const {data, error} = await client.rpc('clipboard_archive_states', {
              source_ids:byArchive ? [] : ids, archive_ids:byArchive ? ids : [],
            }).abortSignal(controller.signal);
            if (error || disposed || current !== revision) break;
            for (const id of ids) archiveStates.delete(id);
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
          if (valueStrip) void valueStrip.load(controller.signal).catch(() => {});
          if (categoryBar) void categoryBar.load(controller.signal).catch(() => {});
          if (revealOnRender && rows.length) revealPageTop(list, revealOnRender === 'button');
          revealOnRender = null;
          const now = new Date();
          updatedValue.dateTime = now.toISOString();
          updatedValue.textContent = updatedTime.format(now);
          updatedValue.title = time.format(now) + ' KST';
        }
      } catch (error) {
        if (!disposed && current === revision) {
          page = shownPage;
          revealOnRender = null;
          listStatus.textContent = error?.code === 'PGRST202' || error?.code === '42883'
            ? '검색을 아직 사용할 수 없습니다.'
            : '목록을 불러오지 못했습니다.';
        }
      } finally {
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
        // 저장하는 동안 이어 붙인 글이 있으면 보낸 부분만 지우고 새로 넣은 글만 남긴다.
        if (field.value === content) field.value = '';
        else if (field.value.startsWith(content)) field.value = field.value.slice(content.length).replace(/^\n+/, '');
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
  // 창을 닫거나 숨기면 되돌리기를 기다리지 않고 바로 저장
  const flushMove = () => { if (pendingMove && document.visibilityState !== 'visible') void commitMove(pendingMove); };
  const flushOnHide = () => { if (pendingMove) void commitMove(pendingMove); };
  document.addEventListener('visibilitychange', flushMove);
  // 상대 시간("5분 전")은 1분마다 다시 씀
  const relativeTimer = setInterval(() => {
    const now = Date.now();
    for (const stamp of list.querySelectorAll('time[data-relative]')) stamp.textContent = relativeTime(stamp.dataset.relative, now);
  }, 60000);
  window.addEventListener('pagehide', flushOnHide);
  refresh();
  connect();

  return {element, head:pageTitle?.element ?? null, dispose() {
    if (pendingMove) void commitMove(pendingMove);
    for (const observer of swipeObservers) observer.disconnect();
    trackResize?.disconnect();
    clearInterval(relativeTimer);
    disposed = true;
    preview?.dispose();
    request?.abort();
    write?.abort();
    for (const controller of archiveRequests) controller.abort();
    archiveRequests.clear();
    archiveStates.clear();
    detailRequest?.abort();
    detailMemo?.close();
    mutation?.abort();
    clearTimeout(detailCopyTimer);
    clearTimeout(searchTimer);
    for (const timeout of rowTimers.values()) clearTimeout(timeout);
    rowTimers.clear();
    document.removeEventListener('visibilitychange', resume);
    document.removeEventListener('visibilitychange', flushMove);
    window.removeEventListener('pagehide', flushOnHide);
    window.removeEventListener('online', resume);
    window.removeEventListener('focus', resume);
    stopWatching?.();
    if (channel) void client.removeChannel(channel).catch(() => {});
  }};
}
