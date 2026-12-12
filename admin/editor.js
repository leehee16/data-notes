import { createClient, MarkdownIt } from './vendor/editor-deps.js';

const element = id => document.getElementById(id);
const editor = element('editor');
const login = element('login');
const status = message => { element('status').textContent = message; };
const markdown = new MarkdownIt({ html: false });
markdown.disable('image');
markdown.validateLink = href => {
  try { return ['https:', 'http:'].includes(new URL(href, location.href).protocol); }
  catch { return false; }
};
let client, owner, current;
let dirty = false;
const { url, key } = document.body.dataset;

function clearEditor() {
  current = null;
  dirty = false;
  editor.reset();
  editor.hidden = true;
  element('preview').replaceChildren();
}
function showDraft(row) {
  current = row;
  for (const field of ['title', 'category', 'body']) editor.elements[field].value = row[field];
  element('preview').innerHTML = markdown.render(row.body);
  dirty = false;
  editor.hidden = false;
  editor.elements.title.focus();
}
const canLeave = () => !dirty || confirm('저장하지 않은 변경을 닫을까요?');
window.addEventListener('beforeunload', event => {
  if (dirty) { event.preventDefault(); event.returnValue = ''; }
});
editor.oninput = () => {
  dirty = true;
  element('preview').innerHTML = markdown.render(editor.elements.body.value);
};
element('fresh').onclick = () => {
  if (canLeave()) showDraft({ id: crypto.randomUUID(), title: '', category: '', body: '', revision: 0 });
};
async function loadList() {
  const account = owner;
  const { data, error } = await client.from('blog_drafts').select('id,title,category,body,revision')
    .eq('author_id', account).order('created_at', { ascending: false });
  if (owner !== account) return;
  if (error) throw error;
  element('list').replaceChildren(...data.map(row => {
    const button = document.createElement('button');
    button.textContent = row.title;
    button.onclick = () => { if (canLeave()) showDraft(row); };
    const item = document.createElement('li');
    item.append(button);
    return item;
  }));
}
async function sessionChanged(session) {
  const user = session?.user;
  const next = user?.app_metadata?.blog_admin === true ? user.id : null;
  if (owner === next && next) return;
  owner = next;
  clearEditor();
  element('list').replaceChildren();
  element('workspace').hidden = !owner;
  login.hidden = Boolean(owner);
  status(user && !owner ? '관리자 권한이 필요합니다.' : '');
  if (owner) {
    try { await loadList(); }
    catch { status('목록을 불러오지 못했습니다. 새로고침해 주세요.'); }
  }
}
login.onsubmit = async event => {
  event.preventDefault();
  const button = login.querySelector('button');
  button.disabled = true;
  try {
    const {error} = await client.auth.signInWithPassword({email: login.email.value, password: login.password.value});
    if (error) throw error;
    login.reset();
  } catch { status('로그인하지 못했습니다. 계정과 연결 상태를 확인해 주세요.'); }
  finally { button.disabled = false; }
};
element('logout').onclick = async () => {
  if (canLeave()) {
    const {error} = await client.auth.signOut({scope:'local'});
    if (error) status('로그아웃에 실패했습니다.');
  }
};
editor.onsubmit = async event => {
  event.preventDefault();
  const row = current;
  const account = owner;
  if (!row || !account) return;
  const fields = {title: editor.elements.title.value.trim(), category: editor.elements.category.value, body: editor.elements.body.value};
  if (!fields.title) { status('제목을 입력해 주세요.'); return; }
  const workspace = element('workspace');
  workspace.inert = true;
  try {
    const drafts = client.from('blog_drafts');
    const query = row.revision
      ? drafts.update({...fields, revision: row.revision + 1}).eq('id', row.id).eq('revision', row.revision)
      : drafts.insert({...fields, id: row.id});
    const {data, error} = await query.select('id,title,category,body,revision').single();
    if (owner !== account) return;
    if (error) throw error;
    showDraft(data);
    status('임시저장했습니다.');
    try { await loadList(); }
    catch { status('저장했습니다. 목록은 새로고침해 확인해 주세요.'); }
  } catch { status('저장을 확인하지 못했습니다. 입력 내용을 보관한 뒤 목록에서 최신 버전을 확인해 주세요.'); }
  finally { workspace.inert = false; }
};
if (!key.startsWith('sb_publishable_') || !url) {
  status('관리자 연결 설정이 필요합니다.');
} else {
  try {
    client = createClient(url, key, {auth:{storage: sessionStorage, storageKey:'data-notes-admin', detectSessionInUrl:false}});
    client.auth.onAuthStateChange((_event, session) => { setTimeout(() => sessionChanged(session), 0); });
  } catch { status('관리자 연결 설정을 확인해 주세요.'); }
}
