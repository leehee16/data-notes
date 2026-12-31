// 글묶음. 한 글이 여러 묶음에 들 수 있다. '묶음' 탭의 카드, 글 하나를 묶음에 넣고 빼는 팝업, 새 묶음과 고치기.
// 표 post_groups(묶음), post_group_categories(묶음이 저절로 받는 카테고리), post_group_decisions(누가 넣고 뺐는지). 정해진 결과는 뷰 post_group_posts에서 읽는다.
// 묶음 안의 차례는 post_group_positions에 있다.
import { button, el, field, icon, iconButton, tileDrawer } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { groupCard } from '../../design/glass-card.js';
import { writerName } from '../../design/badges.js';
import { groupPosts, positionRows } from './group-logic.js';
import { cardOf } from '../../shared/post/post-summary.js';
import { mountGroupPage } from './group-page.js';

const columns = 'id,name,created_at,trashed_at,maker:writers!blog_post_groups_writer_fkey(name,badge)';

// drafts(): 지금 읽어 둔 글. categories: 글 카테고리(categories.js). showImages: 표지 주소를 넣는 함수(admin/images.js). onOpen(글 id): 읽기로 연다. onChange(): 묶음이 바뀌었을 때
// onShow(묶음 id): 묶음 카드를 눌렀을 때. onLeave(): 묶음 페이지에서 목록으로
// canManage: 묶음을 만들고 고칠 수 있는 계정인지
export function mountPostGroups(client, {notice, canManage, drafts, categories, showImages, onOpen, onShow, onLeave, onChange, shapes}) {
  let groups = [], links = [], rules = [], positions = [], disposed = false, target = null, busy = false, undoTimer;
  const element = el('div');
  const rows = el('ul', null, 'tile-grid draft-cards'), frame = el('div', null, 'tile-frame');
  frame.append(rows);
  const empty = el('p', '아직 묶음이 없어요.', 'ui-empty');
  element.append(empty, frame);
  const live = () => groups.filter(group => !group.trashed_at);
  const postsOf = group => groupPosts(group, links, drafts(), positions);
  // 카드의 그림은 차례와 상관없이 가장 새 글의 것
  const newestOf = posts => posts.reduce((found, post) => !found || new Date(post.created_at) > new Date(found.created_at) ? post : found, null);

  const failed = () => { if (!disposed) notice.bad('저장하지 못했어요. 다시 눌러 주세요.'); };
  // 한 번에 하나씩 저장한다. run이 돌려준 {error}가 없으면 true
  async function save(box, run) {
    if (busy || disposed) return false;
    busy = true;
    box?.setBusy(true);
    notice.busy('저장 중…');
    try {
      await run();
      await read();
      if (disposed) return false;
      notice.clear();
      return true;
    } catch { failed(); return false; }
    finally { busy = false; box?.setBusy(false); }
  }
  const must = ({data, error}) => { if (error) throw error; return data; };
  const decide = list => list.length ? client.schema('blog').from('post_group_decisions')
    .upsert(list.map(({id, included}) => ({group_id:id, draft_id:target.id, included, decided_at:new Date().toISOString()})), {onConflict:'group_id,draft_id,writer'}).then(must) : null;

  // ---- 글 하나를 묶음에 넣고 빼기
  const choices = el('div', null, 'public-choices');
  const context = el('p', null, 'draft-meta-context');
  let before = new Set();
  const picked = () => [...choices.querySelectorAll('input:checked')].map(input => input.value);
  const changes = () => { const now = new Set(picked()); return live().filter(({id}) => now.has(id) !== before.has(id)).map(({id}) => ({id, included:now.has(id)})); };
  const picker = popup({title:'묶음', changed:() => changes().length > 0, onClose:() => notice.clear('bad'), onSubmit:async () => {
    const list = changes();
    if (!list.length) { picker.close(); return; }
    if (await save(picker, () => decide(list))) { picker.close(); notice.ok('저장했어요.'); }
  }});
  picker.body.append(context, choices);
  picker.foot.append(button('새 묶음', {className:'ui-popup-start', onClick:makeWithPost}), button('취소', {onClick:picker.requestClose}), button('저장', {primary:true, submit:true}));
  function choice(value, label, line, checked) {
    const row = el('label', null, 'public-choice'), input = el('input');
    Object.assign(input, {type:'checkbox', name:'group', value, checked});
    row.append(input, el('span', label), el('small', line));
    return row;
  }
  // 글 관리의 ⋯에서 부른다. 묶음이 하나도 없으면 바로 새 묶음을 만든다.
  function choose(draft) {
    target = draft;
    context.textContent = draft.title;
    before = new Set(links.filter(link => link.draft_id === draft.id).map(link => link.group_id));
    choices.replaceChildren(...live().map(group => choice(group.id, group.name, `${postsOf(group).length}편`, before.has(group.id))));
    if (live().length) picker.open(); else makeWithPost();
  }

  // ---- 새 묶음과 고치기: 이름과 저절로 넣을 카테고리. 글의 ⋯에서 왔으면 그 글을 넣고, 앞 팝업에서 바꾼 것도 함께 저장한다.
  const nameInput = el('input', null, 'control');
  nameInput.maxLength = 60;
  const topics = el('div', null, 'ui-chips'), topicField = el('div', null, 'ui-field');
  topics.setAttribute('role', 'group');
  topics.setAttribute('aria-label', '저절로 넣을 카테고리');
  topicField.append(el('span', '저절로 넣을 카테고리'), topics);
  const categoriesOf = group => rules.filter(row => row.group_id === group?.id).map(row => row.category_id);
  const pickedTopics = () => [...topics.querySelectorAll('[aria-pressed="true"]')].map(node => node.dataset.value);
  let editing = null, list = [];
  const renamed = () => nameInput.value.trim() !== (editing?.name ?? '');
  const topicChanges = () => {
    const seen = [...topics.children].map(node => node.dataset.value); // 목록을 못 읽어 안 보이는 것은 그대로 둔다
    const old = categoriesOf(editing).filter(id => seen.includes(id)), now = pickedTopics();
    return {added:now.filter(id => !old.includes(id)), removed:old.filter(id => !now.includes(id))};
  };
  const edited = () => { const {added, removed} = topicChanges(); return renamed() || added.length + removed.length > 0; };
  const table = () => client.schema('blog').from('post_group_categories');
  async function saveTopics(id, {added, removed}) {
    if (added.length) must(await table().upsert(added.map(category_id => ({group_id:id, category_id})), {onConflict:'group_id,category_id', ignoreDuplicates:true}));
    if (removed.length) must(await table().delete().eq('group_id', id).in('category_id', removed));
  }
  const editor = popup({changed:edited, onClose:() => notice.clear('bad'), onSubmit:async () => {
    const name = nameInput.value.trim(), group = editing;
    if (!name) { notice.bad('묶음 이름을 적어 주세요.'); nameInput.focus(); return; }
    if (group && !edited()) { editor.close(); return; }
    const changed = topicChanges();
    const saved = await save(editor, async () => {
      if (group) {
        if (renamed()) await update(group, {name, name_writer:'hojin'});
        await saveTopics(group.id, changed);
        return;
      }
      // 종류는 이제 쓰지 않는다. 표에서 type 칸을 지울 때 같이 뺀다.
      const {id} = must(await client.schema('blog').from('post_groups').insert({name, type:'series'}).select('id').single());
      await saveTopics(id, changed);
      if (target) await decide([...list, {id, included:true}]);
    });
    if (saved) { editor.close(); notice.ok(group ? '저장했어요.' : '묶음을 만들었어요.'); }
  }});
  editor.body.append(field('이름', nameInput), topicField);
  editor.foot.append(button('취소', {onClick:editor.requestClose}), button('저장', {primary:true, submit:true}));
  function drawTopics() {
    const chosen = categoriesOf(editing);
    topics.replaceChildren(...categories.list.map(({id, name}) => {
      const node = el('button', name, 'ui-chip');
      node.type = 'button';
      node.dataset.value = id;
      node.setAttribute('aria-pressed', String(chosen.includes(id)));
      node.addEventListener('click', () => node.setAttribute('aria-pressed', String(node.getAttribute('aria-pressed') !== 'true')));
      return node;
    }));
    topicField.hidden = !topics.children.length;
  }
  function openEditor(group) {
    editing = group;
    editor.heading.textContent = group ? '고치기' : '새 묶음';
    nameInput.value = group?.name ?? '';
    drawTopics();
    editor.open(group ? undefined : nameInput);
  }
  // 글의 ⋯에서 새 묶음
  function makeWithPost() {
    list = picker.isOpen ? changes() : [];
    picker.close();
    openEditor(null);
  }

  // ---- 묶음 하나의 ⋯: 고치기, 휴지통으로
  const menu = popup();
  menu.body.classList.add('draft-menu');
  const update = (group, fields) => client.schema('blog').from('post_groups').update(fields).eq('id', group.id).select('id').single().then(must);
  function openMenu(group) {
    const item = (text, shape, run) => {
      const node = button('', {onClick:() => { menu.close(); run(); }});
      node.append(icon(shape), text);
      return node;
    };
    menu.heading.textContent = group.name;
    menu.body.replaceChildren(
      item('고치기', shapes.edit, () => openEditor(group)),
      item('휴지통으로', 'trash', () => void setTrashed(group, true)));
    menu.open();
  }
  // 휴지통으로 옮긴 묶음은 5초 동안 말풍선에서, 그 뒤에는 휴지통 탭에서 되살린다. 든 글은 그대로 있다.
  const endUndo = () => { clearTimeout(undoTimer); notice.endUndo(); };
  async function setTrashed(group, trashed) {
    if (!await save(null, () => update(group, {trashed_at:trashed ? new Date().toISOString() : null}))) return;
    if (!trashed) { notice.ok('되살렸어요.'); return; }
    endUndo();
    notice.undo('휴지통으로 옮겼어요.', () => { endUndo(); void setTrashed(group, false); });
    undoTimer = setTimeout(endUndo, 5000);
  }

  // ---- 묶음 페이지. 열어 둔 동안 묶음이나 글이 바뀌면 다시 그린다.
  let opened = null;
  const view = mountGroupPage({moreShape:shapes.more, onBack:() => onLeave(), onOpen,
    onMore:() => { const group = live().find(({id}) => id === opened); if (group) openMenu(group); },
    onSaveOrder:async ids => {
      const rows = positionRows(opened, ids);
      const saved = await save(null, () => client.schema('blog').from('post_group_positions').upsert(rows, {onConflict:'group_id,draft_id'}).then(must));
      if (saved) notice.ok('저장했어요.');
      return saved;
    }});
  function drawPage() {
    const group = live().find(({id}) => id === opened);
    if (group) view.draw(group, postsOf(group), canManage);
    return Boolean(group);
  }
  function openPage(id) {
    opened = id;
    if (!drawPage()) { opened = null; return false; }
    view.element.hidden = false;
    return true;
  }
  function closePage() {
    opened = null;
    view.stopOrdering();
    view.element.hidden = true;
  }

  function cardElement(group) {
    const row = el('li', null, 'draft-card'), title = el('button', group.name);
    title.type = 'button';
    title.addEventListener('click', () => onShow(group.id));
    const more = iconButton(group.name + ' 더 보기', shapes.more, {className:'ui-row-action draft-more glass-button', hint:'더 보기', onClick:() => openMenu(group)});
    more.setAttribute('aria-haspopup', 'dialog');
    more.hidden = !canManage;
    const posts = postsOf(group), newest = newestOf(posts);
    row.append(groupCard(posts.map(cardOf), title, 'div', newest && cardOf(newest)), more);
    return row;
  }
  const drawCards = tileDrawer(rows, cardElement, group => [group, postsOf(group).map(cardOf)]);
  // 휴지통의 묶음 하나
  function rowElement(group) {
    const row = el('li', null, 'draft-row'), top = el('div', null, 'draft-row-top');
    const restore = button('되살리기', {small:true, onClick:() => void setTrashed(group, false)});
    restore.setAttribute('aria-label', group.name + ' 되살리기');
    top.append(el('span', group.name, 'draft-row-title'));
    if (canManage) top.append(restore);
    const meta = el('p', '묶음 · ' + postsOf(group).length + '편', 'draft-row-meta');
    if (group.maker) meta.append(' · ', writerName(group.maker.name, group.maker.badge));
    row.append(top, meta);
    return row;
  }
  function render() {
    empty.hidden = live().length > 0;
    drawCards(live());
    void showImages?.(rows, {small:true});
    // 열어 둔 묶음이 휴지통으로 갔으면 목록으로
    if (opened && !drawPage()) { view.stopOrdering(); onLeave(); }
  }

  async function read() {
    const [found, inside, picked, placed] = await Promise.all([
      client.schema('blog').from('post_groups').select(columns).order('created_at', {ascending:false}).order('id').then(must),
      client.schema('blog').from('post_group_posts').select('group_id,draft_id').then(must),
      client.schema('blog').from('post_group_categories').select('group_id,category_id').then(must),
      // 표가 아직 없거나 못 읽으면 쓴 차례로 보인다
      client.schema('blog').from('post_group_positions').select('group_id,draft_id,position').then(({data}) => data ?? [])]);
    if (disposed) return;
    groups = found;
    links = inside;
    rules = picked;
    positions = placed;
    render();
    onChange();
  }
  return {
    element, choose, render, popups:[picker.element], page:view.element, openPage, closePage, focusPage:view.focus, orderChanged:view.dirty,
    // 묶음 탭의 +
    make() { target = null; list = []; openEditor(null); },
    get total() { return live().length; },
    trashed:() => groups.filter(group => group.trashed_at).map(rowElement),
    async refresh() { try { await read(); return true; } catch { return false; } },
    leave() { endUndo(); for (const box of [picker, editor, menu]) box.close(); },
    dispose() { disposed = true; endUndo(); for (const box of [picker, editor, menu]) { box.close(); box.element.remove(); } rows.replaceChildren(); },
  };
}
