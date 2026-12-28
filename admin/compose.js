import { accessTo, authOptions, workspaceOf } from './auth-session.js';
import { createClient } from './vendor/editor-deps.js';
import { mountDraftEditor } from './features/editor/draft-editor.js';

const access = document.querySelector('#access-status');
const root = document.querySelector('#private-workspace');
const { url, key } = document.body.dataset;
const login = '/admin/';
const list = '/admin/?view=editor';
const returnKey = 'data-notes-return-to-workspace-view';
let editor, owner, account, closed = false;

function clear() {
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
  link.textContent = '글 관리로 돌아가기';
  access.replaceChildren(message, ' ', link);
}
function showEditor(client) {
  const back = document.createElement('a');
  back.href = list;
  back.className = 'button compose-back';
  back.textContent = '← 글 관리로 돌아가기';
  back.onclick = async event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (await editor?.confirmExit()) location.replace(list);
  };

  const panel = document.createElement('section');
  panel.className = 'workspace-draft compose-draft';
  panel.dataset.editorView = 'new';
  const heading = document.createElement('h1');
  heading.className = 'quota-sr-only';
  heading.textContent = '새 글';
  panel.append(heading,document.querySelector('#draft-panel-template').content.cloneNode(true));
  root.replaceChildren(panel);
  root.hidden = false;
  access.hidden = true;
  editor = mountDraftEditor(panel,client,owner,'new',() => {});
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
  if (!workspaceOf(data.user) || accessTo(data.user, 'editor') !== 'write') {
    errorMessage('글을 쓸 권한이 없는 계정이에요.');
    return;
  }
  owner = workspaceOf(data.user);
  account = data.user.id;
  showEditor(client);
}
window.addEventListener('pagehide',clear);
window.addEventListener('pageshow',event => { if (event.persisted) location.reload(); });
start().catch(() => {
  clear();
  access.hidden = false;
  errorMessage('작성기를 열지 못했어요.');
});
