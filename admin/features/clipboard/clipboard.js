// 클립보드 화면과 대시보드 칸의 조립: 틀, 보기·검색·분류 고르기, 목록 다시 읽기와 그리기, 실시간 알림.
// 입력칸은 clipboard-input.js, 줄은 clipboard-row.js, 옮기기와 되돌리기는 row-moves.js, 상세 창은 item-detail.js.
import { categoryTabs, loadCategories, rowsIn } from './clipboard-data.js';
import { createListLoader } from './clipboard-reads.js';
import { createWrites } from './clipboard-writes.js';
import { createClipboardInput } from './clipboard-input.js';
import { createRows } from './clipboard-row.js';
import { createRowMoves } from './row-moves.js';
import { createItemDetail } from './item-detail.js';
import { createCategoryDialog } from './clipboard-categories.js';
import { staleTime } from './clipboard-time.js';
import { createRefreshButton } from '../../design/refresh-button.js';
import { chips, controls, el, empty, filter, icon, pageHead, searchBox } from '../../design/ui.js';
import { createNotice } from '../../design/notice.js';

// 대시보드 카드는 안에서 스크롤해 최근 항목을 더 봄
const dashboardPageSize = 20;
// 클립보드 화면은 분류별로 골라 볼 수 있게 한 번에 읽음
const screenLimit = 500;

export function mountClipboard(client, owner, {quick = false, historyUrl = '/clipboard/', watchChanges} = {}) {
  // 클립보드 화면은 공통 카드, 대시보드 칸은 대시보드 틀(workspace-section) 그대로.
  const element = el('section', null, quick ? 'ui-card clipboard-card' : 'workspace-section clipboard-card');
  element.id = 'clipboard';
  element.setAttribute('aria-labelledby', 'clipboard-heading');
  const title = quick ? null : el('h2', '클립보드');
  const head = el('div', null, 'workspace-section-head');
  let loadedAt = null;
  const refreshButton = createRefreshButton('클립보드 새로고침');
  refreshButton.element.addEventListener('click', () => refresh(true));
  // 안내는 로고 옆 말풍선. 목록 읽기 실패는 다시 읽히면 지워지게 따로 둔다.
  const notice = createNotice(element), loadNotice = createNotice(element);
  const writes = createWrites(client, owner);
  const input = createClipboardInput({client, owner, writes, notice, dropTarget:element, withPaste:quick,
    onSaved() { selected = null; }, refresh:() => refresh(), isDisposed:() => disposed});
  if (title) head.append(title);
  // 클립보드 화면의 첫 줄: [붙여넣기] [입력칸] [새로고침]. 화면 제목(h1)은 공통 제목 줄에 남는다.
  const pageTitle = quick ? pageHead('클립보드', {actions:[refreshButton.element]}) : null;
  (pageTitle?.heading ?? title).id = 'clipboard-heading';
  if (quick) head.append(input.pasteButton, input.form, pageTitle.actions);
  else head.append(input.form, refreshButton.element);

  // 목록 상자: 화면에서는 왼쪽 분류 목록 + 항목 ul, 대시보드에서는 ul 하나가 들어간다.
  const list = el('div', null, 'clipboard-body');
  const listStatus = empty('');
  listStatus.setAttribute('role', 'status');
  const copyMessage = el('p', null, 'clipboard-copy-message');
  copyMessage.setAttribute('role', 'status');
  const saved = el('section', null, 'clipboard-saved');
  saved.setAttribute('aria-label', '저장한 항목');
  const scroll = el('div', null, 'clipboard-scroll');
  scroll.append(listStatus, copyMessage, list);

  // 보기: 전체(all) · 보관함(archive) · 휴지통(trash) · 휴지통의 보관본(archive-trash)
  // selected: 왼쪽에서 고른 분류. null은 전체, ''은 분류 전
  let mode = 'all', term = '', categories = [], selected = null, latest = [], categoryDialog, manageButton, setView = () => {};
  const moves = createRowMoves({list, writes, notice, isDisposed:() => disposed, refresh:() => refresh()});
  const detail = quick ? createItemDetail({writes, moves, notice, getView:() => mode, getCategories:() => categories,
    refresh:() => refresh(), isDisposed:() => disposed}) : null;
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
    categoryDialog = createCategoryDialog(client, {notice, getCategories:() => categories, onChange:async () => {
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
    const manage = el('button', null, 'ui-tool');
    manage.type = 'button';
    manage.setAttribute('aria-haspopup', 'dialog');
    manage.setAttribute('aria-label', '분류 관리');
    manage.append(icon('M4 4h7l9 9-7 7-9-9zM8 8h.01'), '분류');
    manage.addEventListener('click', () => categoryDialog.open());
    manageButton = manage;
    saved.append(views.element, trashKinds.element, controls(search, categoryFilter.element, manage));
  }
  saved.append(scroll);
  if (!quick) {
    const all = el('a', '전체 보기', 'clipboard-all');
    all.href = historyUrl;
    saved.append(all);
  }
  element.append(head, saved);
  if (detail) element.append(detail.element, categoryDialog.element);

  let disposed = false, running = false, pending = false;
  let shown = null, request, channel, revision = 0, searchTimer;
  const rowViews = createRows({list, copyMessage, notice, quick, isDisposed:() => disposed,
    onOpen:row => detail.open(row), onMove:moves.queue});
  const loadList = createListLoader(client, owner, {max:quick ? screenLimit : dashboardPageSize, getCategories:() => categories});
  function resetList() {
    revision++;
    request?.abort();
    clearTimeout(searchTimer);
    searchTimer = null;
    shown = null;
    list.replaceChildren();
    loadedAt = null;
    rowViews.reset();
    loadNotice.clear();
    listStatus.textContent = '';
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
    const visible = rows.filter(row => !moves.isHidden(row));
    const split = quick && (mode === 'all' || mode === 'archive');
    // 지운 분류를 고른 채였으면 전체로
    if (selected && !categories.some(c => c.key === selected)) selected = null;
    const shownRows = split ? rowsIn(visible, categories, selected) : visible;
    // 바뀐 것이 없으면 다시 그리지 않음 (밀던 줄·복사 표시가 풀리지 않게)
    const next = JSON.stringify([mode, selected, categories.map(c => [c.key, c.name]), visible.map(row =>
      [row.id, row.content, row.updated_at, row.deleted_at, row.archived, row.insight?.category, row.insight?.title, row.file_path, Boolean(row.url)])]);
    if (next !== shown) {
      shown = next;
      rowViews.reset();
      rowViews.stopSwipes();
      const entries = el('ul', null, 'clipboard-list');
      // 분류 하나를 골라 본 게 아니면(전체·대시보드·휴지통) 분류를 시간 옆에 적음
      const showCategory = !quick || selected === null;
      entries.append(...shownRows.map(row => rowViews.create(row, {view:mode, categories, showCategory})));
      if (split) {
        const main = el('div', null, 'clipboard-main');
        main.append(entries);
        if (visible.length && !shownRows.length) main.append(empty('이 분류에는 항목이 없어요.'));
        list.replaceChildren(main);
        drawFilter(visible);
      } else list.replaceChildren(entries);
      rowViews.align();
    }
    listStatus.textContent = visible.length ? '' : term ? '찾는 항목이 없어요.' :
      mode === 'trash' ? '휴지통이 비어 있어요.' :
      mode === 'archive' ? '아직 보관한 항목이 없어요.' :
      mode === 'archive-trash' ? '휴지통에 보관본이 없어요.' : '아직 저장한 항목이 없어요.';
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
    if (!loadedAt) loadNotice.busy('불러오는 중…');
    do {
      pending = false;
      const current = revision;
      const view = mode;
      const controller = request = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const {rows, categories:loaded} = await loadList(view, term, controller.signal);
        if (!disposed && current === revision) {
          categories = loaded;
          render(rows);
          loadedAt = new Date();
          loadNotice.clear();
        }
      } catch {
        if (!disposed && current === revision) {
          listStatus.textContent = '';
          loadNotice.bad('목록을 불러오지 못했어요.' + (quick && loadedAt ? ` ${staleTime.format(loadedAt)} 기준으로 보여 줘요.` : ''));
        }
      } finally {
        clearTimeout(timeout);
      }
    } while (pending && !disposed && !searchTimer);
    running = false;
    if (!disposed) refreshButton.setBusy(false);
  }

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
  const flushMove = () => { if (document.visibilityState !== 'visible') moves.flush(); };
  document.addEventListener('visibilitychange', flushMove);
  // 상대 시간("5분 전")은 1분마다 다시 씀
  const relativeTimer = setInterval(rowViews.updateTimes, 60000);
  window.addEventListener('pagehide', moves.flush);
  refresh();
  connect();

  return {element, head:pageTitle?.element ?? null, dispose() {
    moves.flush();
    rowViews.stopSwipes();
    moves.endUndo();
    detail?.close();
    categoryDialog?.close();
    clearInterval(relativeTimer);
    disposed = true;
    rowViews.dispose();
    request?.abort();
    input.dispose();
    clearTimeout(searchTimer);
    document.removeEventListener('visibilitychange', resume);
    document.removeEventListener('visibilitychange', flushMove);
    window.removeEventListener('pagehide', moves.flush);
    window.removeEventListener('online', resume);
    window.removeEventListener('focus', resume);
    stopWatching?.();
    if (channel) void client.removeChannel(channel).catch(() => {});
  }};
}
