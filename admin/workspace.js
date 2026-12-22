import { authOptions, isOneTime } from './auth-session.js';
import { mountDashboardLayout } from './dashboard-layout.js';
import { mountParcelTracker } from './parcel-tracker.js';
import { mountActivityTracker } from './activity-tracker.js';
import { mountRecordGarden } from './record-garden.js';
import { createClient } from './vendor/editor-deps.js';
import { readPipelineStatus, openPipelineDetail } from './pipeline-monitor.js';
import { pipelineCollectionSources } from './collection-sources.js';
import { readDbMonitorRows } from './db-monitor.js';
import { createCollectionMonitor } from './collection-monitor.js';
import { createCollectionFlow, readFlow } from './collection-flow.js';
import { modelCollectionSources } from './model-collection-source.js';
import { createQuotaCard } from './quota-card.js';
import { mountClipboard } from './clipboard.js';
import { mountTimeline } from './timeline.js';
import { mountItems } from './items.js';
import { mountHomeManager } from './home-manager.js';

const root = document.querySelector('#private-workspace');
const access = document.querySelector('#access-status');
const { url, key } = document.body.dataset;
const signIn = '/admin/';
const workspaceUrl = '/workspace/';
const quickUrl = '/clipboard/';
const parcelUrl = '/parcels/';
const trackerUrl = '/trackers/';
const collectionUrl = '/collection/';
const timelineUrl = '/timeline/';
const itemsUrl = '/items/';
const homeUrl = '/home-manage/';
const views = new Map([
  ['dashboard', ['대시보드', workspaceUrl]],
  ['timeline', ['타임라인', timelineUrl]],
  ['items', ['물건', itemsUrl]],
  ['parcels', ['택배 추적', parcelUrl]],
  ['tracker', ['기록 잔디', trackerUrl]],
  ['collection', ['데이터 수집 관제', collectionUrl]],
  ['clipboard', ['클립보드', quickUrl]],
  ['editor', ['글 관리', '/admin/?view=editor']],
  ['home', ['홈 관리', homeUrl]],
]);
const returnKey = 'data-notes-return-to-workspace-view';
function locationView(url = new URL(location.href)) {
  if (url.origin !== location.origin) return null;
  const path = url.pathname.replace(/\/$/, '') + '/';
  if (path === workspaceUrl) return 'dashboard';
  if (path === quickUrl) return 'clipboard';
  if (path === parcelUrl) return 'parcels';
  if (path === trackerUrl) return 'tracker';
  if (path === collectionUrl) return 'collection';
  if (path === timelineUrl) return 'timeline';
  if (path === itemsUrl) return 'items';
  if (path === homeUrl) return 'home';
  const view = url.searchParams.get('view');
  if (path === signIn && view === 'editor') return view;
  return null;
}
let trackerView, clipboard, client, owner, activeView, trackerLocation = null, version = 0, quotaRequest, dashboardRequest, refreshing, freshnessTimer;
let viewRoot, cardPanel, cardView, menu, navHandler, historyHandler, editorListDirty = true, closed = false;
const draftPanels = new Map();
let clipboardChannel, clipboardConnection;
const clipboardWatchers = new Set();

function watchClipboard(refresh, connectionChanged) {
  const watcher = {refresh, connectionChanged};
  clipboardWatchers.add(watcher);
  if (!clipboardChannel) {
    clipboardChannel = client.channel('clipboard:' + owner, {config:{private:true}});
    clipboardChannel.on('broadcast', {event:'changed'}, () => {
      for (const listener of clipboardWatchers) listener.refresh();
    }).subscribe(state => {
      clipboardConnection = state;
      for (const listener of clipboardWatchers) listener.connectionChanged(state);
    });
  } else if (clipboardConnection) connectionChanged(clipboardConnection);
  return () => { clipboardWatchers.delete(watcher); };
}

function el(tag, content, className) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (content) result.textContent = content;
  return result;
}
function button(text) {
  const b = el('button', text, 'button');
  b.type = 'button';
  return b;
}
function link(text, href, primary = false) {
  const a = el('a', text, primary ? 'button button-primary' : 'button');
  a.href = href;
  return a;
}
function dashboardTile(section) {
  const tile = el('div', null, 'workspace-tile');
  const heading = section.querySelector('h2');
  heading.classList.add('workspace-tile-label');
  tile.append(section, heading);
  return tile;
}
function disposeCards() {
  pipelinePanel?.dispose();
  pipelinePanel = null;
  trackerView?.dispose();
  trackerView = null;
  version++;
  quotaRequest?.abort();
  dashboardRequest?.abort();
  dashboardRequest = null;
  clipboard?.dispose();
  clipboard = null;
  clearInterval(freshnessTimer);
  cardPanel = null;
}
function clear() {
  disposeCards();
  if (clipboardChannel) {
    const channel = clipboardChannel;
    clipboardChannel = clipboardConnection = null;
    void client.removeChannel(channel).catch(() => {});
  }
  clipboardWatchers.clear();
  owner = null;
  activeView = null;
  root.hidden = true;
  root.removeEventListener('click', navHandler);
  window.removeEventListener('popstate', historyHandler);
  for (const panel of draftPanels.values()) panel.controller?.dispose();
  draftPanels.clear();
  root.replaceChildren();
}
function requireLogin(remember = true) {
  if (closed) return;
  closed = true;
  try {
    if (remember) sessionStorage.setItem(returnKey, locationView() || 'dashboard');
    else sessionStorage.removeItem(returnKey);
  } catch {}
  clear();
  location.replace(remember ? signIn : signIn + '?signed_out=1');
}
async function showWorkspace() {
  const { data: auth, error } = await client.auth.getUser();
  if (closed) return;
  if (error && ![401,403].includes(error.status) && error.name !== 'AuthSessionMissingError') {
    access.replaceChildren('로그인 상태를 확인하지 못했습니다. ', link('로그인 화면', signIn));
    return;
  }
  if (!auth?.user) { requireLogin(); return; }
  if (auth.user.app_metadata?.blog_admin !== true) {
    clear();
    access.replaceChildren('이 계정에는 작업공간 권한이 없습니다.');
    const other = button('다른 계정으로 로그인');
    other.addEventListener('click', async () => {
      const result = await client.auth.signOut({scope:'local'});
      if (result.error) access.firstChild.textContent = '로그아웃에 실패했습니다. 다시 시도해 주세요. ';
    });
    access.append(' ',other);
    return;
  }
  owner = auth.user.id;
  let initial = locationView() || 'dashboard';
  try {
    const returnTo = sessionStorage.getItem(returnKey);
    const oldClipboard = sessionStorage.getItem('data-notes-return-to-clipboard') === '1';
    sessionStorage.removeItem(returnKey);
    sessionStorage.removeItem('data-notes-return-to-clipboard');
    if (initial === 'dashboard' && returnTo === 'new') {
      location.replace('/admin/?view=new');
      return;
    }
    if (initial === 'dashboard' && views.has(returnTo || (oldClipboard ? 'clipboard' : ''))) {
      initial = returnTo || 'clipboard';
      history.replaceState(history.state, '', views.get(initial)[1]);
    }
  } catch {}

  const toolbar = el('div', null, 'workspace-top');
  const actions = el('div', null, 'workspace-actions');
  const out = button('로그아웃');
  const nav = el('nav', null, 'workspace-nav');
  nav.setAttribute('aria-label', '작업공간 메뉴');
  menu = [...views].map(([name, [label, url]]) => {
    const item = link(label, url);
    item.dataset.workspaceView = name;
    return item;
  });
  nav.append(...menu);
  const passkey = location.origin === 'https://hojinlee.com' && window.PublicKeyCredential && !isOneTime() ? button('패스키 등록') : null;
  actions.append(nav);
  // 자주 안 쓰는 계정 동작은 "더보기" 안으로
  const more = el('details', null, 'workspace-more');
  const moreLabel = el('summary', '더보기', 'button');
  const moreMenu = el('div', null, 'workspace-more-menu');
  if (passkey) moreMenu.append(passkey);
  moreMenu.append(out);
  more.append(moreLabel, moreMenu);
  actions.append(more);
  toolbar.append(actions);
  const note = el('p',null,'workspace-note');
  note.setAttribute('role','status');
  if (isOneTime()) note.textContent = '일회용 로그인 · 이 탭에서만 유지';
  if (passkey) passkey.onclick = async () => {
    passkey.disabled = true;
    try {
      const result = await client.auth.registerPasskey();
      if (result.error || !result.data) throw Error();
      note.textContent = '패스키를 등록했습니다.';
    } catch { note.textContent = '패스키 등록이 완료되지 않았습니다. 다시 시도할 수 있습니다.'; }
    finally { passkey.disabled = false; }
  };
  out.onclick = async () => {
    out.disabled = true;
    try {
      const {error: signOutError} = await client.auth.signOut({scope:'local'});
      if (signOutError) throw signOutError;
    } catch {
      note.textContent = '로그아웃에 실패했습니다. 다시 시도해 주세요.';
      out.disabled = false;
    }
  };

  viewRoot = el('div', null, 'workspace-view');
  root.replaceChildren(toolbar, note, viewRoot);
  access.replaceChildren();
  access.hidden = true;
  root.hidden = false;
  navHandler = event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest('a[href]');
    if (!anchor || anchor.target || anchor.hasAttribute('download')) return;
    const view = !anchor.hash && locationView(new URL(anchor.href));
    if (!view) return;
    event.preventDefault();
    const target = anchor.pathname + anchor.search;
    if (view === activeView && !trackerChanged(view, target)) return;
    history.pushState(null, '', target);
    showView(view, true);
  };
  historyHandler = () => {
    const view = locationView();
    if (view) showView(view, trackerChanged(view, location.pathname + location.search));
  };
  root.addEventListener('click', navHandler);
  window.addEventListener('popstate', historyHandler);
  showView(initial);
}

// 기록 잔디와 연동 설정은 같은 화면 키(tracker)를 쓰고 쿼리로만 갈리므로, 주소가 바뀌었는지도 본다.
function trackerChanged(view, target) {
  return view === 'tracker' && activeView === 'tracker' && target !== trackerLocation;
}

function showView(view, force = false) {
  if (!owner || (activeView === view && !force)) return;
  const focusWasInView = viewRoot.contains(document.activeElement);
  draftPanels.get(activeView)?.controller?.leave();
  if (activeView === 'collection' || activeView === 'tracker' || activeView === 'parcels' || activeView === 'timeline' || activeView === 'items' || activeView === 'home') disposeCards();
  activeView = view;
  trackerLocation = view === 'tracker' ? location.pathname + location.search : null;
  const [label] = views.get(view);
  document.title = label;
  for (const item of menu) {
    if (item.dataset.workspaceView === view) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  if (view === 'editor') showDraftView(view);
  else if (view === 'parcels') {
    disposeCards();
    trackerView = mountParcelTracker(client);
    viewRoot.replaceChildren(trackerView.element);
  }
  else if (view === 'tracker') {
    disposeCards();
    const params = new URL(location.href).searchParams;
    const mount = params.get('view') === 'settings' ? mountActivityTracker : mountRecordGarden;
    trackerView = mount(client, params.get('tracker'));
    viewRoot.replaceChildren(trackerView.element);
  }
  else if (view === 'timeline') {
    disposeCards();
    trackerView = mountTimeline(client);
    viewRoot.replaceChildren(trackerView.element);
  }
  else if (view === 'items') {
    disposeCards();
    trackerView = mountItems(client);
    viewRoot.replaceChildren(trackerView.element);
  }
  else if (view === 'home') {
    disposeCards();
    trackerView = mountHomeManager(client);
    viewRoot.replaceChildren(trackerView.element);
  }
  else if (view === 'collection') showCollection();
  else showCards(view === 'clipboard');
  if (focusWasInView) menu.find(item => item.dataset.workspaceView === view)?.focus({preventScroll:true});
}

function showDraftView(view) {
  let panel = draftPanels.get(view);
  if (!panel) {
    const element = el('section', null, 'workspace-draft');
    element.dataset.editorView = view;
    element.append(el('h1', views.get(view)[0], 'quota-sr-only'), document.querySelector('#draft-panel-template').content.cloneNode(true));
    const account = owner;
    panel = {element, controller:null};
    draftPanels.set(view, panel);
    import('./draft-editor.js').then(({mountDraftEditor}) => {
      if (owner !== account || draftPanels.get(view) !== panel) return;
      panel.controller = mountDraftEditor(element, client, account, view, () => { editorListDirty = true; });
      if (view === 'editor') refreshDraftList(panel);
    }).catch(() => {
      if (draftPanels.get(view) !== panel) return;
      element.querySelector('#draft-status').textContent = '편집기를 열지 못했습니다. 메뉴를 다시 열어 주세요.';
      draftPanels.delete(view);
      activeView = null;
    });
  }
  viewRoot.replaceChildren(panel.element);
  if (view === 'editor' && editorListDirty && panel.controller) refreshDraftList(panel);
}
function refreshDraftList(panel) {
  editorListDirty = false;
  void panel.controller.refresh().then(ok => { if (!ok) editorListDirty = true; });
}

async function readModelQuota({statusOnly = false} = {}) {
  quotaRequest?.abort();
  const request = quotaRequest = new AbortController();
  const timeout = setTimeout(() => request.abort(), 10000);
  try {
    return await client.from('model_quota_latest')
      .select(statusOnly ? 'provider,checked_at' : 'provider,window_minutes,remaining_pct,resets_at,checked_at')
      .abortSignal(request.signal);
  } finally {
    clearTimeout(timeout);
    if (quotaRequest === request) quotaRequest = null;
  }
}

let pipelinePanel;
const collectionDescription = 'AI 사용량, 자동화 작업(n8n·홈서버), DB 예약 작업과 표의 마지막 기록 · KST';
// Quota rows, pipeline jobs and the DB reads are read separately so one failing read keeps the others' rows.
async function readPipelineRows(signal) {
  const [pipeline, db] = await Promise.all([
    readPipelineStatus(client, owner, signal).then(status => pipelineCollectionSources(status), () => null),
    readDbMonitorRows(client, signal).catch(() => ({rows:[], failed:['hojin-apps', 'hojin-dw']})),
  ]);
  const missed = [...(pipeline ? [] : ['자동화 작업 목록']), ...db.failed.map(name => name + ' 예약 작업')];
  return {
    pipeline, db:db.rows, dbFailed:db.failed.length > 0,
    missed,
  };
}
// 한쪽 DB를 못 읽었으면 그 DB의 이전 줄은 남겨 둔다.
function mergeKept(before, fresh, partial) {
  if (!partial) return fresh;
  const keys = new Set(fresh.map(row => row.key));
  return [...fresh, ...before.filter(row => !keys.has(row.key))];
}
function showCollection() {
  disposeCards();
  const current = version;
  const request = new AbortController();
  let closeDetail = () => {};
  const monitor = createCollectionMonitor({description:collectionDescription, onSelect:(row, detail) => {
    closeDetail();
    closeDetail = openPipelineDetail(client, owner, row, detail, () => current === version);
  }});
  pipelinePanel = {dispose() { request.abort(); closeDetail(); }};
  const flow = createCollectionFlow();
  monitor.element.insertBefore(flow.element, monitor.element.querySelector('.collection-monitor-sources'));
  viewRoot.replaceChildren(monitor.element);
  let quotaRows = [];
  let pipelineRows = [], dbRows = [], pipelineReadAt = null;
  let loaded = false;
  let failed = false;
  let pipelineNote = '';
  let busy = true;
  const render = () => {
    const rows = [...modelCollectionSources(quotaRows, loaded, busy), ...pipelineRows, ...dbRows];
    monitor.render(rows, {loaded, busy, failed, note:pipelineNote});
    flow.render(rows, busy && !loaded);
  };
  const load = async () => {
    if (refreshing === current) return;
    refreshing = current;
    busy = true;
    render();
    try {
      const [quota, pipeline, flowMap] = await Promise.all([
        readModelQuota({statusOnly:true}).catch(() => ({error:true})),
        readPipelineRows(request.signal),
        readFlow(client, request.signal).catch(() => null),
      ]);
      if (current !== version) return;
      if (flowMap) flow.setFlow(flowMap);
      else pipeline.missed.push('흐름도 연결 목록');
      // 이번 조회가 실패한 쪽은 이전 기록을 그대로 두고, 실패와 이전 조회 시각을 함께 알린다.
      if (pipeline.pipeline) { pipelineRows = pipeline.pipeline; pipelineReadAt = new Date(); }
      dbRows = mergeKept(dbRows, pipeline.db, pipeline.dbFailed);
      const before = pipelineReadAt && !pipeline.pipeline
        ? ' 이전 조회 ' + pipelineReadAt.toLocaleTimeString('ko-KR', {timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hourCycle:'h23'}) + ' 기준으로 표시합니다.'
        : '';
      pipelineNote = pipeline.missed.length
        ? pipeline.missed.join(', ') + '을 읽지 못했습니다.' + before + ' 새로고침으로 다시 확인할 수 있습니다.'
        : '';
      if (quota.error) throw quota.error;
      quotaRows = quota.data ?? [];
      loaded = true;
      failed = false;
    } catch {
      if (current === version) failed = true;
    } finally {
      if (refreshing === current) refreshing = null;
      if (current === version) {
        busy = false;
        render();
      }
    }
  };
  monitor.onRefresh(load);
  freshnessTimer = setInterval(render, 60000);
  void load();
}

async function showCards(quick) {
  if (cardPanel && cardView === quick) {
    viewRoot.replaceChildren(cardPanel);
    return;
  }
  disposeCards();
  const current = version;
  cardView = quick;
  cardPanel = el('div', null, quick ? 'clipboard-quick' : '');

  clipboard = mountClipboard(client, owner, {quick, historyUrl:quickUrl, watchChanges:watchClipboard});
  const cards = el('div', null, 'workspace-cards');
  if (quick) {
    cards.append(clipboard.element);
    cardPanel.append(cards);
    viewRoot.replaceChildren(cardPanel);
    return;
  }

  const card = createQuotaCard();
  const summary = createCollectionMonitor({description:'', href:collectionUrl});
  let pipelineRows = [], dbRows = [];
  dashboardRequest = new AbortController();
  cardPanel.append(mountDashboardLayout({client,owner,trackerUrl,signal:dashboardRequest.signal,widgets:[
    ['quota',{name:'모델 한도',element:dashboardTile(card.element)}],
    ['clipboard',{name:'클립보드',element:dashboardTile(clipboard.element)}],
    ['collection',{name:'데이터 수집 관제',element:summary.element,wide:true}],
  ]}));
  viewRoot.replaceChildren(cardPanel);
  let rows = [];
  let loaded = false;
  let hadError = false;
  let busy = true;
  const render = () => {
    card.render(rows, loaded ? '값 없음' : hadError ? '확인 실패' : '—');
    summary.render([...modelCollectionSources(rows, loaded, busy), ...pipelineRows, ...dbRows], {loaded, busy, failed:hadError});
  };
  render();
  const load = async () => {
    if (refreshing === current) return;
    refreshing = current;
    card.setBusy(true);
    busy = true;
    render();
    let feedback = '한도를 불러오지 못했습니다.';
    try {
      const [{data, error: readError}, pipeline] = await Promise.all([
        readModelQuota(), readPipelineRows(dashboardRequest?.signal),
      ]);
      if (current !== version) return;
      if (pipeline.pipeline) pipelineRows = pipeline.pipeline;
      dbRows = mergeKept(dbRows, pipeline.db, pipeline.dbFailed);
      if (readError) throw readError;
      rows = data ?? [];
      loaded = true;
      feedback = '';
    } catch {
      if (loaded) feedback = '새 값을 읽지 못해 마지막 확인값을 표시합니다.';
    } finally {
      if (current === version) {
        hadError = !!feedback;
        busy = false;
        card.setBusy(false);
        card.setResult(feedback);
        render();
      }
      if (refreshing === current) refreshing = null;
    }
  };
  card.onRefresh(load);
  summary.onRefresh(load);
  freshnessTimer = setInterval(render, 60000);
  await load();
}

window.addEventListener('pagehide', () => { closed = true; clear(); });
window.addEventListener('pageshow',event => { if (event.persisted) location.reload(); });
if (!url || !key?.startsWith('sb_publishable_')) {
  access.textContent = '작업공간 연결 설정을 확인해 주세요.';
} else {
  client = createClient(url,key,{
    auth:authOptions(),
    global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store'})},
  });
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') requireLogin(false);
    else if (owner && (session?.user?.id !== owner || session.user.app_metadata?.blog_admin !== true)) {
      closed = true;
      clear();
      location.reload();
    }
  });
  showWorkspace().catch(() => {
    clear();
    access.replaceChildren('작업공간에 연결하지 못했습니다. ',link('로그인 화면',signIn));
  });
}
