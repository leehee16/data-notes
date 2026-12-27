// 글묶음. 한 글이 여러 묶음에 들 수 있다. '묶음' 탭의 카드, 글 하나를 묶음에 넣고 빼는 팝업, 새 묶음과 이름 고치기.
// 표 post_groups(묶음)와 post_group_decisions(누가 넣고 뺐는지). 정해진 결과는 뷰 post_group_posts에서 읽는다.
import { button, el, field, icon, iconButton } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { groupCard, postCard } from '../../design/glass-card.js';
import { groupPosts } from './group-logic.js';

const columns = 'id,name,created_at,trashed_at,maker:writers!blog_post_groups_writer_fkey(name)';
const cardOf = ({id, cover_image_id, summary, writers}) => ({id, image:cover_image_id, summary, writer:writers?.name});

// drafts(): 지금 읽어 둔 글. showImages: 표지 주소를 넣는 함수(admin/images.js). onOpen(글 id): 읽기로 연다. onChange(): 묶음이 바뀌었을 때
export function mountPostGroups(client, {notice, drafts, showImages, onOpen, onChange, shapes}) {
  let groups = [], links = [], disposed = false, target = null, busy = false, renamed = null, undoTimer;
  const element = el('div');
  const rows = el('ul', null, 'tile-grid draft-cards'), frame = el('div', null, 'tile-frame');
  frame.append(rows);
  const empty = el('p', '아직 묶음이 없어요.', 'ui-empty');
  element.append(empty, frame);
  const live = () => groups.filter(group => !group.trashed_at);
  const postsOf = group => groupPosts(group, links, drafts());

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
  picker.foot.append(button('새 묶음', {className:'ui-popup-start', onClick:() => openMaker()}), button('취소', {onClick:picker.requestClose}), button('저장', {primary:true, submit:true}));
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
    if (live().length) picker.open(); else openMaker();
  }

  // ---- 새 묶음: 만들면서 이 글을 넣는다. 앞 팝업에서 바꾼 것도 함께 저장한다.
  const nameInput = el('input', null, 'control');
  nameInput.maxLength = 60;
  let list = [];
  const maker = popup({title:'새 묶음', changed:() => Boolean(nameInput.value.trim()), onClose:() => notice.clear('bad'), onSubmit:async () => {
    const name = nameInput.value.trim();
    if (!name) { notice.bad('묶음 이름을 적어 주세요.'); nameInput.focus(); return; }
    const saved = await save(maker, async () => {
      // 종류는 이제 쓰지 않는다. 표에서 type 칸을 지울 때 같이 뺀다.
      const {id} = must(await client.schema('blog').from('post_groups').insert({name, type:'series'}).select('id').single());
      await decide([...list, {id, included:true}]);
    });
    if (saved) { maker.close(); notice.ok('묶음을 만들었어요.'); }
  }});
  maker.body.append(field('이름', nameInput));
  maker.foot.append(button('취소', {onClick:maker.requestClose}), button('저장', {primary:true, submit:true}));
  function openMaker() {
    list = picker.isOpen ? changes() : [];
    picker.close();
    nameInput.value = '';
    maker.open(nameInput);
  }

  // ---- 묶음 하나의 ⋯: 이름 고치기, 휴지통으로
  const renameInput = el('input', null, 'control');
  renameInput.maxLength = 60;
  const renamer = popup({title:'이름 고치기', changed:() => renameInput.value.trim() !== renamed?.name, onClose:() => notice.clear('bad'), onSubmit:async () => {
    const name = renameInput.value.trim();
    if (!name) { notice.bad('묶음 이름을 적어 주세요.'); renameInput.focus(); return; }
    if (name === renamed.name) { renamer.close(); return; }
    if (await save(renamer, () => update(renamed, {name, name_writer:'hojin'}))) { renamed = {...renamed, name}; renamer.close(); notice.ok('저장했어요.'); }
  }});
  renamer.body.append(field('이름', renameInput));
  renamer.foot.append(button('취소', {onClick:renamer.requestClose}), button('저장', {primary:true, submit:true}));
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
      item('이름 고치기', shapes.edit, () => { renamed = group; renameInput.value = group.name; renamer.open(renameInput); }),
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

  // ---- 든 글 보기: 홈의 팝업과 같은 모양
  function show(group) {
    const posts = postsOf(group);
    const box = popup({title:group.name, onClose:() => box.element.remove()});
    const items = el('ul', null, 'glass-inside');
    items.append(...posts.map(post => {
      const row = el('li'), title = el('button', post.title);
      title.type = 'button';
      title.addEventListener('click', () => { box.close(); onOpen(post.id); });
      row.append(postCard(cardOf(post), title));
      return row;
    }));
    box.body.append(el('p', posts.length + '편', 'glass-count-line'), items);
    box.open();
    void showImages?.(items, {small:true});
  }

  function cardElement(group) {
    const row = el('li', null, 'draft-card draft-card-wide'), title = el('button', group.name);
    title.type = 'button';
    title.setAttribute('aria-haspopup', 'dialog');
    title.addEventListener('click', () => show(group));
    const more = iconButton(group.name + ' 더 보기', shapes.more, {className:'ui-row-action draft-more', hint:'더 보기', onClick:() => openMenu(group)});
    more.setAttribute('aria-haspopup', 'dialog');
    row.append(groupCard(postsOf(group).map(cardOf), title), more);
    return row;
  }
  // 휴지통의 묶음 하나
  function rowElement(group) {
    const row = el('li', null, 'draft-row'), top = el('div', null, 'draft-row-top');
    const restore = button('되살리기', {small:true, onClick:() => void setTrashed(group, false)});
    restore.setAttribute('aria-label', group.name + ' 되살리기');
    top.append(el('span', group.name, 'draft-row-title'), restore);
    row.append(top, el('p', ['묶음', postsOf(group).length + '편', group.maker?.name].filter(Boolean).join(' · '), 'draft-row-meta'));
    return row;
  }
  function render() {
    empty.hidden = live().length > 0;
    rows.replaceChildren(...live().map(cardElement));
    void showImages?.(rows, {small:true});
  }

  async function read() {
    const [found, inside] = await Promise.all([
      client.schema('blog').from('post_groups').select(columns).order('created_at', {ascending:false}).order('id').then(must),
      client.schema('blog').from('post_group_posts').select('group_id,draft_id').then(must)]);
    if (disposed) return;
    groups = found;
    links = inside;
    render();
    onChange();
  }
  return {
    element, choose, render, popups:[picker.element, maker.element, renamer.element, menu.element],
    get total() { return live().length; },
    trashed:() => groups.filter(group => group.trashed_at).map(rowElement),
    async refresh() { try { await read(); return true; } catch { return false; } },
    leave() { endUndo(); for (const box of [picker, maker, renamer, menu]) box.close(); },
    dispose() { disposed = true; endUndo(); for (const box of [picker, maker, renamer, menu]) box.close(); rows.replaceChildren(); },
  };
}
