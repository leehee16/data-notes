import { createFileLinks, fileSize, isImage, maxFileSize, pastedFiles, takeFile, uploadFile } from './clipboard-files.js';
import { categoryKeys, categoryOf, categoryTabs, rowsIn, rowsInAll, loadCategories, loadInsights, uncategorized } from './clipboard-data.js';
import { createCategoryDialog } from './clipboard-categories.js';
import { createRefreshButton } from '../../design/refresh-button.js';
import { createPasteButton } from './paste-button.js';
import { chips, controls, filter, pageHead, searchBox } from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';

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
// 새로 읽지 못했을 때, 보이는 목록이 언제 것인지 알리는 시각
const staleTime = new Intl.DateTimeFormat('ko-KR', {hour:'2-digit', minute:'2-digit', hourCycle:'h23', timeZone:'Asia/Seoul'});
// 대시보드 카드는 안에서 스크롤해 최근 항목을 더 봄
const dashboardPageSize = 20;
// 클립보드 화면은 분류별로 골라 볼 수 있게 한 번에 읽음
const screenLimit = 500;
const archiveColumns = 'id,clipboard_item_id,content,created_at,archived_at,source,browser,os,kind,file_path,file_type,file_size';
const maxSize = 32 * 1024;
const table = 'clipboard_items';
const itemColumns = 'id,content,created_at,source,browser,os,updated_at,deleted_at,file_path,file_type,file_size';
// 휴지통 항목은 옮긴 지 30일 뒤 DB 정리 작업이 지움
const trashDays = 30;
const archiveTable = 'clipboard_archive';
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

// 저장했거나 복사했을 때 초록으로 바뀌는 체크. 두 곳이 같은 그림을 쓴다.
const CHECK_ICON = 'm20 6-11 11-5-5';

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
  let loadedAt = null;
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
  if (quick) send.append(iconPath('clipboard-send-check', CHECK_ICON));
  // 저장되면 화살표가 잠깐 초록 체크가 된다.
  let savedTimer;
  const showSaved = on => {
    clearTimeout(savedTimer);
    send.toggleAttribute('data-saved', on);
    if (on) savedTimer = setTimeout(() => send.removeAttribute('data-saved'), 1500);
  };
  // 안내는 로고 옆 말풍선. 목록 읽기 실패는 다시 읽히면 지워지게 따로 둔다.
  const notice = createNotice(element), loadNotice = createNotice(element);
  form.append(field, send);
  if (title) head.append(title);
  // 클립보드 화면의 첫 줄: [붙여넣기] [입력칸] [새로고침]. 화면 제목(h1)은 공통 제목 줄에 남는다.
  const pageTitle = quick ? pageHead('클립보드', {actions:[refreshButton.element]}) : null;
  (pageTitle?.heading ?? title).id = 'clipboard-heading';
  // 붙여넣으면 바로 저장한다. 그 저장은 붙여넣기 버튼에 체크를 띄운다(직접 쓰고 Enter면 화살표 자리).
  let pasted = false;
  const savePasted = () => {
    pasted = true;
    syncSend();
    if (!writing) form.requestSubmit();
  };
  const paste = quick ? createPasteButton({form, field, onPasted:savePasted, onFiles:files => void saveFiles(files), check:CHECK_ICON, onFail:text => {
    notice.bad(text);
  }}) : null;
  if (quick) head.append(paste.element, form, pageTitle.actions);
  else head.append(form, refreshButton.element);

  // 목록 상자: 화면에서는 왼쪽 분류 목록 + 항목 ul, 대시보드에서는 ul 하나가 들어간다.
  const list = node('div', null, 'clipboard-body');
  const listStatus = node('p', '', 'clipboard-list-status');
  listStatus.setAttribute('role', 'status');
  const copyMessage = node('p', null, 'clipboard-copy-message');
  copyMessage.setAttribute('role', 'status');
  const saved = node('section', null, 'clipboard-saved');
  saved.setAttribute('aria-label', '저장한 항목');
  const scroll = node('div', null, 'clipboard-scroll');
  scroll.append(listStatus, copyMessage, list);

  // 보기: 전체(all) · 보관함(archive) · 휴지통(trash) · 휴지통의 보관본(archive-trash)
  // selected: 왼쪽에서 고른 분류. null은 전체, ''은 분류 전
  let mode = 'all', term = '', categories = [], selected = null, latest = [], categoryDialog, manageButton, setView = () => {};
  const detail = quick ? createDetail() : null;
  // 분류는 필터 판 안에서 고른다(보기: 목록·보관함)
  const categoryFilter = quick ? filter({onReset:() => pickCategory(null)}) : null;
  if (quick) {
    const search = searchBox('클립보드');
    search.maxLength = 200;
    search.addEventListener('input', () => {
      const next = search.value.trim();
      if (next === term) return;
      term = next;
      resetList();
      searchTimer = setTimeout(() => { searchTimer = null; refresh(); }, 240);
    });
    // 보기 칩: 목록·보관함·휴지통. 휴지통 안에서는 원문·보관본을 한 번 더 고른다.
    const views = chips([{value:'all', label:'목록'}, {value:'archive', label:'보관함'}, {value:'trash', label:'휴지통'}],
      {label:'클립보드 보기', tabs:true, onChange:value => setView(value)});
    const trashKinds = chips([{value:'trash', label:'원문'}, {value:'archive-trash', label:'보관본'}],
      {label:'휴지통 보기', tabs:true, onChange:value => setView(value)});
    trashKinds.element.hidden = true;
    categoryDialog = createCategoryDialog(client, {getCategories:() => categories, onChange:async () => {
      categories = await loadCategories(client, AbortSignal.timeout(10000));
      refresh();
    }});
    setView = next => {
      mode = next;
      selected = null;
      const inTrash = next === 'trash' || next === 'archive-trash';
      views.set(inTrash ? 'trash' : next);
      trashKinds.set(inTrash ? next : 'trash');
      trashKinds.element.hidden = !inTrash;
      categoryFilter.element.hidden = manageButton.hidden = inTrash;
      categoryFilter.set([]);
      resetList();
      refresh();
    };
    // [검색] [필터] [분류]: 분류는 만들기·이름·순서·지우기 창을 연다.
    const manage = node('button', null, 'ui-tool');
    manage.type = 'button';
    manage.setAttribute('aria-haspopup', 'dialog');
    manage.setAttribute('aria-label', '분류 관리');
    manage.append(iconPath('ui-icon', 'M4 4h7l9 9-7 7-9-9zM8 8h.01'), '분류');
    manage.addEventListener('click', () => categoryDialog.open());
    manageButton = manage;
    saved.append(views.element, trashKinds.element, controls(search, categoryFilter.element, manage));
  }
  saved.append(scroll);
  if (!quick) {
    const all = node('a', '전체 보기', 'clipboard-all');
    all.href = historyUrl;
    saved.append(all);
  }
  element.append(head, saved);
  if (detail) element.append(detail.element, categoryDialog.element);

  let disposed = false, running = false, pending = false;
  let writing = false, shown = null;
  let request, write, channel, revision = 0, searchTimer;
  const rowTimers = new Map();
  const preview = createRowPreview();
  const linkFiles = createFileLinks(client);
  function resetList() {
    revision++;
    request?.abort();
    clearTimeout(searchTimer);
    searchTimer = null;
    shown = null;
    list.replaceChildren();
    loadedAt = null;
    preview.reset();
    for (const timer of rowTimers.values()) clearTimeout(timer);
    rowTimers.clear();
    copyMessage.textContent = '';
    loadNotice.clear();
    listStatus.textContent = '';
  }
  const whereOf = row => [row.browser, row.os].filter(Boolean).join(' · ') ||
    (row.source && Object.hasOwn(sourceLabels, row.source) ? sourceLabels[row.source] : '');

  // 상세 창: 타이틀·분류·원문 수정. 휴지통·보관본은 읽기만.
  function createDetail() {
    const dialog = node('dialog', null, 'clipboard-detail');
    const heading = node('h2', '클립보드 항목');
    heading.id = 'clipboard-detail-heading';
    dialog.setAttribute('aria-labelledby', heading.id);
    const top = node('div', null, 'clipboard-detail-head');
    let busy = false, openRow = null;
    top.append(heading, action('닫기', () => { if (!busy) dialog.close(); }));
    const edit = node('form', null, 'clipboard-edit');
    const titleInput = node('input', null, 'control');
    titleInput.name = 'title';
    titleInput.maxLength = 60;
    const category = node('select', null, 'control');
    const content = node('textarea', null, 'control clipboard-edit-input');
    content.rows = 8;
    const labelled = (label, control) => {
      const wrap = node('label', null, 'clipboard-edit-field');
      wrap.append(node('span', label), control);
      return wrap;
    };
    const meta = node('p', null, 'clipboard-edit-meta');
    const picture = node('img', null, 'clipboard-detail-image');
    picture.alt = '';
    const contentField = labelled('원문', content);
    const actions = node('div', null, 'clipboard-detail-actions');
    edit.append(picture, labelled('타이틀', titleInput), labelled('분류', category), contentField, meta, actions);
    const status = node('p', null, 'clipboard-detail-status');
    status.setAttribute('role', 'status');
    dialog.append(top, edit, status);
    const fail = text => { status.dataset.error = 'true'; status.textContent = text; };

    async function run(query, done, failed) {
      if (busy) return;
      busy = true;
      const controls = [...dialog.querySelectorAll('button')];
      controls.forEach(control => { control.disabled = true; });
      status.removeAttribute('data-error');
      status.textContent = '저장 중입니다.';
      try {
        const {data, error} = await query(AbortSignal.timeout(10000));
        if (disposed) return;
        if (error) throw error;
        if (data === false || (Array.isArray(data) && !data.length)) {
          fail('다른 기기에서 이 항목이 바뀌었습니다. 창을 닫고 다시 열어 주세요.');
          refresh();
          return;
        }
        dialog.close();
        notice.ok(done);
        refresh();
      } catch {
        if (!disposed) { fail(failed); refresh(); }
      } finally {
        controls.forEach(control => { control.disabled = false; });
        busy = false;
      }
    }
    const trashedUpdate = (row, trashed) => signal => {
      let query = client.from(table).update({deleted_at:trashed ? new Date().toISOString() : null})
        .eq('user_id', owner).eq('id', row.id);
      query = trashed ? query.is('deleted_at', null) : query.not('deleted_at', 'is', null);
      return query.select('id').abortSignal(signal);
    };
    const archiveMove = (row, trashed) => signal =>
      client.rpc('clipboard_archive_set_trashed', {p_archive_id:row.id, p_trashed:trashed}).abortSignal(signal);

    function fileButton(row, label, save) {
      return action(label, async () => {
        try {
          const done = await takeFile(row, {save});
          status.removeAttribute('data-error');
          status.textContent = done;
        } catch { fail(save ? '파일을 받지 못했습니다.' : '복사하지 못했습니다. 받기를 눌러 주세요.'); }
      });
    }
    function showActions(row) {
      actions.replaceChildren();
      if (row.file_path) {
        if (isImage(row)) actions.append(fileButton(row, '복사', false));
        actions.append(fileButton(row, '받기', true));
      } else actions.append(action('복사', async () => {
        try {
          await navigator.clipboard.writeText(content.value);
          status.removeAttribute('data-error');
          status.textContent = '원문을 복사했습니다.';
        } catch { fail('클립보드에 쓰지 못했습니다. 브라우저 권한을 확인해 주세요.'); }
      }));
      if (mode === 'archive') {
        actions.append(action('보관본 삭제', () => void run(archiveMove(row, true), '보관본을 휴지통으로 옮겼습니다.', '보관본을 옮기지 못했습니다.')));
      } else if (mode === 'archive-trash') {
        actions.append(action('보관함으로 복원', () => void run(archiveMove(row, false), '보관함으로 복원했습니다.', '보관본을 복원하지 못했습니다.')));
      } else if (row.deleted_at) {
        actions.append(action('복원', () => void run(trashedUpdate(row, false), '복원했습니다.', '복원하지 못했습니다.')));
      } else {
        actions.append(action('휴지통으로 이동', () => void run(trashedUpdate(row, true), '휴지통으로 옮겼습니다.', '옮기지 못했습니다.')));
        const keep = action(row.archived ? '보관됨' : '보관함에 저장', () => void run(
          signal => client.rpc('archive_clipboard_item', {item_id:row.id}).abortSignal(signal),
          '보관함에 저장했습니다.', '보관하지 못했습니다.'));
        keep.disabled = Boolean(row.archived);
        const save = action('저장', null, true);
        save.type = 'submit';
        actions.append(keep, save);
      }
    }
    edit.addEventListener('submit', event => {
      event.preventDefault();
      const row = openRow;
      if (!row || mode !== 'all' || row.deleted_at) return;
      const value = content.value;
      if (!value.trim() || bytes.encode(value).length > maxSize) {
        fail('빈 내용은 저장할 수 없으며, 최대 32KB까지 저장할 수 있습니다.');
        return;
      }
      // 원문을 건드리지 않았으면 줄바꿈까지 저장된 그대로 보냄 (textarea는 CRLF를 LF로 바꿈)
      const kept = value === row.content.replace(/\r\n?/g, '\n') ? row.content : value;
      void run(signal => client.rpc('save_clipboard_item', {
        p_item_id:row.id, p_title:titleInput.value.trim(), p_category:category.value || null,
        p_content:kept, p_updated_at:row.updated_at,
      }).abortSignal(signal), '저장했습니다.', '저장하지 못했습니다. 다시 시도해 주세요.');
    });
    dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    dialog.addEventListener('close', () => {
      openRow = null;
      picture.removeAttribute('src');
      titleInput.value = content.value = '';
      actions.replaceChildren();
      status.textContent = '';
      status.removeAttribute('data-error');
    });
    return {
      element: dialog,
      open(row) {
        openRow = row;
        const editable = mode === 'all' && !row.deleted_at;
        category.replaceChildren(...[{key:'', name:uncategorized}, ...categories].map(item => {
          const option = node('option', item.name);
          option.value = item.key;
          return option;
        }));
        category.value = categoryOf(row, categories)?.key ?? '';
        titleInput.value = row.insight?.title ?? '';
        content.value = row.content;
        // 파일 항목의 원문은 파일 이름이다.
        contentField.firstElementChild.textContent = row.file_path ? '파일 이름' : '원문';
        content.rows = row.file_path ? 2 : 8;
        picture.hidden = !(row.url && isImage(row));
        if (!picture.hidden) picture.src = row.url;
        titleInput.readOnly = content.readOnly = !editable;
        category.disabled = !editable;
        meta.textContent = [time.format(new Date(row.created_at)), whereOf(row)].filter(Boolean).join(' · ');
        status.textContent = '';
        showActions(row);
        dialog.showModal();
      },
    };
  }
  function copyFeedback(showIcon) {
    const feedback = node('span', null, 'clipboard-copy-feedback');
    feedback.setAttribute('aria-hidden', 'true');
    if (showIcon) feedback.append(iconPath('clipboard-copy-icon', 'M8 8h12v12H8zM16 8V4H4v12h4'));
    feedback.append(iconPath('clipboard-copy-check', CHECK_ICON));
    return feedback;
  }
  async function archive(row) {
    const {data, error} = await client.rpc('archive_clipboard_item', {item_id:row.id});
    if (error || data !== true) throw error || new Error('Item unavailable');
  }
  // 밀어서 보관(왼쪽)·휴지통(오른쪽). 5초 동안 되돌리기를 띄우고, 그 뒤에 실제로 저장함.
  const undoDelay = 5000;
  const pendingTrash = new Set();
  let pendingMove = null;
  async function commitMove(move) {
    clearTimeout(move.timer);
    if (pendingMove === move) { pendingMove = null; notice.endUndo(); }
    try {
      if (move.op === 'archive') {
        await archive(move.row);
        move.row.archived = true;
      } else {
        const {data, error} = await client.from(table).update({deleted_at:new Date().toISOString()})
          .eq('user_id', owner).eq('id', move.row.id).is('deleted_at', null).select('id');
        if (error) throw error;
        if (!data?.length) throw new Error('Item changed');
      }
    } catch {
      if (!disposed) {
        notice.bad(move.op === 'archive' ? '보관하지 못했습니다.' : '휴지통으로 옮기지 못했습니다.');
      }
    } finally {
      pendingTrash.delete(move.row.id);
      if (!disposed) refresh();
    }
  }
  function queueMove(row, op) {
    if (pendingMove) void commitMove(pendingMove);
    if (op === 'archive' && row.archived) {
      copyMessage.textContent = '이미 보관한 항목입니다.';
      return;
    }
    const move = {row, op};
    move.timer = setTimeout(() => void commitMove(move), undoDelay);
    pendingMove = move;
    if (op === 'trash') {
      pendingTrash.add(row.id);
      list.querySelector(`[data-row-id="${CSS.escape(row.id)}"]`)?.setAttribute('hidden', '');
    }
    notice.undo(op === 'archive' ? '보관함에 저장합니다.' : '휴지통으로 옮겼습니다.', cancelMove);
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
    notice.endUndo();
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
    if (op === 'trash') {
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

  function createRow(row) {
    const entry = node('li', null, 'clipboard-row');
    entry.dataset.rowId = row.id;
    const file = Boolean(row.file_path);
    const copyLabel = file && !isImage(row) ? '파일 받기' : '항목 복사';
    const text = node('span', row.content, 'clipboard-text');
    const itemTitle = row.insight?.title?.trim();
    const heading = itemTitle && itemTitle !== row.content.trim().replace(/\s+/g, ' ')
      ? node('span', itemTitle, 'clipboard-title') : null;
    const stamp = node('time', relativeTime(row.created_at), 'clipboard-date');
    stamp.title = time.format(new Date(row.created_at)) + ' KST';
    stamp.dataset.relative = row.created_at;
    stamp.dateTime = row.created_at;
    const copy = action(null, async () => {
      if (copy.hasAttribute('data-copy-pending')) return;
      copy.setAttribute('data-copy-pending', '');
      try {
        const done = file ? await takeFile(row) : await navigator.clipboard.writeText(row.content).then(() => '복사했습니다.');
        if (disposed || !copy.isConnected) return;
        clearTimeout(rowTimers.get(copy));
        copy.setAttribute('data-copied', '');
        copy.setAttribute('aria-label', '복사 완료');
        copyMessage.textContent = done;
        rowTimers.set(copy, setTimeout(() => {
          copy.removeAttribute('data-copied');
          copy.setAttribute('aria-label', copyLabel);
          rowTimers.delete(copy);
          if (!rowTimers.size) copyMessage.textContent = '';
        }, 1500));
      } catch {
        if (!disposed && copy.isConnected) {
          notice.bad(file ? '파일을 가져오지 못했습니다. 연필 버튼에서 받기를 눌러 주세요.' : '클립보드에 쓰지 못했습니다. 브라우저 권한을 확인해 주세요.');
        }
      } finally {
        copy.removeAttribute('data-copy-pending');
      }
    });
    copy.classList.add('clipboard-copy');
    copy.setAttribute('aria-label', copyLabel);
    const body = node('span', null, 'clipboard-row-body');
    const meta = node('span', null, 'clipboard-row-meta');
    meta.append(stamp);
    // 분류 하나를 골라 본 게 아니면(전체·대시보드·휴지통) 분류를 시간 옆에 적음
    if (!quick || selected === null) {
      const category = categoryOf(row, categories);
      if (category) meta.append(node('span', category.name, 'clipboard-source'));
    }
    const where = whereOf(row);
    if (where) meta.append(node('span', where, 'clipboard-source'));
    if (file) meta.append(node('span', fileSize(row.file_size), 'clipboard-source'));
    if (mode === 'trash') {
      const left = Math.ceil((Date.parse(row.deleted_at) + trashDays * 864e5 - Date.now()) / 864e5);
      const removed = node('time', left > 0 ? left + '일 뒤 삭제' : '곧 삭제', 'clipboard-source');
      removed.dateTime = row.deleted_at;
      meta.append(removed);
    }
    if (file && row.url && isImage(row)) {
      const thumb = node('img', null, 'clipboard-thumb');
      thumb.src = row.url;
      thumb.alt = '';
      thumb.loading = 'lazy';
      thumb.draggable = false;
      body.append(thumb);
    }
    if (heading) body.append(heading);
    body.append(text, meta);
    copy.append(body, copyFeedback(quick));
    if (!file) preview.bind(copy, row.content);
    entry.append(copy);
    if (quick) {
      const editable = mode === 'all';
      const expand = action(null, () => detail.open(row));
      expand.classList.add('clipboard-archive-action');
      expand.title = editable ? '수정' : '원문 보기';
      expand.setAttribute('aria-label', expand.title);
      expand.append(iconPath('clipboard-archive-icon', editable
        ? 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4' : 'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4'));
      entry.append(expand);
      if (mode === 'all') wrapSwipe(entry, row);
    }
    return entry;
  }

  // 분류를 고르면 다시 읽지 않고 그 분류만 그린다.
  function pickCategory(key) {
    if (selected === key) return;
    selected = key;
    render(latest);
  }
  function drawFilter(rows) {
    const keyOf = value => value === '*' ? null : value;
    const groups = [{label:'분류', active:selected !== null, onPick:value => pickCategory(keyOf(value)),
      options:categoryTabs(rows, categories, selected).map(tab => ({value:tab.key ?? '*', label:`${tab.name} ${tab.count}`, pressed:tab.key === selected}))}];
    categoryFilter.set(groups);
  }

  function render(rows) {
    latest = rows;
    const visible = rows.filter(row => !pendingTrash.has(row.id));
    const split = quick && (mode === 'all' || mode === 'archive');
    // 지운 분류를 고른 채였으면 전체로
    if (selected && !categories.some(c => c.key === selected)) selected = null;
    const shownRows = split ? rowsIn(visible, categories, selected) : visible;
    // 바뀐 것이 없으면 다시 그리지 않음 (밀던 줄·복사 표시가 풀리지 않게)
    const next = JSON.stringify([mode, selected, categories.map(c => [c.key, c.name]), visible.map(row =>
      [row.id, row.content, row.updated_at, row.deleted_at, row.archived, row.insight?.category, row.insight?.title, row.file_path, Boolean(row.url)])]);
    if (next !== shown) {
      shown = next;
      preview.reset();
      for (const timer of rowTimers.values()) clearTimeout(timer);
      rowTimers.clear();
      copyMessage.textContent = '';
      for (const observer of swipeObservers) observer.disconnect();
      swipeObservers.clear();
      const entries = node('ul', null, 'clipboard-list');
      entries.append(...shownRows.map(createRow));
      if (split) {
        const main = node('div', null, 'clipboard-main');
        main.append(entries);
        if (visible.length && !shownRows.length) main.append(node('p', '이 분류에는 항목이 없습니다.', 'clipboard-list-status'));
        list.replaceChildren(main);
        drawFilter(visible);
      } else list.replaceChildren(entries);
      alignTracks();
    }
    listStatus.textContent = visible.length ? '' : term ? '검색 결과가 없습니다.' :
      mode === 'trash' ? '휴지통이 비어 있습니다.' :
      mode === 'archive' ? '아직 보관한 항목이 없습니다.' :
      mode === 'archive-trash' ? '휴지통에 보관본이 없습니다.' : '목록이 비었습니다.';
  }

  // 검색·보관 휴지통 RPC는 한 번에 101개까지라 나눠 읽음
  async function readChunks(fn, args, max, signal) {
    const rows = [];
    while (rows.length < max) {
      const size = Math.min(101, max - rows.length);
      const {data, error} = await client.rpc(fn, {...args, p_offset:rows.length, p_limit:size}).abortSignal(signal);
      if (error) throw error;
      rows.push(...(data ?? []).map(row => row.item));
      if ((data ?? []).length < size) break;
    }
    return rows;
  }
  // 띄어 쓴 단어가 모두 있는 항목. 단어마다 DB 검색을 하고, 분류 이름이 맞는 항목을 더한다.
  async function searchRows(view, search, signal) {
    const max = screenLimit;
    const words = search.split(/\s+/).filter(Boolean).slice(0, 8);
    const keys = words.map(word => categoryKeys(word, categories));
    const itemId = row => view === 'archive' || view === 'archive-trash' ? row.clipboard_item_id : row.id;
    // 분류 이름은 DB 검색에 없어서, 맞는 분류가 있으면 이 보기의 목록을 읽어 분류를 붙여 본다.
    let listed = [], insights = new Map();
    if (keys.some(found => found.length)) {
      listed = await readRows(view, '', signal);
      insights = await loadInsights(client, listed.map(itemId), signal);
    }
    const lists = await Promise.all(words.map(async (word, index) => {
      const hits = await (view === 'archive-trash'
        ? readChunks('clipboard_archive_trash_page', {p_term:word}, max, signal)
        : readChunks('search_clipboard_items', {p_view:view, p_term:word}, max, signal));
      return [...hits, ...listed.filter(row => keys[index].includes(insights.get(itemId(row))?.category))];
    }));
    return rowsInAll(lists, view === 'archive' ? 'archived_at' : view === 'all' ? 'created_at' : 'deleted_at');
  }
  async function readRows(view, search, signal) {
    const max = quick ? screenLimit : dashboardPageSize;
    if (search) return searchRows(view, search, signal);
    if (view === 'archive-trash') return readChunks('clipboard_archive_trash_page', {p_term:''}, max, signal);
    const archived = view === 'archive';
    const orderColumn = archived ? 'archived_at' : view === 'trash' ? 'deleted_at' : 'created_at';
    let query = client.from(archived ? archiveTable : table).select(archived ? archiveColumns : itemColumns)
      .eq('user_id', owner).order(orderColumn, {ascending:false}).order('id', {ascending:false});
    query = view === 'trash' ? query.not('deleted_at', 'is', null) : query.is('deleted_at', null);
    const {data, error} = await query.range(0, max - 1).abortSignal(signal);
    if (error) throw error;
    return data ?? [];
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
    if (!loadedAt) loadNotice.busy('목록을 불러오는 중입니다.');
    do {
      pending = false;
      const current = revision;
      const view = mode;
      const controller = request = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const [rows, loaded] = await Promise.all([
          readRows(view, term, controller.signal),
          // 분류 목록을 못 읽어도 항목은 보여 줌
          loadCategories(client, controller.signal).catch(() => categories),
        ]);
        const byArchive = view === 'archive' || view === 'archive-trash';
        const itemId = row => byArchive ? row.clipboard_item_id : row.id;
        const insights = await loadInsights(client, rows.map(itemId), controller.signal);
        for (const row of rows) row.insight = insights.get(itemId(row)) ?? null;
        // 주소를 못 받아도 이름은 보여 줌
        await linkFiles(rows).catch(() => {});
        if (view === 'all' && rows.length) {
          const kept = new Set();
          for (let i = 0; i < rows.length; i += 150) {
            const {data, error} = await client.rpc('clipboard_archive_states', {
              source_ids:rows.slice(i, i + 150).map(row => row.id), archive_ids:[],
            }).abortSignal(controller.signal);
            if (error) break;
            for (const state of data ?? []) kept.add(state.clipboard_item_id);
          }
          for (const row of rows) row.archived = kept.has(row.id);
        }
        if (!disposed && current === revision) {
          categories = loaded;
          render(rows);
          loadedAt = new Date();
          loadNotice.clear();
        }
      } catch {
        if (!disposed && current === revision) {
          listStatus.textContent = '';
          loadNotice.bad('목록을 불러오지 못했습니다.' + (quick && loadedAt ? ` ${staleTime.format(loadedAt)} 기준으로 표시합니다.` : ''));
        }
      } finally {
        clearTimeout(timeout);
      }
    } while (pending && !disposed && !searchTimer);
    running = false;
    if (!disposed) refreshButton.setBusy(false);
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const viaPaste = pasted;
    pasted = false;
    if (disposed || writing) return;
    const content = field.value;
    if (!content.trim()) return;
    if (bytes.encode(content).length > maxSize) {
      notice.bad('한 번에 32KB까지 저장할 수 있습니다.'); return;
    }
    writing = true;
    send.disabled = true;
    notice.busy('저장 중');
    write = new AbortController();
    try {
      const {error} = await client.from(table).insert({content, ...browserDetails()}).abortSignal(write.signal);
      if (error) throw error;
      if (!disposed) {
        // 저장하는 동안 이어 붙인 글이 있으면 보낸 부분만 지우고 새로 넣은 글만 남긴다.
        if (field.value === content) field.value = '';
        else if (field.value.startsWith(content)) field.value = field.value.slice(content.length).replace(/^\n+/, '');
        notice.ok(field.value ? '저장했습니다. 남은 입력은 Enter로 저장하세요.' : '저장했습니다.');
        selected = null;
        if (viaPaste && paste) paste.showSaved();
        else showSaved(true);
        refresh();
      }
    } catch {
      if (!disposed) {
        notice.bad('저장하지 못했습니다. Enter로 다시 시도하세요.');
      }
    } finally {
      writing = false;
      syncSend();
    }
  });
  function syncSend() { send.disabled = writing || !field.value.trim(); }
  // 붙여넣거나 끌어 놓은 이미지·파일은 바로 저장한다.
  async function saveFiles(files) {
    if (disposed || writing || !files.length) return;
    if (files.some(file => !file.size || file.size > maxFileSize)) {
      notice.bad('파일은 하나에 50MB까지, 빈 파일은 저장할 수 없습니다.'); return;
    }
    writing = true;
    send.disabled = true;
    notice.busy('저장 중');
    write = new AbortController();
    try {
      for (const file of files) await uploadFile(client, owner, file, browserDetails(), write.signal);
      if (!disposed) {
        notice.ok('저장했습니다.');
        selected = null;
        if (paste) paste.showSaved();
        else showSaved(true);
      }
    } catch {
      if (!disposed) notice.bad('파일을 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      writing = false;
      syncSend();
      if (!disposed) refresh();
    }
  }
  const hasFiles = event => [...(event.dataTransfer?.types ?? [])].includes('Files');
  element.addEventListener('dragover', event => { if (hasFiles(event)) event.preventDefault(); });
  element.addEventListener('drop', event => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    void saveFiles([...event.dataTransfer.files]);
  });
  field.addEventListener('input', () => {
    syncSend();
    showSaved(false);
    // 새 글이 들어오면 앞의 '저장했습니다'는 지운다(아직 저장 전인 글로 오해하지 않게).
    notice.clear('ok');
  });
  field.addEventListener('paste', event => {
    const files = pastedFiles(event.clipboardData);
    if (files.length) {
      event.preventDefault();
      void saveFiles(files);
      return;
    }
    const text = event.clipboardData?.getData('text/plain');
    if (!text) return;
    event.preventDefault();
    field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
    savePasted();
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
    paste?.dispose();
    clearTimeout(savedTimer);
    if (pendingMove) void commitMove(pendingMove);
    for (const observer of swipeObservers) observer.disconnect();
    trackResize?.disconnect();
    clearInterval(relativeTimer);
    disposed = true;
    preview.dispose();
    request?.abort();
    write?.abort();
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
