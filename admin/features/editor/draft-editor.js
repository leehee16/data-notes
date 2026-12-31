import { validTags, tagLimitMessage } from '../../shared/taxonomy/draft-taxonomy.js';
import { replaceTag } from '../../shared/taxonomy/tags.js';
import { mountDraftManager } from './draft-manager.js';
import { mountReader } from './reader.js';
import { mountPublicPicker } from './public-picker.js';
import { mountCategories } from '../../shared/taxonomy/categories.js';
import { createMarkdown } from './markdown.js';
import { mountBlocks, useImages, useQueries } from '../../shared/post/blocks-view.js';
import { createQueries, queryProblem } from '../../shared/post/query-run.js';
import { createImagePicker } from './image-picker.js';
import { createImages } from '../../images.js';
import { createPostTitles } from './post-titles.js';
import { createEntities } from './post-entities.js';
import { drawLinks } from '../../shared/post/post-link.js';
import {createNotice} from '../../design/notice.js';
import {ask, popup} from '../../design/popup.js';
import {button, el} from '../../design/ui.js';
import {autosave} from './autosave.js';
import {postSteps} from './post-steps.js';
import { entityIdsIn } from '../../shared/post/entity-ref.js';
import { readEntities } from './entity-context.js';
import { createEntityPanel } from './entity-panel.js';
import { settled } from '../../back.js';

const columns = 'id,title,category_id,body,topics,revision';

// head: 글 관리 화면의 제목 줄(pageHead). 목록 화면에서만 넘어온다. rights: 이 계정이 할 수 있는 것(rights.js)
export function mountDraftEditor(panel, client, owner, view, onSaved, head, rights, {worklogHref = null, canClip = false} = {}) {
  const element = id => panel.querySelector('#' + id);
  const editor = element('editor');
  const saveButton = element('save');
  const notice = createNotice(panel);
  // 쓰는 칸 위 한 줄: [목록으로] 저장 상태 [다시 저장]. 다시 저장은 저장하지 못했을 때만 보인다.
  const bar = el('div', null, 'edit-bar'), state = el('span', null, 'edit-state');
  state.setAttribute('role', 'status');
  saveButton.textContent = '다시 저장';
  saveButton.setAttribute('form', editor.id);
  bar.hidden = true;
  bar.append(state, saveButton);
  editor.before(bar);
  function say(text, failed = false) { state.textContent = text; saveButton.hidden = !failed; }
  const images = createImages(client, owner);
  useImages(images.show);
  const queries = createQueries(client, owner);
  useQueries(queries, queryProblem);
  let current, manager, back, reader, picker, steps;
  let dirty = false;
  // 창에서 옮긴 카테고리와 태그의 글은 DB에서 이미 옮겨졌다. 쓰고 있는 글도 그것을 저장된 값으로 본다.
  const categories = mountCategories(client, {notice, canManage:rights.manage, onChange:() => void manager?.refresh(), onMoved(id, into) {
    if (current?.category_id === id) current.category_id = into;
  }, onTagMoved(from, to) {
    if (current?.topics) current.topics = replaceTag(current.topics, from, to);
  }});
  const categoryPick = categories.categoryPick({control:editor.elements.category, onPick:() => editor.oninput()});
  const tagField = categories.tagField(editor.elements.tags);
  panel.append(categories.element);
  const markdown = createMarkdown();
  const entities = new Map(); // 미리보기에서 가리킨 엔티티 정보(번호 → 행). 이 화면에서 한 번 읽은 것은 둔다
  const checkedEntities = new Set(); // 읽어 본 번호. 없는 것은 다음에 다시 읽지 않는다
  const entityPanel = createEntityPanel({client, worklogHref, onJump:target => { void openEntityTarget(target); }});
  let entityReading = 0;
  function paintPreview(body) {
    element('preview').innerHTML = markdown.render(body, {entities});
    mountBlocks(element('preview'), popup);
    drawLinks(element('preview'), titles.get, titles.problem);
    for (const link of element('preview').querySelectorAll('a[data-post][href]')) link.target = '_blank'; // 쓰던 글은 그대로 둔다
  }
  // 본문에 새로 생긴 엔티티 참조의 이름을 읽어 미리보기를 다시 그린다.
  function syncEntities(body) {
    const unknown = entityIdsIn(body).filter(id => !checkedEntities.has(id));
    if (!unknown.length) return;
    for (const id of unknown) checkedEntities.add(id);
    const mine = ++entityReading;
    void readEntities(client, unknown).then(found => {
      if (!found) { for (const id of unknown) checkedEntities.delete(id); return; }
      let added = false;
      for (const [id, row] of found) if (!entities.has(id)) { entities.set(id, row); added = true; }
      if (added && current && mine <= entityReading) paintPreview(editor.elements.body.value);
    });
  }
  function preview(body) {
    paintPreview(body);
    syncEntities(body);
  }
  element('preview').addEventListener('click', event => {
    const link = event.target.closest('button.entity-ref[data-entity]');
    if (!link) return;
    const entity = entities.get(link.dataset.entity);
    if (entity) void entityPanel.open(entity, {trigger: link});
  });
  // 엔티티 패널의 문장을 눌렀을 때. 같은 글이면 미리보기의 그 자리로, 다른 글이면 글 읽기로 연다.
  async function openEntityTarget(target) {
    await settled();
    if (!current) return;
    if (target.draftId === current.id) {
      const buttons = [...element('preview').querySelectorAll('button.entity-ref[data-entity]')].filter(node => node.dataset.entity === target.entityId);
      const node = buttons[target.tokenIndex] ?? buttons[0];
      if (!node) return;
      node.scrollIntoView({block:'center'});
      node.focus({preventScroll:true});
      node.setAttribute('data-target', '');
      setTimeout(() => node.removeAttribute('data-target'), 1800);
      return;
    }
    if (!await canLeave()) return;
    if (!current) return;
    const id = target.draftId;
    clearEditor();
    if (head) head.actions.hidden = false;
    await reader.open(id, null, target);
  }
  let markdownControl, markdownLoading;
  const titles = createPostTitles(client, owner, () => {
    if (!current) return;
    preview(editor.elements.body.value);
    markdownControl?.titlesRead();
  });
  const catalog = createEntities(client, () => { // [[ 목록과 칩, 요약에 쓰는 전체 목록
    if (!current) return;
    preview(editor.elements.body.value);
    markdownControl?.entitiesRead();
  }, notice);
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
        markdownControl = mountMarkdownEditor(editor, createImagePicker(images, notice), titles, catalog);
      }
    } catch { /* The existing textarea and preview remain usable. */ }
    finally { if (markdownLoading === pending) markdownLoading = null; }
  }

  function clearEditor() {
    current = null;
    saver.stop();
    setDirty(false);
    bar.hidden = true;
    markdownControl?.destroy();
    markdownControl = null;
    markdownLoading = null;
    editor.reset();
    editor.hidden = true;
    element('preview').replaceChildren();
  }
  function showDraft(row) {
    current = row;
    sent = [];
    stopped = failing = false;
    say(row.revision ? '저장됨' : '');
    bar.hidden = false;
    for (const field of ['title', 'body']) editor.elements[field].value = row[field];
    categoryPick.value = row.category_id;
    tagField.value = row.topics;
    queries.write();
    titles.writing(row.id);
    void catalog.read();
    preview(row.body);
    setDirty(false);
    editor.hidden = false;
    if (editor.isConnected) editor.elements.title.focus();
    void enhanceMarkdown();
  }
  const canLeave = async () => { await flush(); return !dirty || ask('저장하지 않은 내용이 있어요. 닫을까요?', '닫기'); };
  function beforeUnload(event) {
    if (dirty) { event.preventDefault(); event.returnValue = ''; }
  }
  function setDirty(value) {
    dirty = value;
    if (value) window.addEventListener('beforeunload',beforeUnload);
    else window.removeEventListener('beforeunload',beforeUnload);
  }
  // 지금 칸에 적힌 것. 저장할 모양 그대로
  function written() {
    const {title, body} = editor.elements;
    return {title:title.value.trim(), category_id:categoryPick.value, body:body.value, topics:tagField.value};
  }
  // 아직 저장할 수 없으면 그 까닭
  function blocked() {
    const {title, topics} = written();
    return !title ? '제목을 적으면 저장돼요' : !validTags(topics) ? tagLimitMessage : '';
  }
  editor.oninput = () => {
    if (!current) return;
    setDirty(!same(written(), current));
    preview(editor.elements.body.value);
    if (stopped) return;
    if (!dirty) { saver.stop(); say(current.revision ? '저장됨' : ''); return; }
    const reason = blocked();
    if (reason) { saver.stop(); say(reason); return; }
    say('저장 중…');
    saver.changed();
  };
  // 글을 연 자리마다 처음 연 때를 적는다(대시보드의 수신함에서 빠진다). 못 적으면 다음에 열 때 적힌다.
  function enter(mode, id) {
    if (!steps.enter(mode, id)) return false;
    if (!rights.manage) return true; // 수신함은 주인 것이라 주인이 열 때만 빠진다
    client.schema('blog').from('inbox_views').upsert({kind:'post', item_id:id}, {onConflict:'kind,item_id', ignoreDuplicates:true}).then(() => {}, () => {});
    return true;
  }
  element('fresh').onclick = async () => {
    if (await canLeave()) showDraft({ id: crypto.randomUUID(), title: '', category_id: null, body: '', revision: 0 });
  };
  if (view === 'editor') {
    element('list').hidden = true;
    picker = mountPublicPicker(client, owner, {notice, queries, showImages:images.show, onSaved:posts => {
      for (const {id, publication} of posts) reader.setPublic(id, publication);
      manager.setPublic(posts);
    }, onGone:async ids => {
      if (reader.element.hidden) await manager.refresh();
      else if (!reader.dirty()) await reader.open(ids[0]); // 쓰던 코멘트가 있으면 화면을 그대로 둔다
      notice.bad(`다른 곳에서 글${ids.length > 1 ? ' ' + ids.length + '편' : ''}이 바뀌었어요. 다시 골라 주세요.`);
    }});
    manager = mountDraftManager(client, owner, row => {
      if (!enter('edit', row.id)) return false;
      manager.element.hidden = true;
      manager.closeGroup();
      if (head) head.actions.hidden = true;
      showDraft(row);
      return true;
    }, head, {rights, categories, catalog, readDraft:(draftId, commentId) => reader.open(draftId, commentId), showImages:images.show, openPublic:picker.open,
      openGroup:id => void showGroup(id), leaveGroup:() => void leaveGroup()});
    reader = mountReader(client, owner, {rights, queries, catalog, worklogHref, canClip, onShow:id => {
      if (!enter('read', id)) return false;
      manager.element.hidden = true;
      manager.closeGroup();
      return true;
    }, onBack:() => steps.exit(), onEdit:manager.edit, onPublic:picker.open});
    // 묶음 페이지. 카드를 눌렀을 때와 주소(…?group=)로 왔을 때
    async function showGroup(id) {
      if (current && !await canLeave()) return false;
      if (!await manager.showGroup(id)) return false;
      if (!steps.enter('group', id)) { manager.closeGroup(); return false; }
      if (current) clearEditor();
      reader.close();
      manager.element.hidden = true;
      if (head) head.actions.hidden = true;
      manager.focusGroup();
      return true;
    }
    // 묶음 페이지에서 목록으로. 옮겨 놓고 저장하지 않은 차례가 있으면 묻는다
    async function leaveGroup() {
      if (manager.groupOrderChanged() && !await ask('저장하지 않은 순서가 있어요. 닫을까요?', '닫기')) return;
      manager.closeGroup();
      await steps.exit();
    }
    back = button('목록으로', {className:'draft-back'});
    const leaveEdit = async () => {
      if (!await canLeave()) return;
      clearEditor(); // 묶음 페이지로 돌아갈 때 다시 묻지 않게 먼저 치운다
      await steps.exit();
    };
    back.onclick = leaveEdit;
    // 목록으로 돌아오면 보던 탭과 쪽, 보던 자리가 그대로다.
    steps = postSteps(panel, {
      open:({mode, id, comment}) => mode === 'edit' ? manager.edit(id) : mode === 'group' ? showGroup(id) : reader.open(id, comment),
      showList() {
        if (current) clearEditor();
        reader.close();
        manager.closeGroup();
        manager.stopOpening();
        manager.element.hidden = false;
        if (head) head.actions.hidden = false;
        void manager.refresh();
      },
      unsaved:() => dirty || reader.dirty() || manager.groupOrderChanged(),
      leave:mode => mode === 'edit' ? leaveEdit() : mode === 'group' ? leaveGroup() : reader.back(),
    });
    bar.prepend(back);
    bar.before(manager.element, manager.groupPage, reader.element, picker.element);
    if (steps.start()) manager.element.hidden = true;
  }
  // ---- 저장. 손을 멈추면 저절로, 떠날 때와 Ctrl+S·'다시 저장'은 바로. 방문자에게는 다시 공개할 때만 나간다.
  const tableOf = () => client.schema('blog').from('drafts');
  const same = (one, other) => one.title === other.title && one.category_id === other.category_id && one.body === other.body &&
    JSON.stringify(one.topics ?? []) === JSON.stringify(other.topics ?? []);
  let sent = []; // 보냈지만 답을 못 받은 것. 끊긴 사이에 저장되었으면 이어서 쓴다.
  let stopped = false; // 다른 곳에서 바뀐 글이라 더 저장하지 않는다
  let failing = false; // 못 저장했다는 말풍선은 다시 될 때까지 한 번만
  async function send(row, fields) {
    sent.push(fields);
    const query = row.revision
      ? tableOf().update({...fields, revision: row.revision + 1}).eq('author_id', owner).eq('id', row.id).eq('revision', row.revision)
      : tableOf().insert({...fields, id: row.id});
    const {data, error} = await query.select(columns).maybeSingle();
    if (data) return data;
    if (error && error.code !== '23505') throw error;
    // 판이 다르다: 내가 보낸 것이 이미 들어가 있으면 그 판부터 이어 쓴다
    const found = await tableOf().select(columns).eq('author_id', owner).eq('id', row.id).maybeSingle();
    if (found.error) throw found.error;
    if (!found.data || !sent.some(one => same(one, found.data))) return null;
    return same(fields, found.data) ? found.data : send(found.data, fields);
  }
  async function save() {
    const row = current, account = owner;
    if (!row || !account || stopped || !dirty || blocked()) return;
    const fields = written();
    say('저장 중…');
    try {
      const data = await send(row, fields);
      if (owner !== account || current !== row) return;
      if (!data) {
        stopped = true;
        say('다른 곳에서 바뀌었어요');
        notice.bad('다른 곳에서 바뀐 글이에요. 쓰던 글은 그대로 있어요.');
        return;
      }
      sent = [];
      current = data;
      setDirty(!same(written(), data));
      if (!dirty) say('저장됨');
      else if (!blocked()) saver.changed(); // 저장하는 동안 더 고쳤다
      if (failing) notice.clear('bad');
      failing = false;
      onSaved();
    } catch {
      if (owner !== account || current !== row) return;
      say('', true);
      if (!failing) notice.bad('저장하지 못했어요. 쓰던 글은 그대로 있어요.');
      failing = true;
    }
  }
  const saver = autosave(save);
  // 떠나기 전에 남은 것을 저장한다. 연결이 느리면 기다리다 묻는다.
  async function flush() {
    if (!dirty || stopped || blocked()) return;
    const late = new Promise(resolve => setTimeout(resolve, 5000));
    await Promise.race([saver.now().then(() => dirty && !stopped && saveButton.hidden ? saver.now() : null), late]);
  }
  const keep = () => { if (document.visibilityState === 'hidden') void flush(); };
  const again = () => { if (dirty) void saver.now(); };
  document.addEventListener('visibilitychange', keep);
  window.addEventListener('online', again);
  editor.onsubmit = event => {
    event.preventDefault();
    if (!current) return;
    const reason = blocked();
    if (reason) { notice.bad(reason); return; }
    void saver.now();
  };
  if (view === 'new') { void categories.read(); element('fresh').click(); }
  return {
    refresh: () => manager?.refresh() ?? Promise.resolve(true),
    show: () => steps?.show(),
    leave: () => { void flush(); categories.close(); picker?.close(); manager?.leave(); reader?.leave(); },
    async confirmExit() {
      if (!await canLeave()) return false;
      window.removeEventListener('beforeunload',beforeUnload);
      return true;
    },
    dispose() {
      owner = null;
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('visibilitychange', keep);
      window.removeEventListener('online', again);
      entityPanel.close();
      clearEditor();
      categories.dispose();
      steps?.dispose();
      picker?.dispose();
      manager?.dispose();
      reader?.dispose();
    },
  };
}
