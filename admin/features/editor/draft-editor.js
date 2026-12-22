import { parseTags, validTags, tagLimitMessage } from './draft-taxonomy.js';
import { mountDraftManager } from './draft-manager.js';
import { MarkdownIt } from '../../vendor/editor-deps.js';

// head: 글 관리 화면의 제목 줄(pageHead). 목록 화면에서만 넘어온다.
export function mountDraftEditor(panel, client, owner, view, onSaved, head) {
  const element = id => panel.querySelector('#' + id);
  const editor = element('editor');
  const saveButton = element('save');
  const saveStatus = element('save-status');
  let current, manager, back;
  let dirty = false;
  const warning = '저장하지 않은 변경사항이 사라집니다. 이 페이지를 나갈까요?';
  const unsavedNote = document.createElement('p');
  unsavedNote.className = 'draft-unsaved-note';
  unsavedNote.textContent = '저장하지 않고 나가면 변경사항이 사라집니다.';
  unsavedNote.hidden = true;
  if (view === 'new') saveButton.parentNode.insertBefore(unsavedNote,saveButton);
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
    const pending = import('../../markdown-editor.js');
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
    setDirty(false);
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
    editor.elements.tags.value = (row.topics ?? []).join(', ');
    element('preview').innerHTML = markdown.render(row.body);
    setDirty(false);
    editor.hidden = false;
    if (editor.isConnected) editor.elements.title.focus();
    void enhanceMarkdown();
  }
  const canLeave = () => !dirty || confirm('저장하지 않은 변경을 닫을까요?');
  function beforeUnload(event) {
    if (dirty) { event.preventDefault(); event.returnValue = ''; }
  }
  function setDirty(value) {
    dirty = value;
    unsavedNote.hidden = !value;
    if (value) window.addEventListener('beforeunload',beforeUnload);
    else window.removeEventListener('beforeunload',beforeUnload);
  }
  editor.oninput = () => {
    if (!current) return;
    const inputs = editor.elements;
    const nextDirty = inputs.title.value !== current.title || inputs.category.value !== current.category ||
      inputs.body.value !== current.body ||
      JSON.stringify(parseTags(inputs.tags.value)) !== JSON.stringify(current.topics ?? []);
    if (nextDirty !== dirty && saveButton.getAttribute('aria-busy') !== 'true') {
      delete saveStatus.dataset.state;
      saveStatus.textContent = nextDirty ? '저장하지 않은 변경사항' : '';
    }
    setDirty(nextDirty);
    element('preview').innerHTML = markdown.render(inputs.body.value);
  };
  element('fresh').onclick = () => {
    if (canLeave()) showDraft({ id: crypto.randomUUID(), title: '', category: '', body: '', revision: 0 });
  };
  if (view === 'editor') {
    element('draft-list-title').hidden = true;
    element('list').hidden = true;
    manager = mountDraftManager(client, owner, row => {
      manager.element.hidden = true;
      if (head) head.actions.hidden = true;
      back.hidden = false;
      showDraft(row);
    }, head);
    back = document.createElement('button');
    back.type = 'button';
    back.className = 'button draft-back';
    back.textContent = '목록으로';
    back.hidden = true;
    back.onclick = () => {
      if (saveButton.getAttribute('aria-busy') === 'true' || !canLeave()) return;
      clearEditor();
      back.hidden = true;
      manager.element.hidden = false;
      if (head) head.actions.hidden = false;
      manager.element.querySelector('input[type="search"]').focus();
      void manager.refresh();
    };
    editor.before(manager.element, back);
  }
  editor.onsubmit = async event => {
    event.preventDefault();
    const row = current;
    const account = owner;
    if (!row || !account || saveButton.getAttribute('aria-disabled') === 'true') return;
    const submittedTags = editor.elements.tags.value;
    const submittedCategory = editor.elements.category.value;
    const topics = parseTags(submittedTags);
    const fields = {title: editor.elements.title.value.trim(), category: submittedCategory.trim(),
      body: editor.elements.body.value, topics};
    if (!fields.title) { saveStatus.dataset.state = 'error'; saveStatus.textContent = '제목을 입력해 주세요.'; return; }
    if (!validTags(topics)) { saveStatus.dataset.state = 'error'; saveStatus.textContent = tagLimitMessage; return; }
    saveButton.setAttribute('aria-disabled', 'true');
    saveButton.setAttribute('aria-busy', 'true');
    saveStatus.dataset.state = 'loading';
    saveStatus.textContent = '저장 중…';
    const submittedTitle = editor.elements.title.value;
    try {
      const drafts = client.from('blog_drafts');
      const query = row.revision
        ? drafts.update({...fields, revision: row.revision + 1}).eq('author_id', account).eq('id', row.id).eq('revision', row.revision)
        : drafts.insert({...fields, id: row.id});
      const {data, error} = await query.select('id,title,category,body,topics,revision').maybeSingle();
      if (owner !== account) return;
      if (error) throw error;
      if (!data) {
        saveStatus.dataset.state = 'error';
        saveStatus.textContent = '다른 곳에서 변경된 글입니다. 현재 입력은 그대로 남아 있어요.';
        return;
      }
      if (current === row) {
        current = data;
        setDirty(editor.elements.title.value !== submittedTitle ||
          editor.elements.category.value !== submittedCategory || editor.elements.tags.value !== submittedTags ||
          editor.elements.body.value !== fields.body);
        if (!dirty) {
          editor.elements.title.value = data.title;
          editor.elements.category.value = data.category;
          editor.elements.tags.value = (data.topics ?? []).join(', ');
        }
        delete saveStatus.dataset.state;
        saveStatus.textContent = dirty ? '이전 내용 저장 완료 · 새 변경사항은 임시저장해 주세요.' : '임시저장 완료';
      }
      onSaved();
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
        link.href = new URL('/notes/published-' + row.id + '/', location.origin);
        link.textContent = '발행한 글 보기';
        output.replaceChildren(link);
      } catch {
        if (current === row) output.textContent = '발행하지 못했습니다. 저장 버전을 확인해 주세요.';
      } finally { publishButton.disabled = false; }
    };
  }
  if (view === 'new') element('fresh').click();
  return {
    refresh: () => manager?.refresh() ?? Promise.resolve(true),
    leave: () => manager?.leave(),
    confirmExit() {
      if (dirty && !window.confirm(warning)) return false;
      window.removeEventListener('beforeunload',beforeUnload);
      return true;
    },
    dispose() {
      owner = null;
      window.removeEventListener('beforeunload', beforeUnload);
      clearEditor();
      manager?.dispose();
    },
  };
}
