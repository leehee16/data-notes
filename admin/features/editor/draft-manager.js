import { createListPager, listPageSize, revealPageTop } from '../../design/list-pager.js';
import { announcePopup, button, chips, controls, el, empty as emptyText, filter, iconButton, searchBox, sorter, tileDrawer, summary as keptSummary, addButton } from '../../design/ui.js';
import { searchWords } from '../../search.js';
import {createNotice} from '../../design/notice.js';
import { mountKeptList } from './kept-list.js';
import { changedPosts } from './public-picker.js';
import { mountPostGroups } from './post-groups.js';
import { mountPlannedPosts } from './planned-posts.js';
import { draftTiles, shapes, trashRow } from './draft-tiles.js';
import { mountDraftMeta } from './draft-meta.js';
import { mountDraftMenu } from './draft-menu.js';
import { summaryOf, summaryPart } from '../../shared/post/post-summary.js';
import { keepShown, pickAll } from './pick-logic.js';
import { bodyPattern, isFound, isPicked } from './find-logic.js';
import { shows } from './public-logic.js';
import { settled } from '../../back.js';
import { matchesRead, readCounts, readModes, readRowFor } from './read-logic.js';
import { hasListFilters, listFiltersFrom, listFiltersUrl, writerChoices } from './list-filters.js';
import { createListFilterView } from './list-filter-view.js';
import { createListLocation } from './list-location.js';
import { loadReads, saveRead, clearRead } from './draft-reads.js';

const columns = 'id,title,category_id,categories(name),topics,revision,created_at,updated_at,trashed_at,is_planned,cover_image_id,writer,writers!blog_drafts_writer_fkey(name,badge),publications(comments_public,published_at),draft_paragraphs(position,content)';
const linePage = 20; // 한 쪽에 놓는 줄 수
// 글의 앞부분은 요약만 뽑고 버린다
const withSummary = ({draft_paragraphs, ...row}) => ({...row, category:row.categories?.name ?? '', summary:summaryOf((draft_paragraphs ?? []).filter(part => part.position !== null).sort((a, b) => a.position - b.position).map(part => part.content))});

// head: 화면 제목 줄. 새 글 버튼을 그 오른쪽에 두고, 목록을 읽는 동안 새로고침 아이콘이 돈다.
// rights: 이 계정이 할 수 있는 것(rights.js). categories: 글 카테고리(categories.js). readDraft(글 id, 코멘트 id): 글 읽기 화면을 연다. showImages: 표지 주소를 넣는 함수(admin/images.js). openPublic(글 또는 글 여러 편): 공개 팝업을 연다
// openGroup(묶음 id): 묶음 페이지로 간다. leaveGroup(): 묶음 페이지에서 목록으로
export function mountDraftManager(client, owner, openDraft, head, {rights, categories, catalog, readDraft, showImages, openPublic, openGroup, leaveGroup}) {
  let items = [], loaded = false, disposed = false, request = 0, controller, opening = 0;
  const initial = listFiltersFrom(location.search);
  let view = initial.tab, trash = view === 'trash', page = 0, mutation = false;
  let reads = new Map(), readsOk = true; // 글 번호 → 내 읽음 줄. 못 읽었으면 readsOk=false이고 읽음 표시를 감춘다
  const readBusy = new Set(); // 저장 중인 글 번호
  const readOf = id => readsOk ? (reads.get(id) ?? null) : undefined;
  let noteCounts = new Map(); // 글 번호 → 코멘트 수(답글 포함). 못 읽으면 비어 있고 수를 감춘다
  const root = el('section', null, 'ui-card ui-card-flat draft-manager');
  root.setAttribute('aria-label','글 목록');
  const toolbar = el('div', null, 'draft-manager-toolbar');
  const views = chips([{value:'active', label:'글'}, {value:'planned', label:'예약글'}, {value:'groups', label:'묶음'}, {value:'kept', label:'코멘트'}, {value:'trash', label:'휴지통'}],
    {label:'글 상태', tabs:true, onChange:switchTo});
  const tabs = views.element;
  const activeTab = tabs.querySelector('[data-value="active"]');
  const plannedTab = tabs.querySelector('[data-value="planned"]');
  const groupTab = tabs.querySelector('[data-value="groups"]');
  const trashTab = tabs.querySelector('[data-value="trash"]');
  const keptTab = tabs.querySelector('[data-value="kept"]');
  // +는 글을 보는 동안 새 글, 묶음을 보는 동안 새 묶음
  const addPost = addButton('새 글', {href:'/editor/new/'}), addGroup = addButton('새 묶음');
  addGroup.addEventListener('click', () => groups.make());
  // 새 글을 이 창에서 열면, 새 글에서 뒤로 갈 때 이 목록으로 돌아온다(compose.js)
  addPost.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    try { sessionStorage.setItem('data-notes-new-from-list', '1'); } catch {}
  });
  head.actions.prepend(addPost, addGroup);
  const setLoading = busy => head.setBusy(busy);
  // 여러 글 고르기. 탭 줄의 '고르기'를 누르면 그 줄이 [취소] 몇 편 [모두] [공개]로 바뀌고, 카드를 누르면 읽기 대신 골라진다.
  let chosen = new Set(), shown = [];
  const word = (text, run) => { const node = el('button', text, 'ui-text'); node.type = 'button'; node.onclick = run; return node; };
  const startPick = word('고르기', () => { picking.isOpen = true; announcePopup(picking); render(); stopPick.focus(); });
  const pickBar = el('div', null, 'draft-pick-bar'), pickCount = el('p', null, 'draft-pick-count');
  pickCount.setAttribute('role', 'status');
  const stopPick = word('취소', () => { picking.requestClose(); startPick.focus(); });
  const pickEvery = word('모두', () => { chosen = pickAll(chosen, shown); render(); });
  const pickPublic = button('공개', {primary:true, small:true, onClick:() => openPublic(shown.filter(({id}) => chosen.has(id)))});
  // 팝업처럼 뒤로 가면 고르기가 끝난다(admin/back.js)
  const picking = {isOpen:false, requestClose() {
    if (!picking.isOpen) return;
    picking.isOpen = false;
    chosen = new Set();
    announcePopup(picking);
    render();
    listLocation.afterPopup();
  }};
  pickBar.append(stopPick, pickCount, pickEvery, pickPublic);
  toolbar.append(tabs, startPick, pickBar);

  const search = searchBox('글');
  let bodies = new Map(); // 찾은 낱말 → 본문에 그 낱말이 있는 글의 번호들
  let show = initial.show, category = initial.category, tags = initial.tags, writer = initial.writer, readMode = initial.status;
  search.value = initial.query;
  const clearPicks = () => { show = category = writer = ''; tags = []; readMode = 'all'; search.value = ''; };
  const clearAll = () => { clearPicks(); reset(); search.focus(); };
  const picks = filter({onReset:clearAll});
  const filterDialog = picks.element.querySelector('dialog');
  filterDialog.classList.add('draft-filter-dialog');
  const filterView = createListFilterView({
    onTag:value => { tags = tags.includes(value) ? tags.filter(tag => tag !== value) : [...tags, value]; reset(); },
    onWriter:value => { writer = value; reset(); },
    onStatus:value => { readMode = value; reset(); },
    onRemove:key => {
      if (key === 'q') search.value = '';
      else if (key === 'show') show = '';
      else if (key === 'category') category = '';
      else if (key === 'writer') writer = '';
      else if (key === 'status') readMode = 'all';
      else if (key.startsWith('tag:')) tags = tags.filter(tag => tag !== key.slice(4));
      reset();
      if (!hasListFilters(filterState())) search.focus();
    }, onClear:clearAll,
  });
  const sort = sorter([['updated','최근 수정순'], ['created','최근 작성순'], ['title','제목순']], {value:initial.sort});
  const layout = chips([{value:'list', label:'목록'}, {value:'compact', label:'간결'}],
    {selected:initial.layout, label:'목록 보기', onChange:() => reset()});
  layout.element.classList.add('draft-layout');
  const keptCount = keptSummary(); // 검색이 없는 탭의 건수는 한 번만 보인다
  const filters = controls(search, keptCount, picks.element, sort.element, layout.element);
  filters.classList.add('draft-list-tools');

  const notice = createNotice(root), loadNotice = createNotice(root), searchNotice = createNotice(root);
  const summary = el('p',null,'draft-count');
  summary.setAttribute('aria-live','polite');
  const rows = el('ul',null,'draft-rows'), frame = el('div',null,'tile-frame');
  frame.append(rows);
  const pager = createListPager(rows, '글 목록 페이지', direction => {
    if (disposed || mutation) return;
    const fromButton = pager.element.contains(document.activeElement);
    page += direction;
    render();
    revealPageTop(rows, fromButton);
  });
  const empty = emptyText('');
  const list = el('div');
  const resultBar = el('div', null, 'draft-result-bar');
  resultBar.append(filterView.active, summary);
  list.append(resultBar, empty, frame, pager.element);
  const kept = mountKeptList(client, {catalog, onOpen:(draftId, commentId) => readDraft(draftId, commentId), onChange:total => {
    keptTab.textContent = '코멘트';
    count();
  }, onFail:() => loadNotice.bad('목록을 불러오지 못했어요. 새로고침을 눌러 주세요.')});

  const groups = mountPostGroups(client, {notice, canManage:rights.manage, drafts:() => items.filter(item => !item.is_planned), categories, showImages, onOpen:id => readDraft(id), onShow:openGroup, onLeave:leaveGroup, shapes, onChange:() => render()});
  const plans = () => items.filter(item => item.is_planned && !item.trashed_at);
  const planned = mountPlannedPosts({rights, notice, add:addPlan, read:readPlan, trash:row => void setTrashed(row, true),
    save:async (row, fields) => Boolean(await update(row, fields, '저장했어요.')),
    async write(row, fields, close) {
      const saved = await update(row, {...fields, is_planned:false}, '');
      if (!saved || disposed) return Boolean(saved);
      close();
      switchTo('active');
      void open(saved);
      return true;
    }});
  const count = () => { keptCount.textContent = view === 'planned' ? (loaded ? plans().length + '개' : '') : view === 'groups' ? groups.total + '개' : view === 'kept' && kept.total !== null ? kept.total + '개' : ''; };

  const meta = mountDraftMeta({notice, categories, isBusy:() => mutation, update, onSaved:row => (moreOf(row.id) ?? search).focus()});
  const menu = mountDraftMenu({rights, isBusy:() => mutation, open, openPublic, editMeta:meta.editMeta, chooseGroup:row => groups.choose(row), setTrashed});
  const moreOf = id => rows.querySelector('[data-id="' + id + '"] .draft-more');
  root.append(toolbar,filters,list,planned.element,groups.element,kept.element,meta.element,menu.element,planned.popup,...groups.popups);

  // 휴지통으로 옮긴 글은 5초 동안 말풍선에서 되돌릴 수 있다.
  let undoTimer;
  function endUndo() { clearTimeout(undoTimer); notice.endUndo(); }
  async function setTrashed(row, trashed) {
    const saved = await update(row, {trashed_at:trashed ? new Date().toISOString() : null}, trashed ? '' : '되살렸어요.');
    if (!saved || disposed) return;
    (trash ? trashTab : view === 'planned' ? plannedTab : activeTab).focus();
    if (!trashed) return;
    endUndo();
    notice.undo('휴지통으로 옮겼어요.', () => { endUndo(); void setTrashed(saved, false); });
    undoTimer = setTimeout(endUndo, 5000);
  }
  // 읽음/안 읽음을 바로 바꾸고, 못 저장하면 되돌린다.
  async function toggleRead(row) {
    if (!readsOk || disposed || readBusy.has(row.id)) return;
    readBusy.add(row.id);
    const before = reads.get(row.id) ?? null, next = before ? null : readRowFor(row);
    const put = value => {
      reads = new Map(reads);
      if (value) reads.set(row.id, value); else reads.delete(row.id);
      render();
    };
    put(next);
    try {
      const {error} = next ? await saveRead(client, row, next.read_at) : await clearRead(client, row.id);
      if (disposed) return;
      if (error) throw error;
      notice.ok(next ? '읽음으로 표시했어요.' : '안 읽음으로 표시했어요.');
    } catch {
      if (!disposed) { put(before); notice.bad('읽음 상태를 저장하지 못했어요. 다시 눌러 주세요.'); }
    } finally { readBusy.delete(row.id); }
  }

  // 예약글 하나를 더한다. 답을 못 받고 다시 눌러도 하나만 생기게 번호를 먼저 정한다.
  let making = null;
  async function addPlan(title) {
    if (making?.title !== title) making = {id:crypto.randomUUID(), title};
    notice.busy('저장 중…');
    const drafts = client.schema('blog').from('drafts');
    let {data, error} = await drafts.insert({...making, is_planned:true}).select(columns).single();
    if (error?.code === '23505') ({data, error} = await client.schema('blog').from('drafts').select(columns).eq('id', making.id).single());
    if (disposed) return false;
    if (error) { notice.bad('저장하지 못했어요. 다시 눌러 주세요.'); return false; }
    making = null;
    items = [...items.filter(({id}) => id !== data.id), withSummary(data)];
    notice.clear();
    render();
    return true;
  }
  async function readPlan(row) {
    notice.busy('불러오는 중…');
    const {data, error} = await client.schema('blog').from('drafts').select('title,body,revision').eq('author_id', owner).eq('id', row.id).is('trashed_at', null).maybeSingle();
    if (disposed) return null;
    if (error || !data) { notice.bad('예약글을 열지 못했어요. 새로고침을 눌러 주세요.'); return null; }
    notice.clear();
    return data;
  }
  // 저장한 뒤의 글을 돌려준다. 못 했으면 null.
  async function update(row, fields, success) {
    if (mutation || disposed) return null;
    mutation = true;
    notice.busy('저장 중…');
    try {
      let query = client.schema('blog').from('drafts').update({...fields,revision:row.revision+1})
        .eq('author_id',owner).eq('id',row.id).eq('revision',row.revision);
      query = row.trashed_at ? query.not('trashed_at','is',null) : query.is('trashed_at',null);
      const {data,error} = await query.select(columns).maybeSingle();
      if (disposed) return null;
      if (error) throw error;
      if (!data) {
        await refresh();
        notice.bad('다른 곳에서 글이 바뀌었어요. 목록에서 다시 골라 주세요.');
        return null;
      }
      request++;
      controller?.abort();
      setLoading(false);
      rows.removeAttribute('aria-busy');
      // 제목이나 카테고리를 고치면 공개본과 달라질 수 있어 다시 묻는다. 태그와 휴지통은 공개본과 상관없다.
      items = items.map(item => item.id === row.id ? {...withSummary(data), changed:item.changed} : item);
      if (data.publications && 'category_id' in fields) void markChanged();
      if ('category_id' in fields) void groups.refresh(); // 카테고리로 드는 묶음이 달라진다
      render();
      if (success) notice.ok(success); else notice.clear();
      return withSummary(data);
    } catch {
      if (!disposed) notice.bad('저장하지 못했어요. 다시 눌러 주세요.');
      return null;
    } finally { mutation = false; }
  }
  // 공개본과 달라진 글에 표시한다. 못 읽으면 false
  async function markChanged(reading = changedPosts(client)) {
    const found = await reading;
    if (disposed || !found) return disposed;
    items = items.map(item => ({...item, changed:found.has(item.id)}));
    render();
    return true;
  }
  // 편집을 연다. 열었으면 true. control: 누른 버튼
  async function open(row, control) {
    const token = ++opening;
    if (control) control.disabled = true;
    loadNotice.busy('불러오는 중…');
    try {
      const {data,error} = await client.schema('blog').from('drafts').select('id,title,category_id,body,topics,revision,writer')
        .eq('author_id',owner).eq('id',row.id).is('trashed_at',null).maybeSingle();
      if (disposed || token !== opening) return;
      loadNotice.clear();
      if (error || !data) throw error ?? new Error();
      if (!rights.edits(data.writer)) { notice.bad('이 글은 쓴 사람만 고칠 수 있어요.'); return; }
      await settled();
      if (disposed || token !== opening) return;
      return openDraft(data);
    } catch {
      if (!disposed && token === opening) { loadNotice.clear(); notice.bad('글을 열지 못했어요. 새로고침을 눌러 주세요.'); }
    } finally { if (control) control.disabled = false; }
  }
  const {lineElement} = draftTiles({rights, isPicking:() => picking.isOpen, toggle, readDraft, openMenu:menu.openMenu, openPublic, readOf, toggleRead, notesOf:id => noteCounts.get(id) ?? 0});
  const showsRead = item => ({...item, read:readOf(item.id), notes:noteCounts.get(item.id) ?? 0});
  const drawLines = tileDrawer(rows, lineElement, showsRead);
  function toggle(id) {
    if (!chosen.delete(id)) chosen.add(id);
    showPicked();
  }
  // 고르는 동안의 모습. 카드는 다시 만들지 않고 표시만 바꾼다.
  function showPicked() {
    const on = picking.isOpen;
    toolbar.toggleAttribute('data-picking', on);
    tabs.hidden = on;
    pickBar.hidden = !on;
    startPick.hidden = !rights.manage || on || view !== 'active' || !shown.length;
    pickCount.textContent = chosen.size + '편';
    pickPublic.disabled = !chosen.size;
    pickEvery.setAttribute('aria-pressed', String(shown.length > 0 && chosen.size === shown.length));
    if (view !== 'active') return;
    for (const li of rows.children) {
      const picked = on && chosen.has(li.dataset.id), title = li.querySelector('.draft-open');
      li.toggleAttribute('data-picked', picked);
      li.querySelector('.draft-more').hidden = on || !rights.edits(items.find(({id}) => id === li.dataset.id)?.writer);
      li.querySelector('.draft-tick').hidden = !on;
      for (const node of li.querySelectorAll('.draft-published, button.draft-dot')) node.inert = on;
      if (on) title.setAttribute('aria-pressed', String(picked)); else title.removeAttribute('aria-pressed');
    }
  }
  const rowElement = row => trashRow(row, {rights, restoreRow:one => void setTrashed(one, false),
    pickCategory:value => { category = value; reset(); }, pickTopic:value => { tags = [value]; reset(); }});

  function render() {
    activeTab.textContent = '글';
    plannedTab.textContent = '예약글';
    const oldGroups = groups.trashed();
    trashTab.textContent = '휴지통';
    groupTab.textContent = '묶음';
    views.set(view);
    list.hidden = view === 'kept' || view === 'groups' || view === 'planned';
    keptCount.hidden = !list.hidden;
    kept.element.hidden = view !== 'kept';
    groups.element.hidden = view !== 'groups';
    planned.element.hidden = view !== 'planned';
    planned.render(plans(), loaded);
    addGroup.hidden = !rights.manage || view !== 'groups';
    addPost.hidden = !rights.create || view === 'groups' || view === 'planned';
    count();
    search.hidden = picks.element.hidden = sort.element.hidden = layout.element.hidden = list.hidden;
    root.dataset.layout = layout.value;
    sort.select.options[0].textContent = trash ? '최근 휴지통 이동순' : '최근 수정순';
    const group = items.filter(item => Boolean(item.trashed_at) === trash && (trash || !item.is_planned));
    const words = searchWords(search.value);
    const searchGroup = group.filter(item => isFound(item, words, bodies));
    const scope = searchGroup.filter(item => isPicked(item, {show, category, writer}));
    const readScope = scope.filter(item => isPicked(item, {tags}));
    const writerRows = writerChoices(group);
    filterView.set({tagPosts:scope.filter(item => trash || !readsOk || matchesRead(item, reads.get(item.id), readMode)),
      tags, writers:writerRows, writer, status:readMode, counts:readCounts(readScope, reads)});
    const names = [...new Set(group.map(item => item.category).filter(Boolean))].sort((a,b) => a.localeCompare(b,'ko'));
    if (category && !names.includes(category)) names.push(category);
    const options = (values, chosen) => ['', ...values].map(value => ({value, label:value || '전체', pressed:value === chosen}));
    picks.set([
      ...(!trash && readsOk ? [{label:'읽음 상태', active:readMode !== 'all', node:filterView.states}] : []),
      ...(trash ? [] : [{label:'공개', active:Boolean(show), options:[['', '전체'], ...shows].map(([value, label]) => ({value, label, pressed:value === show})), onPick:value => { show = value; reset(); }}]),
      {label:'카테고리', action:rights.manage && {label:'관리', onClick:categories.open}, active:Boolean(category), options:options(names, category), onPick:value => { category = value; reset(); }},
      {label:'태그', action:rights.manage && {label:'관리', onClick:categories.openTags}, active:Boolean(tags.length), node:filterView.tags},
      {label:'쓴 사람', active:Boolean(writer), node:filterView.writers},
    ]);
    const readLabel = readModes.find(([value]) => value === readMode)?.[1];
    filterView.setActive([
      ...(search.value.trim() ? [{key:'q', label:'search:' + search.value.trim()}] : []),
      ...(readMode !== 'all' ? [{key:'status', label:'status:' + readLabel}] : []),
      ...(show ? [{key:'show', label:'공개:' + (shows.find(([value]) => value === show)?.[1] ?? show)}] : []),
      ...(category ? [{key:'category', label:'category:' + category}] : []),
      ...(writer ? [{key:'writer', label:'writer:' + (writerRows.find(row => row.value === writer || row.name === writer)?.name ?? writer),
        writer:writerRows.find(row => row.value === writer || row.name === writer)}] : []),
      ...tags.map(tag => ({key:'tag:' + tag, label:'tag:' + tag})),
    ]);
    // 읽음 조회 실패 때는 없는 상태라고 추측하지 않는다. 선택한 조건은 칩에 남기고 오류를 보인다.
    const filtered = readsOk || readMode === 'all' || trash ? readScope.filter(item => trash || matchesRead(item, reads.get(item.id), readMode)) : [];
    const byDate = row => sort.select.value === 'created' ? row.created_at :
      (trash && row.trashed_at) || row.updated_at || row.created_at;
    filtered.sort((a,b) => sort.select.value === 'title' ? a.title.localeCompare(b.title,'ko') :
      new Date(byDate(b)) - new Date(byDate(a)) || a.id.localeCompare(b.id));
    // 휴지통의 묶음은 첫 쪽 맨 위에. 글을 찾거나 고르는 동안에는 글만 보인다.
    const above = trash && !page && !words.length && !category && !tags.length && !writer ? oldGroups : [];
    const searching = words.some(word => !bodies.has(word) && !bodyFailed.has(word));
    summary.textContent = loaded && !searching && hasListFilters(filterState()) ? `${filtered.length + above.length} results` : '';
    summary.hidden = !summary.textContent;
    empty.hidden = !loaded || filtered.length + above.length > 0 || searching; // 본문을 찾는 동안에는 없다고 하지 않는다
    empty.textContent = group.length ? '고른 조건에 맞는 글이 없어요.' : trash ? '휴지통이 비어 있어요.' : '아직 저장한 글이 없어요.';
    const size = trash ? listPageSize : linePage, pages = Math.max(1, Math.ceil(filtered.length / size));
    page = Math.min(page, pages - 1);
    const offset = page * size;
    rows.className = trash ? 'draft-rows' : 'draft-lines';
    const onPage = filtered.slice(offset, offset + size);
    if (trash) rows.replaceChildren(...above, ...onPage.map(rowElement)); else drawLines(onPage);
    pager.update(page, page + 1 < pages, pages);
    // 찾거나 걸러서 안 보이게 된 글은 고른 것에서 뺀다. 다른 쪽에 있는 글은 그대로다.
    shown = view === 'active' ? filtered : [];
    if (loaded) chosen = keepShown(chosen, shown);
    showPicked();
  }
  const filterState = () => ({tab:view, status:readMode, show, category, tags, writer, query:search.value, sort:sort.select.value, layout:layout.value});
  const listLocation = createListLocation({state:filterState, isActive:() => root.isConnected && !root.hidden,
    popupOpen:() => filterDialog.open || picking.isOpen,
    onRestore(state) {
      view = state.tab; trash = view === 'trash'; show = state.show; category = state.category; tags = state.tags;
      writer = state.writer; readMode = state.status; search.value = state.query; sort.select.value = state.sort; layout.set(state.layout);
      page = 0; render(); scheduleSearch();
    },
  });
  const filterClosed = listLocation.afterPopup;
  filterDialog.addEventListener('close', filterClosed);
  let editingSearch = false;
  function reset(replace = false) { if (!replace) editingSearch = false; page = 0; render(); void listLocation.sync(replace); scheduleSearch(); }
  function switchTo(next) {
    if (next === view) return;
    picking.requestClose();
    opening++;
    loadNotice.clear();
    view = next;
    trash = view === 'trash';
    // 휴지통에서는 첫 정렬이 실제로 휴지통으로 옮긴 순서라 이름도 그렇게 보인다.
    sort.select.options[0].textContent = trash ? '최근 휴지통 이동순' : '최근 수정순';
    clearPicks();
    reset();
  }
  // 본문은 낱말마다 DB에서 찾아 두고 쓴다. 제목·카테고리·태그로 찾은 글이 먼저 보이고, 본문에서 찾은 글이 뒤따른다.
  let findTimer, findController, findRequest = 0;
  const bodyFailed = new Set();
  function scheduleSearch() {
    clearTimeout(findTimer);
    searchNotice.clear();
    findRequest++; findController?.abort();
    findTimer = setTimeout(() => void findInBodies(), 250);
  }
  async function findInBodies() {
    const into = bodies, words = searchWords(search.value).filter(word => !into.has(word));
    if (!words.length || disposed) return;
    const token = ++findRequest;
    findController?.abort();
    const signal = (findController = new AbortController()).signal;
    try {
      const found = await Promise.all(words.map(word => client.schema('blog').from('drafts').select('id').eq('author_id', owner)
        .filter('body', 'imatch', bodyPattern(word)).abortSignal(signal)));
      if (disposed || token !== findRequest || into !== bodies) return;
      found.forEach(({data, error}, i) => {
        if (error || !data) bodyFailed.add(words[i]);
        else { bodyFailed.delete(words[i]); into.set(words[i], new Set(data.map(({id}) => id))); }
      });
      if (found.some(({error, data}) => error || !data)) searchNotice.bad('본문까지 찾지 못했어요. 제목·분류 검색 결과만 보여요.');
      if (!found.some(({error, data}) => error || !data)) searchNotice.clear();
      render();
    } catch {
      if (disposed || token !== findRequest || signal.aborted) return;
      words.forEach(word => bodyFailed.add(word));
      searchNotice.bad('본문까지 찾지 못했어요. 제목·분류 검색 결과만 보여요.'); render();
    }
  }
  search.oninput = () => { reset(editingSearch); editingSearch = true; };
  search.addEventListener('blur', () => { editingSearch = false; }); // 타이핑 한 글자마다 방문 기록을 쌓지 않는다
  sort.select.onchange = () => reset();

  // 글마다 코멘트 수. 목록을 기다리게 하지 않는다
  async function readNoteCounts(signal) {
    const counts = new Map(), size = 1000;
    for (let from = 0; ; from += size) {
      const {data, error} = await client.schema('blog').from('comments').select('draft_id').order('id').range(from, from + size - 1).abortSignal(signal);
      if (error || !data) return new Map();
      for (const {draft_id} of data) counts.set(draft_id, (counts.get(draft_id) ?? 0) + 1);
      if (data.length < size) return counts;
    }
  }

  // 첫 목록과 묶음을 다 읽을 때까지 기다리는 것(주소로 바로 묶음 페이지를 열 때)
  let waiting = [];
  async function refresh() {
    if (disposed) return false;
    const token = ++request;
    controller?.abort();
    const signal = (controller = new AbortController()).signal;
    setLoading(true);
    rows.setAttribute('aria-busy','true');
    if (!loaded) loadNotice.busy('불러오는 중…');
    try {
      const namesRead = catalog.read(); // 요약과 코멘트에 보일 엔티티 이름. kept보다 먼저 시작한다
      const keptRead = kept.refresh(), groupRead = groups.refresh(), categoryRead = categories.read(), changedRead = changedPosts(client);
      const readsRead = loadReads(client, signal);
      void readNoteCounts(signal).then(counts => {
        if (disposed || token !== request) return;
        noteCounts = counts;
        if (loaded) render();
      }, () => {});
      const found = [];
      let after = null;
      while (true) {
        let query = client.schema('blog').from('drafts').select(columns).eq('author_id',owner)
          .lte('draft_paragraphs.position',summaryPart).order('id',{ascending:true}).limit(150);
        if (after) query = query.gt('id',after);
        const {data,error} = await query.abortSignal(signal);
        if (disposed || token !== request) return false;
        if (error) throw error;
        if (!data?.length) break;
        found.push(...data);
        if (data.length < 150) break;
        after = data.at(-1).id;
      }
      await namesRead;
      if (disposed || token !== request) return false;
      const foundReads = await readsRead;
      if (disposed || token !== request) return false;
      readsOk = foundReads.ok;
      reads = foundReads.reads;
      const before = new Set(items.filter(item => item.changed).map(item => item.id));
      items = found.map(item => ({...withSummary(item), changed:before.has(item.id)}));
      loaded = true;
      bodies = new Map(); bodyFailed.clear();
      scheduleSearch();
      loadNotice.clear();
      groups.render();
      render();
      if (!readsOk) loadNotice.bad('읽음 상태를 불러오지 못했어요. 글 목록은 그대로 볼 수 있어요.');
      if (!await categoryRead && !disposed && token === request) loadNotice.bad('카테고리를 불러오지 못했어요. 새로고침을 눌러 주세요.');
      if (disposed || token !== request) return false;
      render();
      const marked = await changedRead;
      if (disposed || token !== request) return false;
      if (!await markChanged(marked)) loadNotice.bad('바뀐 글을 불러오지 못했어요. 새로고침을 눌러 주세요.');
      if (!await keptRead && !disposed && token === request) loadNotice.bad('코멘트를 불러오지 못했어요. 새로고침을 눌러 주세요.');
      if (!await groupRead && !disposed && token === request) loadNotice.bad('묶음을 불러오지 못했어요. 새로고침을 눌러 주세요.');
      return true;
    } catch {
      if (!disposed && token === request) { loadNotice.bad('목록을 불러오지 못했어요. 새로고침을 눌러 주세요.'); }
      return false;
    } finally {
      if (!disposed && token === request) {
        setLoading(false);
        rows.removeAttribute('aria-busy');
        for (const done of waiting.splice(0)) done();
      }
    }
  }
  render();
  // 공개 팝업에서 저장한 뒤
  function setPublic(posts) {
    const saved = new Map(posts.map(({id, publication}) => [id, publication]));
    items = items.map(item => saved.has(item.id) ? {...item, publications:saved.get(item.id), changed:false} : item);
    if (picking.isOpen) {
      for (const id of saved.keys()) chosen.delete(id);
      if (chosen.size) render(); else { picking.requestClose(); startPick.focus(); }
      return;
    }
    render();
    moreOf(posts[0].id)?.focus();
  }
  // 묶음 페이지를 채운다. 돌아올 때 묶음 탭이 보이게 한다. 없는 묶음이면 false
  async function showGroup(id) {
    if (!loaded) await new Promise(resolve => waiting.push(resolve));
    if (disposed || !loaded) return false;
    switchTo('groups');
    return groups.openPage(id);
  }
  return {element:root, refresh, setPublic, edit:(id, control) => open({id}, control),
    showGroup, groupPage:groups.page, closeGroup:groups.closePage, focusGroup:groups.focusPage, groupOrderChanged:groups.orderChanged,
    stopOpening() { opening++; loadNotice.clear(); listLocation.restore(); },
    leave() { opening++; endUndo(); picking.requestClose(); picks.close(); menu.close(); meta.close(); planned.leave(); groups.leave(); }, dispose() {disposed = true; listLocation.dispose(); filterDialog.removeEventListener('close', filterClosed); clearTimeout(findTimer); findController?.abort(); opening++; endUndo(); controller?.abort(); picks.close(); menu.close(); meta.close(); planned.leave(); kept.dispose(); groups.dispose(); rows.replaceChildren();}};
}
