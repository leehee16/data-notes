import { createClient, MarkdownIt } from './vendor/editor-deps.js';

const element = id => document.getElementById(id);
const editor = element('editor');
const saveButton = element('save');
const saveStatus = element('save-status');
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
const { url, key, app } = document.body.dataset;
const isNext = app === 'next';
const destination = new URLSearchParams(location.search).get('view');
const stayInEditor = destination === 'editor' || destination === 'new';
if (isNext && stayInEditor) document.body.dataset.editorView = destination;
 
let markdownControl, markdownLoading;
async function enhanceMarkdown() {
  if (!isNext || !stayInEditor || !owner || !current) return;
  if (markdownControl) {
    markdownControl.setBody(editor.elements.body.value);
    return;
  }
  if (markdownLoading) return;
  const account = owner;
  const pending = import('./markdown-editor.js');
  markdownLoading = pending;
  try {
    const { mountMarkdownEditor } = await pending;
    if (owner === account && current && markdownLoading === pending) {
      markdownControl = mountMarkdownEditor(editor);
    }
  } catch { /* The existing textarea and preview remain usable. */ }
  finally { if (markdownLoading === pending) markdownLoading = null; }
}

// A history restore can bring back editor HTML rendered before another tab logged out.
if (isNext && stayInEditor) {
  window.addEventListener('pagehide', () => { element('workspace').style.visibility = 'hidden'; });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
}

function clearEditor() {
  element('publish-status')?.replaceChildren();
  delete saveStatus.dataset.state;
  saveStatus.textContent = '';
  current = null;
  dirty = false;
  markdownControl?.destroy();
  markdownControl = null;
  markdownLoading = null;
  editor.reset();
  editor.hidden = true;
  element('preview').replaceChildren();
}
function showDraft(row) {
  element('publish-status')?.replaceChildren();
  delete saveStatus.dataset.state;
  saveStatus.textContent = '';
  current = row;
  for (const field of ['title', 'category', 'body']) editor.elements[field].value = row[field];
  element('preview').innerHTML = markdown.render(row.body);
  dirty = false;
  editor.hidden = false;
  editor.elements.title.focus();
  void enhanceMarkdown();
}
const canLeave = () => !dirty || confirm('저장하지 않은 변경을 닫을까요?');
window.addEventListener('beforeunload', event => {
  if (dirty) { event.preventDefault(); event.returnValue = ''; }
});
editor.oninput = () => {
  if (!dirty) {
    delete saveStatus.dataset.state;
    saveStatus.textContent = '저장하지 않은 변경사항';
  }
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
    button.className = 'button';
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
  if (next && isNext && !stayInEditor) {
    location.replace('/workspace/');
    return;
  }
  if (owner === next && next) return;
  owner = next;
  clearEditor();
  element('list').replaceChildren();
  element('workspace').hidden = !owner;
  login.hidden = Boolean(owner);
  status(user && !owner ? '관리자 권한이 필요합니다.' : '');
  if (owner) {
    if (isNext && destination === 'new') element('fresh').click();
    try { await loadList(); }
    catch { status('목록을 불러오지 못했습니다. 새로고침해 주세요.'); }
  }
}
const feedback = element('login-feedback');
let loginBusy = false;
function loginState(message, state = '') {
  feedback.textContent = message;
  feedback.dataset.state = state;
}
function lockLogin(button, message) {
  if (loginBusy) return false;
  loginBusy = true;
  for (const control of login.querySelectorAll('button')) control.disabled = true;
  button.setAttribute('aria-busy', 'true');
  loginState(message, 'loading');
  return true;
}
function unlockLogin() {
  loginBusy = false;
  for (const control of login.querySelectorAll('button')) {
    control.disabled = false;
    control.removeAttribute('aria-busy');
  }
}
login.onsubmit = async event => {
  event.preventDefault();
  if (!lockLogin(element('email-login'), '로그인 중…')) return;
  try {
    const {error} = await client.auth.signInWithPassword({email: login.email.value.trim(), password: login.password.value});
    if (error) throw error;
    login.reset();
    loginState('');
  } catch {
    loginState('로그인하지 못했습니다. 이메일과 비밀번호를 확인한 뒤 다시 시도해 주세요.', 'error');
  } finally { unlockLogin(); }
};

const recoverRequest = element('recover-request');
if (recoverRequest) {
  recoverRequest.onclick = async () => {
    if (!login.email.reportValidity() || !lockLogin(recoverRequest, '재설정 안내를 요청하고 있습니다…')) return;
    try {
      // The registered recovery page accepts implicit links; the Google PKCE client stays separate.
      const {auth} = createClient(url, key, {auth:{storageKey:'data-notes-reset-request',
        flowType:'implicit', persistSession:false, detectSessionInUrl:false, autoRefreshToken:false}});
      const {error} = await auth.resetPasswordForEmail(login.email.value.trim(), {redirectTo:recoverRequest.dataset.redirect});
      if (error && (!error.status || error.status >= 500)) throw error;
      loginState('등록된 이메일이라면 재설정 안내가 도착합니다. 받은편지함과 스팸함을 확인해 주세요.');
    } catch {
      loginState('지금은 요청을 확인할 수 없습니다. 잠시 뒤 다시 시도해 주세요.', 'error');
    } finally { unlockLogin(); }
  };
}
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
  if (!row || !account || saveButton.getAttribute('aria-disabled') === 'true') return;
  const fields = {title: editor.elements.title.value.trim(), category: editor.elements.category.value, body: editor.elements.body.value};
  if (!fields.title) { saveStatus.dataset.state = 'error'; saveStatus.textContent = '제목을 입력해 주세요.'; return; }
  saveButton.setAttribute('aria-disabled', 'true');
  saveButton.setAttribute('aria-busy', 'true');
  saveStatus.dataset.state = 'loading';
  saveStatus.textContent = '저장 중…';
  const submittedTitle = editor.elements.title.value;
  try {
    const drafts = client.from('blog_drafts');
    const query = row.revision
      ? drafts.update({...fields, revision: row.revision + 1}).eq('id', row.id).eq('revision', row.revision)
      : drafts.insert({...fields, id: row.id});
    const {data, error} = await query.select('id,title,category,body,revision').single();
    if (owner !== account) return;
    if (error) throw error;
    if (current === row) {
      current = data;
      dirty = editor.elements.title.value !== submittedTitle ||
        editor.elements.category.value !== fields.category || editor.elements.body.value !== fields.body;
      if (!dirty) editor.elements.title.value = data.title;
      delete saveStatus.dataset.state;
      saveStatus.textContent = dirty ? '이전 내용 저장 완료 · 새 변경사항은 임시저장해 주세요.' : '임시저장 완료';
    }
    try { await loadList(); }
    catch {
      if (owner === account && current === data) saveStatus.textContent += ' 목록은 새로고침해 확인해 주세요.';
    }
  } catch {
    if (owner === account && current === row) {
      saveStatus.dataset.state = 'error';
      saveStatus.textContent = '임시저장을 확인하지 못했습니다. 입력 내용은 편집기에 남아 있습니다.';
    }
  } finally { saveButton.removeAttribute('aria-disabled'); saveButton.removeAttribute('aria-busy'); }
};
if (!key.startsWith('sb_publishable_') || !url) {
  status('관리자 연결 설정이 필요합니다.');
} else {
  try {
    client = createClient(url, key, {auth:{storage: isNext ? localStorage : sessionStorage, storageKey:'data-notes-admin', flowType:'pkce', detectSessionInUrl:false}});
    const google = element('google-login');
    if (google) {
      google.onclick = async () => {
        if (!lockLogin(google, 'Google로 이동하고 있습니다…')) return;
        try {
          const redirectTo = google.dataset.callback;
          if (redirectTo !== location.origin + '/admin/google/callback/') throw new Error();
          sessionStorage.removeItem('hojin-login-this-tab');
          sessionStorage.setItem('data-notes-google-start', String(Date.now()));
          const result = await client.auth.signInWithOAuth({provider:'google', options:{redirectTo}});
          if (result.error) throw result.error;
        } catch {
          sessionStorage.removeItem('data-notes-google-start');
          loginState('Google 연결을 시작하지 못했습니다. 다시 시도하거나 이메일로 로그인해 주세요.', 'error');
          unlockLogin();
        }
      };
      window.addEventListener('pageshow', event => { if (event.persisted) { unlockLogin(); loginState(''); } });
    }
    client.auth.onAuthStateChange((_event, session) => { setTimeout(() => sessionChanged(session), 0); });
  } catch { status('관리자 연결 설정을 확인해 주세요.'); }
}

// This control is rendered only by the Next.js preview with a separate project.
const publishButton = element('publish');
if (publishButton) {
  publishButton.onclick = async () => {
    const row = current;
    const output = element('publish-status');
    if (!owner || !row?.revision || dirty || saveButton.getAttribute('aria-disabled') === 'true') {
      output.textContent = '먼저 현재 내용을 임시저장해 주세요.';
      return;
    }
    if (!confirm('저장한 버전을 공개 글로 발행할까요?')) return;
    publishButton.disabled = true;
    try {
      const {error} = await client.rpc('publish_blog_draft', {draft:row.id, expected_revision:row.revision});
      if (error) throw error;
      if (current !== row) return;
      const link = document.createElement('a');
      link.href = '../notes/published-' + row.id + '/';
      link.textContent = '발행한 글 보기';
      output.replaceChildren(link);
    } catch {
      if (current === row) output.textContent = '발행하지 못했습니다. 저장 버전을 확인해 주세요.';
    } finally { publishButton.disabled = false; }
  };
}
