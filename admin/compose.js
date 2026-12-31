import { accessTo, authOptions, workspaceOf } from './auth-session.js';
import { createClient } from './vendor/editor-deps.js';
import { mountDraftEditor } from './features/editor/draft-editor.js';
import { editorRights } from './features/editor/rights.js';
import { announcePopup } from './design/ui.js';
import { settled, stopBack } from './back.js';

const access = document.querySelector('#access-status');
const root = document.querySelector('#private-workspace');
const { url, key } = document.body.dataset;
const login = '/admin/';
const list = '/editor/';
const returnKey = 'data-notes-return-to-workspace-view';
let editor, owner, account, closed = false;

function clear() {
  stopBack();
  closed = true;
  owner = null;
  editor?.dispose();
  root.hidden = true;
  root.replaceChildren();
}
function requireLogin(remember) {
  if (closed) return;
  try {
    if (remember) sessionStorage.setItem(returnKey,'new');
    else sessionStorage.removeItem(returnKey);
  } catch {}
  clear();
  location.replace(login);
}
function errorMessage(message) {
  const link = document.createElement('a');
  link.href = list;
  link.textContent = '글로 돌아가기';
  access.replaceChildren(message, ' ', link);
}
// 글 관리의 +로 왔으면 바로 앞의 목록으로 돌아가고, 아니면 이 자리를 목록으로 바꾼다. 새로고침해도 알 수 있게 방문 기록에 적는다.
try {
  if (sessionStorage.getItem('data-notes-new-from-list') === '1') history.replaceState({...history.state, over:true}, '');
  sessionStorage.removeItem('data-notes-new-from-list');
} catch {}
let leaving = false;
async function leave() {
  if (leaving) return;
  leaving = true;
  try {
    if (!await editor?.confirmExit()) return;
    writing.isOpen = false;
    announcePopup(writing);
    await settled();
    if (history.state?.over) history.back(); else location.replace(list);
  } finally { leaving = false; }
}
// 쓰기 시작하면 팝업처럼 방문 기록이 하나 생긴다. 뒤로 가면 '글 관리로 돌아가기'를 누른 것과 같다.
const writing = {isOpen:false, requestClose:() => void leave()};
function showEditor(client, rights) {
  const back = document.createElement('a');
  back.href = list;
  back.className = 'button compose-back';
  back.textContent = '← 글로 돌아가기';
  back.onclick = event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void leave();
  };

  const panel = document.createElement('section');
  panel.className = 'workspace-draft compose-draft';
  panel.dataset.editorView = 'new';
  const heading = document.createElement('h1');
  heading.className = 'quota-sr-only';
  heading.textContent = '새 글';
  panel.append(heading,document.querySelector('#draft-panel-template').content.cloneNode(true));
  // 새 글도 화면을 통째로 쓰므로 카드 모양(.surface)을 벗긴다. 템플릿은 /admin과 같이 쓴다.
  panel.querySelector('#editor')?.classList.remove('surface');
  root.replaceChildren(panel);
  root.hidden = false;
  access.hidden = true;
  editor = mountDraftEditor(panel,client,owner,'new',() => {},undefined,rights);
  panel.addEventListener('input', () => {
    if (writing.isOpen) return;
    writing.isOpen = true;
    announcePopup(writing);
  });
  panel.querySelector('.edit-bar').prepend(back);
}
async function start() {
  if (!url || !key?.startsWith('sb_publishable_')) {
    errorMessage('작성기 연결 설정을 확인해 주세요.');
    return;
  }
  const client = createClient(url,key,{
    auth:authOptions(),
    global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store'})},
  });
  client.auth.onAuthStateChange((event,session) => {
    if (event === 'SIGNED_OUT' ||
        (owner && (session?.user?.id !== account || workspaceOf(session.user) !== owner))) requireLogin(false);
  });
  const {data,error} = await client.auth.getUser();
  if (closed) return;
  if (error && ![401,403].includes(error.status) && error.name !== 'AuthSessionMissingError') {
    errorMessage('로그인 상태를 확인하지 못했어요.');
    return;
  }
  if (!data?.user) { requireLogin(true); return; }
  const access = accessTo(data.user, 'editor');
  if (!workspaceOf(data.user) || !['write', 'manage'].includes(access)) {
    errorMessage('글을 쓸 권한이 없는 계정이에요.');
    return;
  }
  owner = workspaceOf(data.user);
  account = data.user.id;
  showEditor(client, await editorRights(client, access));
}
window.addEventListener('pagehide',clear);
window.addEventListener('pageshow',event => { if (event.persisted) location.reload(); });
start().catch(() => {
  clear();
  access.hidden = false;
  errorMessage('작성기를 열지 못했어요.');
});
