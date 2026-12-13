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
const { url, key } = document.body.dataset;

function clearEditor() {
  element('publish-status')?.replaceChildren();
  delete saveStatus.dataset.state;
  saveStatus.textContent = '';
  current = null;
  dirty = false;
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
    client = createClient(url, key, {auth:{storage: sessionStorage, storageKey:'data-notes-admin', flowType:'pkce', detectSessionInUrl:false}});
    const google = element('google-login');
    if (google) {
      google.onclick = async () => {
        if (google.disabled) return;
        google.disabled = true;
        try {
          const redirectTo = google.dataset.callback;
          if (redirectTo !== location.origin + '/data-notes/admin/google/callback/') throw new Error();
          sessionStorage.setItem('data-notes-google-start', String(Date.now()));
          const result = await client.auth.signInWithOAuth({provider:'google', options:{redirectTo}});
          if (result.error) throw result.error;
        } catch {
          sessionStorage.removeItem('data-notes-google-start');
          status('Google 로그인을 시작하지 못했습니다. 이메일 로그인을 이용해 주세요.');
          google.disabled = false;
        }
      };
      window.addEventListener('pageshow', () => { google.disabled = false; });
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
