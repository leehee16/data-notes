import { MarkdownIt } from './vendor/editor-deps.js';

export function mountDraftEditor(panel, client, owner, view, onSaved) {
  const element = id => panel.querySelector('#' + id);
  const editor = element('editor');
  const saveButton = element('save');
  const saveStatus = element('save-status');
  const status = message => { element('draft-status').textContent = message; };
  let current, listRequest = 0;
  let dirty = false;
  const markdown = new MarkdownIt({ html: false });
  markdown.disable('image');
  markdown.validateLink = href => {
    try { return ['https:', 'http:'].includes(new URL(href, location.href).protocol); }
    catch { return false; }
  };
  let markdownControl, markdownLoading;
  async function enhanceMarkdown() {
    if (!owner || !current) return;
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
    if (editor.isConnected) editor.elements.title.focus();
    void enhanceMarkdown();
  }
  const canLeave = () => !dirty || confirm('저장하지 않은 변경을 닫을까요?');
  const beforeUnload = event => {
    if (dirty) { event.preventDefault(); event.returnValue = ''; }
  };
  window.addEventListener('beforeunload', beforeUnload);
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
    if (!account || view === 'new') return;
    const request = ++listRequest;
    const { data, error } = await client.from('blog_drafts').select('id,title,category,body,revision')
      .eq('author_id', account).order('created_at', { ascending: false });
    if (owner !== account || request !== listRequest) return;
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
      onSaved();
      try { await loadList(); }
      catch {
        if (owner === account && current === data) saveStatus.textContent += ' 목록은 새로고침해 확인해 주세요.';
      }
    } catch {
      if (owner === account && current === row) {
        saveStatus.dataset.state = 'error';
        saveStatus.textContent = '임시저장을 확인하지 못했습니다. 입력 내용은 편집기에 남아 있습니다.';
      }
    } finally { if (owner === account) { saveButton.removeAttribute('aria-disabled'); saveButton.removeAttribute('aria-busy'); } }
  };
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
        link.href = new URL('/data-notes/notes/published-' + row.id + '/', location.origin);
        link.textContent = '발행한 글 보기';
        output.replaceChildren(link);
      } catch {
        if (current === row) output.textContent = '발행하지 못했습니다. 저장 버전을 확인해 주세요.';
      } finally { publishButton.disabled = false; }
    };
  }
  if (view === 'new') element('fresh').click();
  return {
    refresh() {
      return loadList().then(() => { status(''); return true; }).catch(() => {
        if (owner) status('목록을 불러오지 못했습니다. 다시 열어 주세요.');
      return false;
      });
    },
    dispose() {
      owner = null;
      window.removeEventListener('beforeunload', beforeUnload);
      clearEditor();
      element('list').replaceChildren();
    },
  };
}
