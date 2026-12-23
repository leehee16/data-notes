import { createListPager, listPageSize, revealPageTop } from '../../design/list-pager.js';
import { chips, controls, filter, searchBox, sorter, addButton } from '../../design/ui.js';
import { matchesWords, searchWords } from '../../search.js';
import { parseTags, validTags, tagLimitMessage } from './draft-taxonomy.js';
import {createNotice} from '../../design/notice.js';

const columns = 'id,title,category,topics,revision,created_at,updated_at,trashed_at';

const date = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', year:'numeric', month:'numeric', day:'numeric'});

function el(tag, content, className) {
  const node = document.createElement(tag);
  if (content != null) node.textContent = content;
  if (className) node.className = className;
  return node;
}
function button(label, className = 'button') {
  const control = el('button', label, className);
  control.type = 'button';
  return control;
}
let nextField = 0;
function field(caption, control) {
  const label = el('label', null, 'field');
  const title = el('span',caption);
  title.id = 'draft-field-' + ++nextField;
  control.setAttribute('aria-labelledby',title.id);
  label.append(title, control);
  return label;
}
const unique = values => [...new Set(values.filter(Boolean))].sort((a,b) => a.localeCompare(b,'ko'));

// head: 화면 제목 줄. 새 글 버튼을 그 오른쪽에 두고, 목록을 읽는 동안 새로고침 아이콘이 돈다.
export function mountDraftManager(client, owner, openDraft, head) {
  let items = [], loaded = false, disposed = false, request = 0, controller, opening = 0;
  let trash = false, page = 0, mutation = false, focusAfter = null;
  const root = el('section', null, 'ui-card draft-manager');
  root.setAttribute('aria-label','임시글 목록');
  const toolbar = el('div', null, 'draft-manager-toolbar');
  const views = chips([{value:'active', label:'임시글'}, {value:'trash', label:'휴지통'}],
    {label:'글 상태', tabs:true, onChange:value => switchTo(value === 'trash')});
  const tabs = views.element;
  const activeTab = tabs.querySelector('[data-value="active"]');
  const trashTab = tabs.querySelector('[data-value="trash"]');
  head.actions.prepend(addButton('새 글', {href:'/admin/?view=new'}));
  const setLoading = busy => head.setBusy(busy);
  toolbar.append(tabs);

  const search = searchBox('글');
  let category = '', topic = '';
  const picks = filter({onReset:() => { category = topic = ''; reset(); }});
  const sort = sorter([['updated','최근 수정순'], ['created','최근 작성순'], ['title','제목순']]);
  const filters = controls(search, picks.element, sort.element);
  // 카드 첫 줄: 검색·필터·정렬·새 글·새로고침. 보기 탭은 그 아래.
  filters.classList.add('ui-card-top');
  filters.append(head.actions);

  const status = el('p',null,'status draft-manager-status');
  status.setAttribute('role','status');
  const notice = createNotice(root), loadNotice = createNotice(root);
  const summary = el('p',null,'draft-count');
  summary.setAttribute('aria-live','polite');
  const rows = el('ul',null,'draft-rows');
  const pager = createListPager(rows, '글 목록 페이지', direction => {
    if (disposed || mutation) return;
    const fromButton = pager.element.contains(document.activeElement);
    page += direction;
    render();
    revealPageTop(rows, fromButton);
  });
  const empty = el('p',null,'draft-empty');

  const dialog = el('dialog',null,'draft-meta');
  const form = el('form');
  const dialogTitle = el('h2','주제·태그 편집');
  dialogTitle.id = 'draft-meta-title';
  dialog.setAttribute('aria-labelledby',dialogTitle.id);
  const context = el('p',null,'draft-meta-context');
  const categoryInput = el('input',null,'control');
  categoryInput.maxLength = 160;
  categoryInput.placeholder = '예: 홈서버';
  const topicsInput = el('input',null,'control');
  topicsInput.maxLength = 600;
  topicsInput.placeholder = '예: 서피스, Ubuntu, Docker';
  const guide = el('p','태그는 쉼표로 구분하세요. 최대 10개까지 붙일 수 있어요.','draft-meta-hint');
  guide.id = 'draft-topics-hint';
  topicsInput.setAttribute('aria-describedby',guide.id);
  const metaStatus = el('p',null,'status');
  metaStatus.setAttribute('role','status');
  const actions = el('div',null,'draft-meta-actions');
  const cancel = button('취소');
  cancel.onclick = () => dialog.close();
  const save = button('저장','button button-primary');
  save.type = 'submit';
  actions.append(cancel,save);
  form.append(dialogTitle,context,field('주제',categoryInput),field('태그',topicsInput),guide,metaStatus,actions);
  dialog.append(form);
  root.append(filters,toolbar,status,summary,empty,rows,pager.element,dialog);

  let selected;
  function editMeta(row, control) {
    if (mutation) return;
    focusAfter = control;
    selected = row;
    context.textContent = row.title;
    categoryInput.value = row.category ?? '';
    topicsInput.value = (row.topics ?? []).join(', ');
    metaStatus.textContent = '';
    dialog.showModal();
    categoryInput.focus();
  }
  dialog.addEventListener('cancel', event => { if (mutation) event.preventDefault(); });
  dialog.addEventListener('close', () => { if (focusAfter?.isConnected) focusAfter.focus(); });
  form.onsubmit = async event => {
    event.preventDefault();
    const topics = parseTags(topicsInput.value);
    if (!validTags(topics)) {
      metaStatus.textContent = tagLimitMessage;
      return;
    }
    const row = selected;
    const name = categoryInput.value.trim();
    if (name === row.category && JSON.stringify(topics) === JSON.stringify(row.topics)) {
      dialog.close();
      return;
    }
    save.disabled = cancel.disabled = true;
    const ok = await update(row,{category:name,topics},metaStatus,'주제와 태그를 저장했습니다.');
    save.disabled = cancel.disabled = false;
    if (ok && dialog.open) {
      dialog.close();
      (rows.querySelector('[data-id="' + row.id + '"] button') ?? search).focus();
    }
  };

  async function update(row, fields, feedback, success) {
    if (mutation || disposed) return false;
    mutation = true;
    status.textContent = '';
    // 창 안에서 누른 저장은 창 안에, 목록에서 누른 동작은 말풍선에 알린다.
    const tell = (text, tone) => { if (feedback === status) notice[tone](text); else feedback.textContent = text; };
    tell('저장 중…', 'busy');
    try {
      let query = client.from('blog_drafts').update({...fields,revision:row.revision+1})
        .eq('author_id',owner).eq('id',row.id).eq('revision',row.revision);
      query = row.trashed_at ? query.not('trashed_at','is',null) : query.is('trashed_at',null);
      const {data,error} = await query.select(columns).maybeSingle();
      if (disposed) return false;
      if (error) throw error;
      if (!data) {
        await refresh();
        tell('다른 곳에서 글이 바뀌었습니다. 목록에서 다시 선택해 주세요.', 'bad');
        return false;
      }
      request++;
      controller?.abort();
      setLoading(false);
      rows.removeAttribute('aria-busy');
      items = items.map(item => item.id === row.id ? data : item);
      render();
      feedback.textContent = '';
      notice.ok(success);
      return true;
    } catch {
      if (!disposed) tell('저장하지 못했습니다. 다시 시도해 주세요.', 'bad');
      return false;
    } finally { mutation = false; }
  }
  async function open(row, control) {
    const token = ++opening;
    control.disabled = true;
    loadNotice.busy('글을 열고 있습니다…');
    try {
      const {data,error} = await client.from('blog_drafts').select('id,title,category,body,topics,revision')
        .eq('author_id',owner).eq('id',row.id).is('trashed_at',null).maybeSingle();
      if (disposed || token !== opening) return;
      loadNotice.clear();
      if (error || !data) throw error ?? new Error();
      openDraft(data);
    } catch {
      if (!disposed && token === opening) { loadNotice.clear(); notice.bad('글을 열지 못했습니다. 목록을 다시 불러와 주세요.'); }
    } finally { control.disabled = false; }
  }
  function rowElement(row) {
    const li = el('li',null,'draft-row');
    li.dataset.id = row.id;
    const main = el('div',null,'draft-row-main');
    if (row.trashed_at) main.append(el('span', row.title,'draft-row-title'));
    else {
      const title = button(row.title,'draft-row-title');
      title.onclick = () => void open(row,title);
      main.append(title);
    }
    const labels = el('div',null,'draft-row-labels');
    const label = (value,control) => {
      const b = button(value,'ui-chip draft-chip');
      b.onclick = () => { control.value = value; reset(); };
      return b;
    };
    if (row.category) labels.append(label(row.category, category));
    else labels.append(el('span','주제 없음','draft-unclassified'));
    for (const value of row.topics ?? []) labels.append(label(value, topic));
    main.append(labels);

    const right = el('div',null,'draft-row-side');
    const timestamp = row.trashed_at || row.updated_at || row.created_at;
    const time = el('time',date.format(new Date(timestamp)));
    time.dateTime = timestamp;
    time.title = row.trashed_at ? '휴지통으로 보낸 날' : row.updated_at ? '마지막으로 수정한 날' : '작성한 날';
    right.append(time);
    const controls = el('div',null,'draft-row-actions');
    if (!row.trashed_at) {
      const edit = button('주제·태그');
      edit.setAttribute('aria-label',row.title + ' 주제·태그 편집');
      edit.onclick = () => editMeta(row, edit);
      controls.append(edit);
    }
    const move = button(row.trashed_at ? '복원' : '휴지통으로');
    move.setAttribute('aria-label',row.title + (row.trashed_at ? ' 복원' : ' 휴지통으로'));
    move.onclick = async () => {
      const ok = await update(row,{trashed_at:row.trashed_at ? null : new Date().toISOString()},status,
        row.trashed_at ? '임시글 목록으로 복원했습니다.' : '휴지통으로 보냈습니다. 휴지통에서 복원할 수 있어요.');
      if (ok) (trash ? trashTab : activeTab).focus();
    };
    controls.append(move);
    right.append(controls);
    li.append(main,right);
    return li;
  }

  function render() {
    const activeCount = items.filter(item => !item.trashed_at).length;
    activeTab.textContent = '임시글 ' + (loaded ? activeCount : '');
    trashTab.textContent = '휴지통 ' + (loaded ? items.length-activeCount : '');
    views.set(trash ? 'trash' : 'active');
    const group = items.filter(item => Boolean(item.trashed_at) === trash);
    const categories = unique(group.map(item=>item.category)), topics = unique(group.flatMap(item=>item.topics ?? []));
    // 고치거나 옮겨서 없어진 주제·태그를 고른 채로 두지 않는다
    if (loaded && !categories.includes(category)) category = '';
    if (loaded && !topics.includes(topic)) topic = '';
    const options = (values, chosen) => ['', ...values].map(value => ({value, label:value || '전체', pressed:value === chosen}));
    picks.set([
      {label:'주제', active:Boolean(category), options:options(categories, category), onPick:value => { category = value; reset(); }},
      {label:'태그', active:Boolean(topic), options:options(topics, topic), onPick:value => { topic = value; reset(); }},
    ]);
    const words = searchWords(search.value);
    const filtered = group.filter(item => matchesWords([item.title,item.category,...(item.topics ?? [])], words) &&
      (!category || item.category === category) && (!topic || item.topics?.includes(topic)));
    const byDate = row => sort.select.value === 'created' ? row.created_at :
      (trash && row.trashed_at) || row.updated_at || row.created_at;
    filtered.sort((a,b) => sort.select.value === 'title' ? a.title.localeCompare(b.title,'ko') :
      new Date(byDate(b)) - new Date(byDate(a)) || a.id.localeCompare(b.id));
    summary.textContent = loaded ? filtered.length + '개' : '';
    empty.hidden = !loaded || filtered.length > 0;
    empty.textContent = group.length ? '조건에 맞는 글이 없습니다.' : trash ? '휴지통이 비어 있습니다.' : '아직 저장한 임시글이 없습니다.';
    const count = Math.max(1, Math.ceil(filtered.length / listPageSize));
    page = Math.min(page, count - 1);
    const offset = page * listPageSize;
    rows.replaceChildren(...filtered.slice(offset, offset + listPageSize).map(rowElement));
    pager.update(page, page + 1 < count, count);
  }
  function reset() { page = 0; render(); }
  function switchTo(next) {
    if (next === trash) return;
    opening++;
    loadNotice.clear();
    status.textContent = '';
    trash = next;
    // 휴지통에서는 첫 정렬이 실제로 휴지통으로 옮긴 순서라 이름도 그렇게 보인다.
    sort.select.options[0].textContent = trash ? '최근 휴지통 이동순' : '최근 수정순';
    category = topic = '';
    reset();
  }
  search.oninput = reset;
  sort.select.onchange = reset;

  async function refresh() {
    if (disposed) return false;
    const token = ++request;
    controller?.abort();
    const signal = (controller = new AbortController()).signal;
    setLoading(true);
    rows.setAttribute('aria-busy','true');
    status.textContent = '';
    if (!loaded) loadNotice.busy('목록을 불러오고 있습니다…');
    try {
      const found = [];
      let after = null;
      while (true) {
        let query = client.from('blog_drafts').select(columns).eq('author_id',owner)
          .order('id',{ascending:true}).limit(150);
        if (after) query = query.gt('id',after);
        const {data,error} = await query.abortSignal(signal);
        if (disposed || token !== request) return false;
        if (error) throw error;
        if (!data?.length) break;
        found.push(...data);
        if (data.length < 150) break;
        after = data.at(-1).id;
      }
      items = found;
      loaded = true;
      status.textContent = '';
      loadNotice.clear();
      render();
      return true;
    } catch {
      if (!disposed && token === request) { status.textContent = ''; loadNotice.bad('목록을 불러오지 못했습니다. 새로고침을 눌러 주세요.'); }
      return false;
    } finally {
      if (!disposed && token === request) {
        setLoading(false);
        rows.removeAttribute('aria-busy');
      }
    }
  }
  render();
  return {element:root, refresh, leave() { opening++; if (dialog.open) dialog.close(); }, dispose() {disposed = true; opening++; controller?.abort(); if (dialog.open) dialog.close(); rows.replaceChildren();}};
}
