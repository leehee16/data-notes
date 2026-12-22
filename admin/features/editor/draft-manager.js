import { createListPager, listPageSize, revealPageTop } from '../../design/list-pager.js';
import { normalizeSearch, parseTags, validTags, tagLimitMessage } from './draft-taxonomy.js';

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
function option(label, value) {
  const result = el('option', label);
  result.value = value;
  return result;
}
function select() { return el('select', null, 'control'); }
function setChoices(control, label, values) {
  const current = control.value;
  const unique = [...new Set(values.filter(Boolean))].sort((a,b) => a.localeCompare(b,'ko'));
  control.replaceChildren(option(label, ''), ...unique.map(v => option(v,v)));
  if (unique.includes(current)) control.value = current;
}

export function mountDraftManager(client, owner, openDraft) {
  let items = [], loaded = false, disposed = false, request = 0, controller, opening = 0;
  let trash = false, page = 0, mutation = false, focusAfter = null;
  const root = el('section', null, 'draft-manager');
  root.setAttribute('aria-label','임시글 목록');
  const toolbar = el('div', null, 'draft-manager-toolbar');
  const tabs = el('div', null, 'draft-manager-tabs');
  tabs.setAttribute('role','group');
  tabs.setAttribute('aria-label','글 상태');
  const activeTab = button('임시글');
  const trashTab = button('휴지통');
  tabs.append(activeTab, trashTab);
  const reload = button('다시 불러오기');
  reload.onclick = () => void refresh();
  const create = el('a','+','button button-primary draft-create');
  create.href = '/admin/?view=new';
  create.setAttribute('aria-label','새 글');
  create.title = '새 글';
  const toolbarActions = el('div',null,'draft-manager-actions');
  toolbarActions.append(reload,create);
  toolbar.append(tabs,toolbarActions);

  const filters = el('div', null, 'draft-manager-filters');
  const search = el('input', null, 'control');
  search.type = 'search';
  search.placeholder = '제목, 주제, 태그 검색';
  const category = select();
  const topic = select();
  const sort = select();
  sort.append(option('최근 수정순','updated'), option('최근 작성순','created'), option('제목순','title'));
  filters.append(field('검색',search), field('주제',category), field('태그',topic), field('정렬',sort));

  const status = el('p',null,'status draft-manager-status');
  status.setAttribute('role','status');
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
  root.append(toolbar,filters,status,summary,empty,rows,pager.element,dialog);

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
    feedback.textContent = '저장 중…';
    try {
      let query = client.from('blog_drafts').update({...fields,revision:row.revision+1})
        .eq('author_id',owner).eq('id',row.id).eq('revision',row.revision);
      query = row.trashed_at ? query.not('trashed_at','is',null) : query.is('trashed_at',null);
      const {data,error} = await query.select(columns).maybeSingle();
      if (disposed) return false;
      if (error) throw error;
      if (!data) {
        await refresh();
        feedback.textContent = '다른 곳에서 글이 바뀌었습니다. 목록에서 다시 선택해 주세요.';
        return false;
      }
      request++;
      controller?.abort();
      reload.disabled = false;
      rows.removeAttribute('aria-busy');
      items = items.map(item => item.id === row.id ? data : item);
      render();
      feedback.textContent = '';
      status.textContent = success;
      return true;
    } catch {
      if (!disposed) feedback.textContent = '저장하지 못했습니다. 다시 시도해 주세요.';
      return false;
    } finally { mutation = false; }
  }
  async function open(row, control) {
    const token = ++opening;
    control.disabled = true;
    status.textContent = '글을 열고 있습니다…';
    try {
      const {data,error} = await client.from('blog_drafts').select('id,title,category,body,topics,revision')
        .eq('author_id',owner).eq('id',row.id).is('trashed_at',null).maybeSingle();
      if (disposed || token !== opening) return;
      status.textContent = '';
      if (error || !data) throw error ?? new Error();
      openDraft(data);
    } catch {
      if (!disposed && token === opening) status.textContent = '글을 열지 못했습니다. 목록을 다시 불러와 주세요.';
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
      const b = button(value,'draft-chip');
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
    activeTab.setAttribute('aria-pressed', String(!trash));
    trashTab.setAttribute('aria-pressed', String(trash));
    const group = items.filter(item => Boolean(item.trashed_at) === trash);
    setChoices(category,'모든 주제',group.map(item=>item.category));
    setChoices(topic,'모든 태그',group.flatMap(item=>item.topics ?? []));
    const words = normalizeSearch(search.value).split(/\s+/).filter(Boolean);
    const filtered = group.filter(item => {
      const haystack = normalizeSearch([item.title,item.category,...(item.topics ?? [])].join(' '));
      return words.every(word => haystack.includes(word)) &&
        (!category.value || item.category === category.value) && (!topic.value || item.topics?.includes(topic.value));
    });
    const byDate = row => sort.value === 'created' ? row.created_at :
      (trash && row.trashed_at) || row.updated_at || row.created_at;
    filtered.sort((a,b) => sort.value === 'title' ? a.title.localeCompare(b.title,'ko') :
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
    status.textContent = '';
    trash = next;
    // 휴지통에서는 첫 정렬이 실제로 휴지통으로 옮긴 순서라 이름도 그렇게 보인다.
    sort.options[0].textContent = trash ? '최근 휴지통 이동순' : '최근 수정순';
    category.value = topic.value = '';
    reset();
  }
  activeTab.onclick = () => switchTo(false);
  trashTab.onclick = () => switchTo(true);
  search.oninput = reset;
  for (const filter of [category,topic,sort]) filter.onchange = reset;

  async function refresh() {
    if (disposed) return false;
    const token = ++request;
    controller?.abort();
    const signal = (controller = new AbortController()).signal;
    reload.disabled = true;
    rows.setAttribute('aria-busy','true');
    status.textContent = loaded ? '' : '목록을 불러오고 있습니다…';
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
      render();
      return true;
    } catch {
      if (!disposed && token === request) status.textContent = '목록을 불러오지 못했습니다. 다시 불러오기를 눌러 주세요.';
      return false;
    } finally {
      if (!disposed && token === request) {
        reload.disabled = false;
        rows.removeAttribute('aria-busy');
      }
    }
  }
  render();
  return {element:root, refresh, leave() { opening++; if (dialog.open) dialog.close(); }, dispose() {disposed = true; opening++; controller?.abort(); if (dialog.open) dialog.close(); rows.replaceChildren();}};
}
