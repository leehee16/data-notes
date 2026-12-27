import { parseTags, validTags, tagLimitMessage } from './draft-taxonomy.js';
import { mountDraftManager } from './draft-manager.js';
import { mountReader } from './reader.js';
import { mountPublicPicker } from './public-picker.js';
import { createMarkdown } from './markdown.js';
import { mountBlocks, useImages } from './blocks-view.js';
import { createImagePicker } from './image-picker.js';
import { createImages } from '../../images.js';
import {createNotice} from '../../design/notice.js';
import {ask, popup} from '../../design/popup.js';
import {button} from '../../design/ui.js';

// head: 글 관리 화면의 제목 줄(pageHead). 목록 화면에서만 넘어온다.
export function mountDraftEditor(panel, client, owner, view, onSaved, head) {
  const element = id => panel.querySelector('#' + id);
  const editor = element('editor');
  const saveButton = element('save');
  const notice = createNotice(panel);
  const images = createImages(client, owner);
  useImages(images.show);
  let current, manager, back, reader, picker;
  let dirty = false;
  const markdown = createMarkdown();
  function preview(body) {
    element('preview').innerHTML = markdown.render(body);
    mountBlocks(element('preview'), popup);
  }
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
        markdownControl = mountMarkdownEditor(editor, createImagePicker(images, notice));
      }
    } catch { /* The existing textarea and preview remain usable. */ }
    finally { if (markdownLoading === pending) markdownLoading = null; }
  }

  function clearEditor() {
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
    current = row;
    for (const field of ['title', 'category', 'body']) editor.elements[field].value = row[field];
    editor.elements.tags.value = (row.topics ?? []).join(', ');
    preview(row.body);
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
    preview(inputs.body.value);
  };
  element('fresh').onclick = async () => {
    if (await canLeave()) showDraft({ id: crypto.randomUUID(), title: '', category: '', body: '', revision: 0 });
  };
  if (view === 'editor') {
    element('draft-list-title').hidden = true;
    element('list').hidden = true;
    picker = mountPublicPicker(client, owner, {notice, showImages:images.show, onSaved:(id, publication) => {
      reader.setPublic(id, publication);
      manager.setPublic(id, publication);
    }, onGone:async id => {
      if (reader.element.hidden) await manager.refresh();
      else if (!reader.dirty()) await reader.open(id); // 쓰던 코멘트가 있으면 화면을 그대로 둔다
      notice.bad('다른 곳에서 글이 바뀌었어요. 다시 골라 주세요.');
    }});
    manager = mountDraftManager(client, owner, row => {
      manager.element.hidden = true;
      if (head) head.actions.hidden = true;
      back.hidden = false;
      showDraft(row);
    }, head, async (draftId, commentId) => {
      if (!await reader.open(draftId, commentId)) return;
      manager.element.hidden = true;
    }, images.show, picker.open);
    // 글 읽기에서 목록으로 돌아오면 보던 탭과 쪽이 그대로다.
    reader = mountReader(client, owner, {onBack:() => { manager.element.hidden = false; void manager.refresh(); }, onEdit:manager.edit, onPublic:picker.open});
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
    editor.before(manager.element, back, reader.element, picker.element);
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
      const drafts = client.schema('blog').from('drafts');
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
  if (view === 'new') element('fresh').click();
  return {
    refresh: () => manager?.refresh() ?? Promise.resolve(true),
    leave: () => { picker?.close(); manager?.leave(); reader?.leave(); },
    async confirmExit() {
      if (!await canLeave()) return false;
      window.removeEventListener('beforeunload',beforeUnload);
      return true;
    },
    dispose() {
      owner = null;
      window.removeEventListener('beforeunload', beforeUnload);
      clearEditor();
      picker?.dispose();
      manager?.dispose();
      reader?.dispose();
    },
  };
}
