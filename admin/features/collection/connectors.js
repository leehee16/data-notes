// 커넥터 탭: 데이터 출처마다 방식·가져오는 법·마지막 데이터 날짜·갱신 주기를 보고 저장한다.
import {el, card, controls, filter, sorter, summary, addButton, pageHead} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {methods, dataSources, stateLabels, connectorView, ageText, everyText, sortViews} from './connectors-logic.js';

const DW_URL = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/connector-dates';
const FIELDS = 'id,name,method,how_to,data_key,last_data_on,every_days';
const methodName = Object.fromEntries(methods);

async function readDates(client, signal) {
  const {data} = await client.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('no session');
  const response = await fetch(DW_URL, {method:'POST', signal, cache:'no-store', headers:{Authorization:'Bearer ' + token}});
  if (!response.ok) throw new Error('connector-dates ' + response.status);
  return (await response.json())?.dates ?? null;
}

function cell(tag, text, className, role = 'cell') {
  const node = el(tag, text, className);
  node.setAttribute('role', role);
  return node;
}

function option([value, label]) {
  const node = el('option', label);
  node.value = value;
  return node;
}

function field(label, control) {
  const node = el('label', null, 'connector-field');
  node.append(el('span', label, 'ui-label'), control);
  return node;
}

// 추가·고치기 창. submit(values)가 true를 돌려주면 닫는다.
function createEditor({submit, remove}) {
  const dialog = el('dialog', null, 'ui-sheet connector-editor');
  const form = el('form', null, 'ui-sheet-body');
  const title = el('h2', '', 'ui-card-title');
  title.id = 'connector-editor-title';
  dialog.setAttribute('aria-labelledby', title.id);

  const name = el('input', null, 'control');
  name.required = true;
  name.maxLength = 80;
  name.autocomplete = 'off';
  const method = el('select', null, 'control');
  method.append(...methods.map(option));
  const howTo = el('textarea', null, 'control');
  howTo.rows = 8;
  howTo.maxLength = 20000;
  const source = el('select', null, 'control');
  source.append(...[['', '직접 입력'], ...dataSources.map(([key, label]) => [key, 'DB에서 읽기 · ' + label])].map(option));
  const date = el('input', null, 'control');
  date.type = 'date';
  date.setAttribute('aria-label', '마지막 데이터 날짜 직접 입력');
  const dbDate = el('p', '', 'connector-db-date');
  const every = el('input', null, 'control');
  every.type = 'number';
  every.min = 1;
  every.max = 3650;
  every.step = 1;
  every.inputMode = 'numeric';

  const dateBox = field('마지막 데이터 날짜', source);
  const extra = el('div', null, 'connector-date-value');
  extra.append(date, dbDate);
  const error = el('p', '', 'connector-error');
  error.setAttribute('role', 'alert');
  const removeButton = el('button', '삭제', 'ui-text connector-remove');
  removeButton.type = 'button';
  const cancel = el('button', '취소', 'button');
  cancel.type = 'button';
  const save = el('button', '저장', 'button button-primary');
  save.type = 'submit';
  const foot = el('div', null, 'connector-foot');
  const right = el('div');
  right.append(cancel, save);
  foot.append(removeButton, right);
  form.append(title, field('이름', name), field('방식', method), field('가져오는 법', howTo), dateBox, extra,
    field('갱신 주기(일)', every), error, foot);
  dialog.append(form);

  let editing = null, views = null;
  const paintDate = () => {
    const key = source.value;
    date.hidden = Boolean(key);
    dbDate.hidden = !key;
    if (!key) return;
    const view = connectorView({data_key:key}, views);
    dbDate.textContent = view.date ? `${view.date} · ${ageText(view.age)}` : stateLabels[view.state];
  };
  source.addEventListener('change', paintDate);
  cancel.addEventListener('click', () => dialog.close());
  removeButton.addEventListener('click', () => { const row = editing; dialog.close(); remove(row); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!name.value.trim()) { error.textContent = '이름을 적어 주세요.'; return; }
    save.disabled = true;
    error.textContent = '';
    const ok = await submit(editing?.id ?? null, {
      name:name.value.trim(), method:method.value, how_to:howTo.value,
      data_key:source.value || null,
      last_data_on:source.value ? null : date.value || null,
      every_days:every.value ? Number(every.value) : null,
    });
    save.disabled = false;
    if (ok) dialog.close();
    else error.textContent = '저장하지 못했어요. 다시 눌러 주세요.';
  });

  return {
    element:dialog,
    open(row, dates) {
      editing = row;
      views = dates;
      title.textContent = row ? '커넥터 고치기' : '커넥터 추가';
      name.value = row?.name ?? '';
      method.value = row?.method ?? 'manual';
      howTo.value = row?.how_to ?? '';
      source.value = row?.data_key ?? '';
      date.value = row?.last_data_on ?? '';
      every.value = row?.every_days ?? '';
      error.textContent = '';
      save.disabled = false;
      removeButton.hidden = !row;
      paintDate();
      dialog.showModal();
    },
    close() { if (dialog.open) dialog.close(); },
  };
}

export function createConnectors(client) {
  const element = card(null, {className:'connectors-card'});
  const pick = {method:'', state:''};
  const count = summary();
  const sort = sorter([['old', '오래된순'], ['new', '최신순']]);
  const filters = filter({onReset:() => { pick.method = pick.state = ''; draw(); }});
  const add = addButton('커넥터 추가');
  const head = pageHead('커넥터', {actions:[add], refreshLabel:'커넥터 새로고침', onRefresh:() => void load()});
  const toolbar = controls(count, filters.element, sort.element);
  toolbar.classList.add('ui-card-top');
  toolbar.append(head.actions);
  const list = el('ul', null, 'collection-monitor-sources collection-monitor-table connectors-list');
  list.setAttribute('role', 'table');
  list.setAttribute('aria-label', '커넥터');
  const message = el('p', '', 'collection-monitor-feedback');
  message.setAttribute('role', 'status');
  const editor = createEditor({submit:store, remove});
  element.append(toolbar, list, message, editor.element);
  const notice = createNotice(element);

  let rows = [], dates = null, loaded = false, busy = false, alive = true, undoTimer = 0;
  const request = new AbortController();
  add.addEventListener('click', () => editor.open(null, dates));
  sort.select.addEventListener('change', () => draw());

  async function load() {
    if (busy) return;
    busy = true;
    head.setBusy(true);
    draw();
    const [list_, read] = await Promise.allSettled([
      client.from('connectors').select(FIELDS).order('created_at').abortSignal(request.signal),
      readDates(client, request.signal),
    ]);
    if (!alive) return;
    busy = false;
    head.setBusy(false);
    const failed = [];
    if (list_.status === 'fulfilled' && !list_.value.error) { rows = list_.value.data ?? []; loaded = true; }
    else failed.push('커넥터 목록');
    if (read.status === 'fulfilled' && read.value) dates = read.value;
    else failed.push('DB의 마지막 데이터 날짜');
    message.textContent = failed.length ? failed.join(', ') + '을 읽지 못했어요. 새로고침으로 다시 확인할 수 있어요.' : '';
    draw();
  }

  async function store(id, values) {
    const query = id ? client.from('connectors').update(values).eq('id', id) : client.from('connectors').insert(values);
    const {data, error} = await query.select(FIELDS).single();
    if (!alive) return true;
    if (error) return false;
    rows = id ? rows.map(row => row.id === id ? data : row) : [...rows, data];
    loaded = true;
    draw();
    notice.ok('저장했어요.');
    return true;
  }

  function endUndo() {
    clearTimeout(undoTimer);
    notice.endUndo();
  }

  async function remove(row) {
    if (!row) return;
    endUndo();
    rows = rows.filter(item => item.id !== row.id);
    draw();
    const {error} = await client.from('connectors').delete().eq('id', row.id).select('id').single();
    if (!alive) return;
    if (error) {
      rows = [...rows, row];
      draw();
      notice.bad(`${row.name}을(를) 삭제하지 못했어요.`);
      return;
    }
    notice.undo(`${row.name}을(를) 삭제했어요.`, async () => {
      endUndo();
      const {id, ...values} = row;
      if (!await store(null, values) && alive) notice.bad(`${row.name}을(를) 되살리지 못했어요.`);
    });
    undoTimer = setTimeout(endUndo, 5000);
  }

  function headerRow() {
    const row = cell('li', null, 'collection-monitor-source collection-monitor-columns', 'row');
    row.append(...['이름', '방식', '상태', '마지막 데이터', '주기'].map(label => cell('span', label, '', 'columnheader')));
    return row;
  }

  function line(view) {
    const item = cell('li', null, 'collection-monitor-source connectors-row', 'row');
    const nameBox = cell('span', null, 'collection-monitor-name');
    const open = el('button', view.row.name, 'connectors-open collection-monitor-provider');
    open.type = 'button';
    nameBox.append(open);
    const method = cell('span', null, 'collection-monitor-origin');
    method.append(el('span', methodName[view.row.method] ?? view.row.method, 'collection-monitor-tag'));
    const state = cell('span', stateLabels[view.state], 'collection-monitor-state');
    state.dataset.state = {late:'stale', fresh:'fresh'}[view.state] ?? view.state;
    const last = cell('span', view.date ? `${view.date} · ${ageText(view.age)}` : '—', 'collection-monitor-last');
    const every = cell('span', everyText(view.every), 'collection-monitor-every');
    item.append(nameBox, method, state, last, every);
    item.addEventListener('click', () => editor.open(view.row, dates));
    return item;
  }

  function draw() {
    const all = rows.map(row => connectorView(row, dates));
    const options = (key, choices) => choices.map(([value, label]) => ({value, label, pressed:pick[key] === value}));
    const choose = key => value => { pick[key] = value; draw(); };
    filters.set([
      {label:'방식', active:Boolean(pick.method), onPick:choose('method'), options:options('method', [['', '전체'], ...methods])},
      {label:'상태', active:Boolean(pick.state), onPick:choose('state'),
        options:options('state', [['', '전체'], ['late', stateLabels.late], ['fresh', stateLabels.fresh], ['nodate', stateLabels.nodate]])},
    ]);
    const views = sortViews(all.filter(view => (!pick.method || view.row.method === pick.method) && (!pick.state || view.state === pick.state)), sort.select.value);
    const narrowed = [pick.method && methodName[pick.method], pick.state && stateLabels[pick.state]].filter(Boolean);
    const late = all.filter(view => view.state === 'late').length;
    count.textContent = !loaded ? (busy ? '읽는 중…' : '—')
      : `${views.length}건 · ${narrowed.join(' · ') || '전체'}${late && !narrowed.length ? ` · 주기 지남 ${late}` : ''}`;
    list.hidden = !views.length;
    list.replaceChildren(headerRow(), ...views.map(line));
  }

  void load();
  return {element, dispose() {
    alive = false;
    request.abort();
    clearTimeout(undoTimer);
    editor.close();
  }};
}
