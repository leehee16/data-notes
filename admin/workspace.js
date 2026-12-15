import { createClient } from './vendor/editor-deps.js';
import { createQuotaCard } from './quota-card.js';
import { mountClipboard } from './clipboard.js';

const root = document.querySelector('#private-workspace');
const access = document.querySelector('#access-status');
const { url, key } = document.body.dataset;
const signIn = '/data-notes/admin/';
const workspaceUrl = '/data-notes/workspace/';
const quickUrl = '/data-notes/clipboard/';
const quick = location.pathname.replace(/\/$/, '') === quickUrl.slice(0, -1);
const returnKey = 'data-notes-return-to-clipboard';
let clipboard, client, version = 0, quotaRequest, refreshing, freshnessTimer;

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
function clear() {
  version++;
  quotaRequest?.abort();
  clipboard?.dispose();
  clipboard = null;
  clearInterval(freshnessTimer);
  root.hidden = true;
  root.replaceChildren();
}
function requireLogin() {
  if (quick) { try { sessionStorage.setItem(returnKey, '1'); } catch {} }
  clear();
  location.replace(signIn);
}
async function showWorkspace() {
  const current = ++version;
  const { data: auth, error } = await client.auth.getUser();
  if (current !== version) return;
  if (error && ![401,403].includes(error.status) && error.name !== 'AuthSessionMissingError') {
    access.replaceChildren('로그인 상태를 확인하지 못했습니다. ', link('로그인 화면', signIn));
    return;
  }
  if (!auth.user) { requireLogin(); return; }
  if (auth.user.app_metadata?.blog_admin !== true) {
    clear();
    access.replaceChildren('이 계정에는 작업공간 권한이 없습니다.');
    const other = button('다른 계정으로 로그인');
    other.addEventListener('click', async () => {
      const result = await client.auth.signOut({scope:'local'});
      if (result.error) access.firstChild.textContent = '로그아웃에 실패했습니다. 다시 시도해 주세요. ';
      else requireLogin();
    });
    access.append(' ',other);
    return;
  }

  try {
    const returnToClipboard = sessionStorage.getItem(returnKey) === '1';
    sessionStorage.removeItem(returnKey);
    if (returnToClipboard && !quick) { location.replace(quickUrl); return; }
  } catch {}

  const toolbar = el('div', null, 'workspace-top');
  const actions = el('div', null, 'workspace-actions');
  const out = button('로그아웃');
  const nav = el('nav', null, 'workspace-nav');
  nav.setAttribute('aria-label', '작업공간 메뉴');
  const dashboard = link('대시보드', workspaceUrl);
  const clipboardShortcut = link('클립보드', quickUrl);
  (quick ? clipboardShortcut : dashboard).setAttribute('aria-current', 'page');
  nav.append(dashboard, clipboardShortcut, link('새 글', '/data-notes/admin/?view=new'),
    link('글 관리', '/data-notes/admin/?view=editor'));
  actions.append(nav, out);
  toolbar.append(actions);
  if (!quick) toolbar.append(el('h1', '대시보드', 'quota-sr-only'));
  const note = el('p',null,'workspace-note');
  note.setAttribute('role','status');
  out.onclick = async () => {
    out.disabled = true;
    try {
      const {error: signOutError} = await client.auth.signOut({scope:'local'});
      if (signOutError) throw signOutError;
      requireLogin();
    } catch {
      note.textContent = '로그아웃에 실패했습니다. 다시 시도해 주세요.';
      out.disabled = false;
    }
  };

  clipboard = mountClipboard(client, auth.user.id, {quick, historyUrl:quickUrl});
  root.classList.toggle('clipboard-quick', quick);
  const cards = el('div', null, 'workspace-cards');
  cards.append(quick ? clipboard.element : dashboardTile(clipboard.element));
  root.replaceChildren(toolbar, note, cards);
  access.replaceChildren();
  root.hidden = false;
  if (quick) return;

  const card = createQuotaCard();
  cards.prepend(dashboardTile(card.element));
  let rows = [];
  let loaded = false;
  let hadError = false;
  const render = () => card.render(rows, loaded ? '값 없음' : hadError ? '확인 실패' : '—');
  render();
  const load = async () => {
    if (refreshing === current) return;
    refreshing = current;
    quotaRequest?.abort();
    quotaRequest = new AbortController();
    card.setBusy(true);
    let feedback = '한도를 불러오지 못했습니다.';
    try {
      const {data, error: readError} = await client.from('model_quota_latest')
        .select('provider,window_minutes,remaining_pct,resets_at,checked_at').abortSignal(quotaRequest.signal);
      if (current !== version) return;
      if (readError) throw readError;
      rows = data ?? [];
      loaded = true;
      feedback = '';
    } catch {
      if (loaded) feedback = '새 값을 읽지 못해 마지막 확인값을 표시합니다.';
    } finally {
      if (current === version) {
        hadError = !!feedback;
        card.setBusy(false);
        card.setResult(feedback);
        render();
      }
      if (refreshing === current) refreshing = null;
    }
  };
  card.onRefresh(load);
  freshnessTimer = setInterval(render, 60000);
  await load();
}

window.addEventListener('pagehide',clear);
window.addEventListener('pageshow',event => { if (event.persisted) location.reload(); });
if (!url || !key?.startsWith('sb_publishable_')) {
  access.textContent = '작업공간 연결 설정을 확인해 주세요.';
} else {
  client = createClient(url,key,{
    auth:{storage:localStorage,storageKey:'data-notes-admin',flowType:'pkce',detectSessionInUrl:false},
    global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store'})},
  });
  client.auth.onAuthStateChange(event => {
    if (event === 'SIGNED_OUT') requireLogin();
  });
  showWorkspace().catch(() => {
    clear();
    access.replaceChildren('작업공간에 연결하지 못했습니다. ',link('로그인 화면',signIn));
  });
}
