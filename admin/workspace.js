// 작업공간의 틀: 로그인 확인, 메뉴, 화면 바꾸기만 맡는다.
// 화면은 admin/features/<기능>/index.js가 각자 등록하고, 빌드가 features/registry.js로 모은다.
// 새 기능을 붙일 때 이 파일은 고치지 않는다.
import { accessTo, authOptions, canSeeFeature, isOneTime, isOwner, workspaceOf } from './auth-session.js';
import { createClient } from './vendor/editor-deps.js';
import allFeatures from './features/registry.js';
import {createNotice, clearNotice} from './design/notice.js';
import {popup} from './design/popup.js';
import {announcePopup} from './design/ui.js';
import {writerMark} from './design/badges.js';
import {changesUnread} from './features/notifications/inbox-change.js';
import {watchInbox} from './features/notifications/watch.js';
import {createMenuHints} from './menu-hints.js';
import {goTo, settled, stopBack, swapStep, takeSeat} from './back.js';

const root = document.querySelector('#private-workspace');
const access = document.querySelector('#access-status');
const { url, key } = document.body.dataset;
const signIn = '/admin/';
const groups = ['관리'], accountGroup = '계정';
// 로그인한 계정이 볼 수 있는 메뉴. 로그인을 확인하면 정해진다.
let features = allFeatures;
const byKey = new Map(allFeatures.map(feature => [feature.key, feature]));
const hrefOf = name => byKey.get(name)?.href;
const returnKey = 'data-notes-return-to-workspace-view';

function samePath(href, target) {
  const own = new URL(href, location.origin);
  return !own.search && own.pathname.replace(/\/$/, '') + '/' === target.pathname.replace(/\/$/, '') + '/';
}
function locationView(target = new URL(location.href)) {
  if (target.origin !== location.origin) return null;
  for (const feature of features) {
    if (feature.match ? feature.match(target) : samePath(feature.href, target)) return feature.key;
  }
  return null;
}

// owner: 보고 있는 작업공간의 주인. account: 지금 로그인한 계정(에이전트면 owner와 다르다). user: 그 계정의 정보와 권한.
let client, owner, account, user, activeView, activeLocation = null, closed = false;
let stopInboxWatch, stopAccountMenu;
let viewRoot, menu, menuHints, drawer, navHandler, historyHandler, navigation = 0;
// current: 지금 보이는 화면. persistentViews: 한 번 연 persistent 화면(글 관리).
// behind: persistent 화면을 보는 동안 세워 둔 keepBehindPersistent 화면 하나(대시보드·클립보드).
let current = null, behind = null;
const persistentViews = new Map();
const loadedModules = new Map();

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
function loadModule(feature) {
  if (!loadedModules.has(feature.key)) {
    const pending = feature.module();
    loadedModules.set(feature.key, pending);
    pending.catch(() => { if (loadedModules.get(feature.key) === pending) loadedModules.delete(feature.key); });
  }
  return loadedModules.get(feature.key);
}
function dispose(view) {
  try { view?.instance?.dispose?.(); } catch {}
}

// 좁은 화면에서는 메뉴가 아래에 떠 있는 버튼으로 열린다. 버튼은 열린 메뉴 위에도 남아 같은 자리를 누르면 닫힌다. 화면 폭이 넓어지면 열린 상태를 없앤다.
let closeDrawer = () => {};
window.matchMedia?.('(max-width: 53.75rem)').addEventListener('change', () => closeDrawer());

function icon(shape) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [name, value] of Object.entries({viewBox:'0 0 24 24', width:'18', height:'18', fill:'none', stroke:'currentColor', 'stroke-width':'2', 'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':'true'})) svg.setAttribute(name, value);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', shape);
  svg.append(path);
  return svg;
}
function buildDrawer(side) {
  const opener = button('');
  opener.className = 'button workspace-menu-button';
  const label = el('span');
  opener.append(label, icon('m6 15 6-6 6 6'));
  opener.setAttribute('aria-controls', 'workspace-side');
  opener.setAttribute('aria-expanded', 'false');
  const scrim = el('div', null, 'workspace-scrim');
  const set = open => {
    const shell = side.parentElement;
    if (!shell) return;
    shell.toggleAttribute('data-menu-open', open);
    opener.setAttribute('aria-expanded', String(open));
    viewRoot.inert = open;
  };
  closeDrawer = () => set(false);
  const dismiss = () => { set(false); opener.focus({preventScroll:true}); };
  opener.addEventListener('click', () => {
    if (opener.getAttribute('aria-expanded') === 'true') { dismiss(); return; }
    set(true);
    (side.querySelector('[aria-current="page"]') ?? side.querySelector('a'))?.focus();
  });
  scrim.addEventListener('click', dismiss);
  for (const part of [side, opener]) part.addEventListener('keydown', event => { if (event.key === 'Escape') dismiss(); });
  side.addEventListener('click', event => { if (event.target.closest('a[data-workspace-view]')) dismiss(); });
  return {opener, scrim, setLabel:text => { label.textContent = text; }};
}

// 팝업 화면(popup:true)은 보던 화면 위에 띄운다. 주소와 지금 화면은 그대로이고 X·Esc·뒤로 가기로 닫는다.
let overlay = null;
function closeOverlay() {
  const open = overlay;
  if (!open) return;
  overlay = null;
  open.box.close();
  open.box.element.remove();
  dispose(open);
}
async function openOverlay(view, params) {
  const feature = byKey.get(view);
  closeOverlay();
  const mine = {instance:null, box:null};
  mine.box = popup({title:feature.label, wide:true, frameHeight:feature.popupHeight ?? '40rem', className:view + '-popup',
    changed:() => mine.instance?.changed?.(), onClose:() => { if (overlay === mine) closeOverlay(); }});
  overlay = mine;
  // followLinks: 창 안에서 다른 화면의 링크를 누르면 창을 닫고 그 화면으로 간다. 지금 화면의 링크면 새로 연다.
  mine.box.element.addEventListener('click', event => {
    if (!mine.instance?.followLinks || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest('a[href]');
    const next = anchor && locationView(new URL(anchor.href));
    if (!next) return;
    if (next !== activeView) { closeOverlay(); void navHandler(event); return; }
    event.preventDefault();
    closeOverlay();
    void settled().then(() => location.assign(anchor.href));
  });
  mine.box.open();
  try {
    const mod = await loadModule(feature);
    if (overlay !== mine) return;
    const instance = await feature.mount(mod, context(view, params));
    if (overlay !== mine) { try { instance?.dispose?.(); } catch {} return; }
    mine.instance = instance;
    mine.box.body.append(instance.element);
    if (!window.matchMedia?.('(pointer:coarse)').matches) instance.focus?.();
  } catch {
    if (overlay === mine) createNotice(mine.box.body).bad('화면을 열지 못했어요. 메뉴를 다시 눌러 주세요.');
  }
}

// 화면에 넘기는 것
function context(view, params) {
  const feature = byKey.get(view);
  // 화면을 연 뒤에는 placeholder가 바뀌므로, 알림은 화면이 아니라 메뉴 항목 이름(view)에 붙인다
  const setMenuHint = hint => menuHints.set(view, hint);
  return {client, owner, isOwner:isOwner(user), setMenuHint, access:accessTo(user, feature.accessArea ?? view), hrefOf, features, label:feature.label, params, passkey:passkeyFor()};
}

function clear() {
  stopBack();
  closeOverlay();
  navigation++;
  closeDrawer = () => {};
  dispose(current);
  dispose(behind);
  for (const view of persistentViews.values()) dispose(view);
  current = behind = null;
  persistentViews.clear();
  for (const feature of features) {
    const pending = feature.teardown && loadedModules.get(feature.key);
    if (pending) void pending.then(mod => feature.teardown(mod)).catch(() => {});
  }
  stopInboxWatch?.();
  stopInboxWatch = null;
  stopAccountMenu?.();
  stopAccountMenu = null;
  menuHints?.clear();
  menuHints = null;
  owner = null;
  activeView = null;
  root.hidden = true;
  root.removeEventListener('click', navHandler);
  window.removeEventListener('popstate', historyHandler);
  root.replaceChildren();
}
// 작업공간 틀을 못 그릴 때는 PC에서도 헤더를 남긴다(workspace.css가 .workspace-page에서 헤더를 감춘다).
const bare = () => document.body.classList.remove('workspace-page');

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

function item(feature) {
  const a = link(feature.label, feature.href);
  a.dataset.workspaceView = feature.key;
  if (feature.icon) a.prepend(icon(feature.icon));
  menu.push(a);
  return a;
}
// 메뉴(왼쪽 사이드바): 모든 항목에 아이콘을 붙인다. 맨 위 화면(top)은 위아래 선으로 따로 두고, 묶음 없는 화면을 그 아래에, 나머지는 groups 순서로 이름표를 붙여 묶는다.
// '계정' 묶음은 여기서 그리지 않고 메뉴 맨 아래 계정 자리에 로그아웃과 같이 둔다.
function buildNav() {
  const nav = el('nav', null, 'workspace-nav');
  nav.setAttribute('aria-label', '작업공간 메뉴');
  menu = [];
  const tops = features.filter(feature => !feature.group && feature.top);
  if (tops.length) nav.append(el('hr', null, 'workspace-nav-line'));
  for (const feature of tops) {
    const entry = item(feature);
    entry.classList.add('workspace-nav-top');
    nav.append(entry);
  }
  if (tops.length) nav.append(el('hr', null, 'workspace-nav-line'));
  for (const feature of features) if (!feature.group && !feature.top && !feature.box) nav.append(item(feature));
  for (const name of groups) {
    const members = features.filter(feature => feature.group === name);
    if (!members.length) continue;
    const group = el('div', null, 'workspace-nav-group');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', name);
    const heading = el('p', name, 'workspace-nav-label');
    heading.setAttribute('aria-hidden', 'true');
    group.append(heading, ...members.map(item));
    nav.append(group);
  }
  return nav;
}

// 이 로그인이 패스키를 등록할 수 있으면 {email, register}. 주인이 운영 주소에서 계속 로그인한 때만. 버튼은 계정 관리의 내 계정에 둔다.
function passkeyFor() {
  if (owner !== account || location.origin !== 'https://hojinlee.com' || !window.PublicKeyCredential || isOneTime()) return null;
  return {email:user.email, register:async () => {
    const result = await client.auth.registerPasskey();
    if (result.error || !result.data) throw Error();
  }};
}

// PC 사이드바 맨 위: 헤더의 로고와 메뉴를 옮겨 온다. 메뉴 버튼은 세 줄 대신 가로 점 셋이다.
// 헤더는 휴대폰에서 그대로 쓰므로 옮기지 않고 베낀다. 메뉴 열고 닫기는 public/site-menu.js가 같이 맡는다.
function buildSideTop() {
  const top = el('div', null, 'side-top');
  const brand = document.querySelector('.masthead .brand'), slot = document.querySelector('.masthead .menu-slot');
  if (!brand || !slot) return top;
  const logo = el('div', null, 'side-brand');
  logo.append(brand.cloneNode(true));
  const menuSlot = slot.cloneNode(true);
  menuSlot.querySelector('.theme-switch')?.remove();
  const list = menuSlot.querySelector('.site-menu'), opener = menuSlot.querySelector('.menu-open');
  list.id = 'side-menu';
  list.hidden = true;
  opener.setAttribute('aria-controls', list.id);
  opener.setAttribute('aria-expanded', 'false');
  const dots = icon('M5 12h.01 M12 12h.01 M19 12h.01');
  dots.setAttribute('width', '24');
  dots.setAttribute('height', '24');
  dots.setAttribute('stroke-width', '3.2');
  opener.replaceChildren(dots);
  list.addEventListener('click', event => {
    if (!event.target.closest('a')) return;
    list.hidden = true;
    opener.setAttribute('aria-expanded', 'false');
  });
  top.append(logo, menuSlot);
  return top;
}

// 검색 칸(box): 돋보기만 있는 칸. 누르면 그 화면이 팝업으로 뜬다. PC는 사이드바 위, 휴대폰은 메뉴 맨 위에 있다.
function buildSearchBoxes() {
  return features.filter(feature => feature.box).map(feature => {
    const box = button('');
    box.className = 'side-search';
    box.setAttribute('aria-label', feature.label);
    box.setAttribute('aria-haspopup', 'dialog');
    box.append(icon(feature.icon));
    box.addEventListener('click', async () => {
      closeDrawer();
      await settled(); // 휴대폰 메뉴의 방문 기록부터 지운다
      if (owner) void openOverlay(feature.key, new URLSearchParams());
    });
    return box;
  });
}

// PC 사이드바 맨 아래: 계정 그림과 이름, 그 옆에 밝은·어두운 화면 버튼. 이름을 누르면 계정 관리·로그아웃이 위로 뜬다.
// 휴대폰 메뉴에서는 이 줄 없이 계정 관리·로그아웃을 그대로 늘어놓는다.
function buildAccount(actions) {
  const row = el('div', null, 'side-me');
  const opener = button('');
  opener.className = 'side-me-open';
  opener.setAttribute('aria-expanded', 'false');
  opener.setAttribute('aria-controls', 'side-account');
  const who = el('div', null, 'side-who');
  who.setAttribute('aria-hidden', 'true');
  actions.id = 'side-account';
  actions.prepend(who);
  const name = text => {
    const [first, second] = [0, 1].map(() => [writerMark(text.name, text.badge), el('span', text.name, 'side-name')]);
    opener.replaceChildren(...first);
    who.replaceChildren(...second);
  };
  name({name:user.email?.split('@')[0] ?? '계정'});
  void client.from('account').select('name,badge').eq('login_id', account).maybeSingle()
    .then(({data}) => { if (data?.name) name(data); }, () => {});
  row.append(opener);
  const theme = document.querySelector('.masthead .theme-switch');
  if (theme) row.append(theme.cloneNode(true));

  const set = open => {
    actions.toggleAttribute('data-open', open);
    opener.setAttribute('aria-expanded', String(open));
  };
  opener.addEventListener('click', () => set(!actions.hasAttribute('data-open')));
  actions.addEventListener('click', event => { if (event.target.closest('a')) set(false); });
  const outside = event => { if (!actions.contains(event.target) && !opener.contains(event.target)) set(false); };
  const escape = event => {
    if (event.key !== 'Escape' || !actions.hasAttribute('data-open')) return;
    set(false);
    opener.focus();
  };
  document.addEventListener('pointerdown', outside);
  document.addEventListener('keydown', escape);
  stopAccountMenu = () => {
    document.removeEventListener('pointerdown', outside);
    document.removeEventListener('keydown', escape);
  };
  return row;
}

async function showWorkspace() {
  const checking = createNotice(root.parentElement);
  checking.busy('로그인 확인하는 중…');
  const { data: auth, error } = await client.auth.getUser();
  checking.clear();
  if (closed) return;
  if (error && ![401,403].includes(error.status) && error.name !== 'AuthSessionMissingError') {
    bare();
    access.replaceChildren('로그인 상태를 확인하지 못했어요. ', link('로그인 화면', signIn));
    return;
  }
  if (!auth?.user) { requireLogin(); return; }
  features = allFeatures.filter(feature => canSeeFeature(auth.user, feature));
  if (!workspaceOf(auth.user) || !features.length) {
    clear();
    bare();
    access.replaceChildren('이 계정은 작업공간을 쓸 수 없어요.');
    const other = button('다른 계정으로 로그인');
    other.addEventListener('click', async () => {
      const result = await client.auth.signOut({scope:'local'});
      if (result.error) access.firstChild.textContent = '로그아웃하지 못했어요. 다시 눌러 주세요. ';
    });
    access.append(' ',other);
    return;
  }
  owner = workspaceOf(auth.user);
  account = auth.user.id;
  user = auth.user;
  const home = features[0].key;
  let initial = locationView() || home;
  try {
    const returnTo = sessionStorage.getItem(returnKey);
    sessionStorage.removeItem(returnKey);
    if (initial === home && returnTo === 'new') {
      location.replace('/editor/new/');
      return;
    }
    if (initial === home && features.some(feature => feature.key === returnTo)) {
      initial = returnTo;
      history.replaceState(history.state, '', hrefOf(initial));
    }
  } catch {}

  const side = el('aside', null, 'workspace-side');
  side.id = 'workspace-side';
  const out = button('로그아웃');
  out.prepend(icon('M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9'));
  const nav = buildNav();
  menuHints = createMenuHints(view => menu.find(item => item.dataset.workspaceView === view), view => byKey.get(view)?.label ?? view);
  // 계정 화면과 로그아웃은 메뉴 맨 아래
  const actions = el('div', null, 'workspace-account');
  actions.append(...features.filter(feature => feature.group === accountGroup).map(item), out);
  side.append(buildSideTop(), ...buildSearchBoxes(), nav, buildAccount(actions), actions);
  const note = el('p',null,'workspace-note');
  note.setAttribute('role','status');
  if (isOneTime()) note.textContent = '일회용 로그인 · 이 탭에서만 유지';
  const notice = createNotice(side);
  out.onclick = async () => {
    out.disabled = true;
    try {
      const {error: signOutError} = await client.auth.signOut({scope:'local'});
      if (signOutError) throw signOutError;
    } catch {
      notice.bad('로그아웃하지 못했어요. 다시 눌러 주세요.');
      out.disabled = false;
    }
  };

  viewRoot = el('div', null, 'workspace-view');
  drawer = buildDrawer(side);
  // 휴대폰에서 연 메뉴도 팝업처럼 뒤로 가면 닫힌다.
  const opener = drawer.opener, open = {get isOpen() { return opener.getAttribute('aria-expanded') === 'true'; }, requestClose:() => closeDrawer()};
  new MutationObserver(() => announcePopup(open)).observe(opener, {attributeFilter:['aria-expanded']});
  const shell = el('div', null, 'workspace-shell');
  const main = el('div', null, 'workspace-main');
  main.append(note, viewRoot, drawer.opener);
  shell.append(side, drawer.scrim, main);
  root.replaceChildren(shell);
  access.replaceChildren();
  access.hidden = true;
  root.hidden = false;
  navHandler = async event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest('a[href]');
    if (!anchor || anchor.target || anchor.hasAttribute('download')) return;
    const view = !anchor.hash && locationView(new URL(anchor.href));
    if (!view) return;
    event.preventDefault();
    if (byKey.get(view).popup) {
      const params = new URL(anchor.href).searchParams;
      await settled();
      if (owner) void openOverlay(view, params);
      return;
    }
    const target = anchor.pathname + anchor.search;
    if (view === activeView && !queryChanged(view, target) && !current?.instance?.broken) return;
    await settled(); // 메뉴나 팝업이 닫히는 중이면 그 기록부터 지운다
    if (!owner) return;
    goTo(target);
    showView(view, true);
  };
  historyHandler = () => {
    const view = locationView(), again = queryChanged(view, location.pathname + location.search);
    const moved = again || view !== activeView;
    if (view) void showView(view, again).then(() => { if (moved) takeSeat(); });
  };
  root.addEventListener('click', navHandler);
  window.addEventListener('popstate', historyHandler);
  // 팝업 화면의 주소로 바로 들어오면 첫 화면을 열고 그 위에 띄운다
  if (byKey.get(initial)?.popup) {
    const view = initial, params = new URL(location.href).searchParams;
    initial = home;
    swapStep(hrefOf(home));
    void showView(initial);
    void openOverlay(view, params);
  } else showView(initial);
  if (features.some(feature => feature.key === 'notifications')) {
    stopInboxWatch = watchInbox(client, account,
      refreshNotificationsHint,
      change => window.dispatchEvent(new CustomEvent('account-inbox-changed', {detail:change})));
  }
  void readMenuHints();
  // 다른 화면의 코드도 미리 받아 두어 메뉴를 누르면 바로 열린다.
  for (const feature of features) void loadModule(feature).catch(() => {});
}

// 알림센터 메뉴의 미읽음 점(계정 알림 + 수신함 항목). 그 화면을 열지 않고 다른 화면에서 들어와도 보이게,
// 기능이 menuHint를 내놓으면 한 번 읽는다. 지금 여는 화면은 mount가 직접 알리므로 건너뛴다.
// 읽는 동안 그 메뉴가 바뀌었으면 늦게 온 답은 버린다. 못 읽으면 던져서, 보이던 점을 그대로 둔다.
async function refreshNotificationsHint(change) {
  if (!changesUnread(change)) return;
  const feature = byKey.get('notifications');
  if (!feature?.menuHint || !menuHints || !owner) return;
  const mine = owner, version = menuHints.version('notifications');
  try {
    const hint = await feature.menuHint({client, owner:mine, signal:() => AbortSignal.timeout(10000), change});
    if (owner === mine) menuHints?.apply('notifications', version, hint);
  } catch {}
}

async function readMenuHints() {
  for (const feature of features) {
    if (!feature.menuHint || feature.key === activeView) continue;
    const mine = owner, version = menuHints.version(feature.key);
    try {
      const hint = await feature.menuHint({client, owner:mine, signal:() => AbortSignal.timeout(10000)});
      if (owner === mine) menuHints?.apply(feature.key, version, hint);
    } catch {}
  }
}

// 같은 화면 키를 쓰고 쿼리로만 갈리는 화면(reloadOnQuery)은 주소가 바뀌었는지도 본다.
function queryChanged(view, target) {
  return Boolean(byKey.get(view)?.reloadOnQuery) && activeView === view && target !== activeLocation;
}

// 화면을 떠날 때: persistent 화면은 남기고, keepBehindPersistent 화면은 persistent 화면으로 갈 때만 세워 둔다.
function leaveCurrent(next) {
  const view = current;
  current = null;
  clearNotice();
  if (!view?.instance) return;
  try { view.instance.leave?.(); } catch {}
  const feature = byKey.get(view.key);
  if (feature.persistent && view.key !== next.key) persistentViews.set(view.key, view);
  else if (next.persistent && feature.keepBehindPersistent) { dispose(behind); behind = view; }
  else dispose(view);
}

async function showView(view, force = false) {
  const feature = byKey.get(view);
  if (!owner || !feature) return;
  if (activeView === view && !force && !current?.instance?.broken) return;
  const focusWasInView = viewRoot.contains(document.activeElement);
  leaveCurrent(feature);
  if (behind && behind.key !== view && !feature.persistent) { dispose(behind); behind = null; }
  activeView = view;
  activeLocation = feature.reloadOnQuery ? location.pathname + location.search : null;
  document.title = feature.label;
  drawer.setLabel(feature.label);
  for (const item of menu) {
    if (item.dataset.workspaceView === view) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  const ticket = ++navigation;
  let entry = persistentViews.get(view) ?? (behind?.key === view ? behind : null);
  persistentViews.delete(view);
  if (entry === behind) behind = null;
  if (entry?.instance?.broken) { dispose(entry); entry = null; }
  if (entry) {
    current = entry;
    viewRoot.replaceChildren(entry.instance.element);
    try { entry.instance.show?.(); } catch {}
  } else {
    const placeholder = current = {key:view, instance:null};
    viewRoot.replaceChildren();
    try {
      const mod = await loadModule(feature);
      if (ticket !== navigation) return;
      const instance = await feature.mount(mod, context(view, new URL(location.href).searchParams));
      if (ticket !== navigation || current !== placeholder) { try { instance?.dispose?.(); } catch {} return; }
      placeholder.instance = instance;
      viewRoot.replaceChildren(instance.element);
    } catch {
      if (ticket !== navigation || current !== placeholder) return;
      placeholder.instance = {element:el('div'), broken:true};
      viewRoot.replaceChildren(placeholder.instance.element);
      createNotice(placeholder.instance.element).bad('화면을 열지 못했어요. 메뉴를 다시 눌러 주세요.');
    }
  }
  if (focusWasInView) menu.find(item => item.dataset.workspaceView === view)?.focus({preventScroll:true});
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
    else if (owner && (session?.user?.id !== account || workspaceOf(session.user) !== owner)) {
      closed = true;
      clear();
      location.reload();
    }
  });
  showWorkspace().catch(() => {
    clear();
    bare();
    access.replaceChildren('작업공간에 연결하지 못했어요. ',link('로그인 화면',signIn));
  });
}
