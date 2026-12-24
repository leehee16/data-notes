import { parseTags, validTags, tagLimitMessage } from './draft-taxonomy.js';
import { mountDraftManager } from './draft-manager.js';
import { mountReader } from './reader.js';
import { createMarkdown } from './markdown.js';
import {createNotice} from '../../design/notice.js';
import {ask} from '../../design/popup.js';
import {button} from '../../design/ui.js';

// head: 글 관리 화면의 제목 줄(pageHead). 목록 화면에서만 넘어온다.
export function mountDraftEditor(panel, client, owner, view, onSaved, head) {
  const element = id => panel.querySelector('#' + id);
  const editor = element('editor');
  const saveButton = element('save');
  const notice = createNotice(panel);
  let current, manager, back, reader;
  let dirty = false;
  const markdown = createMarkdown();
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
    current = row;
    for (const field of ['title', 'category', 'body']) editor.elements[field].value = row[field];
    editor.elements.tags.value = (row.topics ?? []).join(', ');
    element('preview').innerHTML = markdown.render(row.body);
    setDirty(false);
    editor.hidden = false;
    if (editor.isConnected) editor.elements.title.focus();
    void enhanceMarkdown();
  }
  const canLeave = async () => !dirty || ask('저장하지 않은 내용이 있어요. 닫을까요?', '닫기');
  function beforeUnload(event) {
    if (dirty) { event.preventDefault(); event.returnValue = ''; }
  }
  function setDirty(value) {
    dirty = value;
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
      if (nextDirty) notice.info('저장하지 않은 내용이 있어요.'); else notice.clear('info');
    }
    setDirty(nextDirty);
    element('preview').innerHTML = markdown.render(inputs.body.value);
  };
  element('fresh').onclick = async () => {
    if (await canLeave()) showDraft({ id: crypto.randomUUID(), title: '', category: '', body: '', revision: 0 });
  };
  if (view === 'editor') {
    element('draft-list-title').hidden = true;
    element('list').hidden = true;
    manager = mountDraftManager(client, owner, row => {
      manager.element.hidden = true;
      if (head) head.actions.hidden = true;
      back.hidden = false;
      showDraft(row);
    }, head, async (draftId, commentId) => {
      if (!await reader.open(draftId, commentId)) return;
      manager.element.hidden = true;
    });
    // 글 읽기에서 목록으로 돌아오면 보던 탭과 쪽이 그대로다.
    reader = mountReader(client, owner, {onBack:() => { manager.element.hidden = false; void manager.refresh(); }});
    back = button('목록으로', {className:'draft-back'});
    back.hidden = true;
    back.onclick = async () => {
      if (saveButton.getAttribute('aria-busy') === 'true' || !await canLeave()) return;
      clearEditor();
      back.hidden = true;
      manager.element.hidden = false;
      if (head) head.actions.hidden = false;
      manager.element.querySelector('input[type="search"]').focus();
      void manager.refresh();
    };
    editor.before(manager.element, back, reader.element);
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
    if (!fields.title) { notice.bad('제목을 적어 주세요.'); return; }
    if (!validTags(topics)) { notice.bad(tagLimitMessage); return; }
    saveButton.setAttribute('aria-disabled', 'true');
    saveButton.setAttribute('aria-busy', 'true');
    notice.busy('저장 중…');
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
        notice.bad('다른 곳에서 바뀐 글이에요. 쓰던 글은 그대로 있어요.');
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
        notice.ok(dirty ? '저장했어요. 그 뒤에 쓴 글은 한 번 더 저장해 주세요.' : '저장했어요.');
      }
      onSaved();
    } catch {
      if (owner === account && current === row) {
        notice.bad('저장하지 못했어요. 쓰던 글은 그대로 있어요.');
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
        notice.bad('먼저 임시저장해 주세요.');
        return;
      }
      if (!await ask('저장한 글을 공개 글로 발행할까요?', '발행') || current !== row) return;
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
        if (current === row) notice.bad('발행하지 못했어요. 저장한 글을 확인해 주세요.');
      } finally { publishButton.disabled = false; }
    };
  }
  if (view === 'new') element('fresh').click();
  return {
    refresh: () => manager?.refresh() ?? Promise.resolve(true),
    leave: () => { manager?.leave(); reader?.leave(); },
    async confirmExit() {
      if (!await canLeave()) return false;
      window.removeEventListener('beforeunload',beforeUnload);
      return true;
    },
    dispose() {
      owner = null;
      window.removeEventListener('beforeunload', beforeUnload);
      clearEditor();
      manager?.dispose();
      reader?.dispose();
    },
  };
}
