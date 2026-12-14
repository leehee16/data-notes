import { createClient } from './vendor/editor-deps.js';

const root = document.querySelector('#private-workspace');
const access = document.querySelector('#access-status');
const { url, key } = document.body.dataset;
const signIn = '/data-notes/admin/';
const staleAfter = 60 * 60 * 1000;
const formatTime = new Intl.DateTimeFormat('ko-KR', {
  month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false, timeZone:'Asia/Seoul',
});
let client, version = 0, quotaRequest, refreshing, freshnessTimer;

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
function date(value) {
  const timestamp = value ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) ? formatTime.format(timestamp) : '시각 미확인';
}
function clear() {
  version++;
  quotaRequest?.abort();
  clearInterval(freshnessTimer);
  root.hidden = true;
  root.replaceChildren();
}
function requireLogin() {
  clear();
  location.replace(signIn);
}
function quotaProvider(provider, rows, emptyMessage) {
  const box = el('article', null, 'quota-provider');
  const name = provider === 'openai' ? 'OpenAI' : 'Claude';
  const weekly = rows.find(r => r.provider === provider && r.window_minutes === 10080);
  const short = rows.find(r => r.provider === provider && r.window_minutes === 300);
  const number = el('p', weekly ? `${weekly.remaining_pct}%` : '—', 'quota-number');
  if (weekly && Number(weekly.remaining_pct) <= 20) number.dataset.low = '';
  const report = el('p', weekly ? `리셋 ${date(weekly.resets_at)}` : emptyMessage, 'quota-secondary');
  const shortLine = el('p', short ? `5시간 ${short.remaining_pct}% 남음 · 리셋 ${date(short.resets_at)}` : '5시간 · 값 없음', 'quota-secondary');
  box.append(el('h3', name), el('p','주간 잔량','quota-kicker'), number, report, shortLine);
  for (const [label, row] of [['주간',weekly],['5시간',short]]) {
    if (!row) continue;
    const time = Date.parse(row.checked_at);
    if (Date.now() - time >= staleAfter) {
      box.append(el('p', `${label} 갱신 지연 · 마지막 확인 ${date(row.checked_at)}`, 'quota-updated quota-stale'));
    }
  }
  return box;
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

  const toolbar = el('div', null, 'workspace-top');
  const actions = el('div', null, 'workspace-actions');
  const out = button('로그아웃');
  actions.append(link('새 글', '/data-notes/admin/?view=new', true), link('글 관리','/data-notes/admin/?view=editor'),out);
  toolbar.append(el('h1','작업공간'), actions);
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

  const section = el('section', null, 'workspace-section');
  section.setAttribute('aria-labelledby','quota-title');
  const head = el('div', null, 'workspace-section-head');
  const title = el('h2','모델 한도');
  title.id = 'quota-title';
  const refresh = button('새로고침');
  const feedback = el('p',null,'workspace-note');
  feedback.setAttribute('role','status');
  const grid = el('div',null,'quota-grid');
  head.append(title,refresh);
  section.append(head,feedback,grid);
  root.replaceChildren(toolbar,note,section);
  access.replaceChildren();
  root.hidden = false;
  let rows = [];
  let loaded = false;
  const render = () => grid.replaceChildren(...['openai','anthropic'].map(p => quotaProvider(p,rows,loaded ? '첫 조회 대기' : '아직 확인되지 않음')));
  const load = async () => {
    if (refreshing === current) return;
    refreshing = current;
    quotaRequest?.abort();
    quotaRequest = new AbortController();
    refresh.disabled = true;
    feedback.textContent = '저장된 한도를 읽고 있습니다.';
    try {
      const {data, error: readError} = await client.from('model_quota_latest')
        .select('provider,window_minutes,remaining_pct,resets_at,checked_at').abortSignal(quotaRequest.signal);
      if (current !== version) return;
      if (readError) {
        feedback.textContent = loaded ? '새 값을 읽지 못해 마지막 확인값을 표시합니다.' : '한도를 불러오지 못했습니다.';
      } else {
        rows = data ?? [];
        loaded = true;
        feedback.textContent = '';
      }
    } catch {
      if (current === version) feedback.textContent = loaded ? '새 값을 읽지 못해 마지막 확인값을 표시합니다.' : '한도를 불러오지 못했습니다.';
    } finally {
      if (current === version) { refresh.disabled = false; render(); }
      if (refreshing === current) refreshing = null;
    }
  };
  refresh.onclick = load;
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
