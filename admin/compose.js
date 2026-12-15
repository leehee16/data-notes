import { createClient } from './vendor/editor-deps.js';
import { mountDraftEditor } from './draft-editor.js';

const access = document.querySelector('#access-status');
const root = document.querySelector('#private-workspace');
const { url, key } = document.body.dataset;
const login = '/data-notes/admin/';
const list = '/data-notes/admin/?view=editor';
const returnKey = 'data-notes-return-to-workspace-view';
let editor, owner, closed = false;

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
  back.onclick = event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (editor?.confirmExit()) location.replace(list);
  };

  const panel = document.createElement('section');
  panel.className = 'workspace-draft compose-draft';
  panel.dataset.editorView = 'new';
  const heading = document.createElement('h1');
  heading.className = 'quota-sr-only';
  heading.textContent = '새 글';
  panel.append(heading,document.querySelector('#draft-panel-template').content.cloneNode(true));
  root.replaceChildren(back,panel);
  root.hidden = false;
  access.hidden = true;
  editor = mountDraftEditor(panel,client,owner,'new',() => {});
}
async function start() {
  if (!url || !key?.startsWith('sb_publishable_')) {
    errorMessage('작성기 연결 설정을 확인해 주세요.');
    return;
  }
  const client = createClient(url,key,{
    auth:{storage:localStorage,storageKey:'data-notes-admin',flowType:'pkce',detectSessionInUrl:false},
    global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store'})},
  });
  client.auth.onAuthStateChange((event,session) => {
    if (event === 'SIGNED_OUT' ||
        (owner && (session?.user?.id !== owner || session.user.app_metadata?.blog_admin !== true))) requireLogin(false);
  });
  const {data,error} = await client.auth.getUser();
  if (closed) return;
  if (error && ![401,403].includes(error.status) && error.name !== 'AuthSessionMissingError') {
    errorMessage('로그인 상태를 확인하지 못했습니다.');
    return;
  }
  if (!data?.user) { requireLogin(true); return; }
  if (data.user.app_metadata?.blog_admin !== true) {
    errorMessage('작성 권한이 없는 계정입니다.');
    return;
  }
  owner = data.user.id;
  showEditor(client);
}
window.addEventListener('pagehide',clear);
window.addEventListener('pageshow',event => { if (event.persisted) location.reload(); });
start().catch(() => {
  clear();
  access.hidden = false;
  errorMessage('작성기를 열지 못했습니다.');
});
