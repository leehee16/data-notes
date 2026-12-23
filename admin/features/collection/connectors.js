// 커넥터 탭: 데이터 출처마다 방식·가져오는 법·마지막 데이터 날짜·갱신 주기를 보고 저장한다.
import {el, button, card, controls, empty, field, filter, pick, sorter, summary, addButton, pageHead} from '../../design/ui.js';
import {popup} from '../../design/popup.js';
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

// 추가·고치기 창. submit(values)가 true를 돌려주면 닫는다.
function createEditor({submit, remove, notice}) {
  let editing = null, views = null, before = '';
  const box = popup({changed:() => snapshot() !== before, onSubmit:save, onClose:() => notice.clear('bad')});
  const name = el('input', null, 'control');
  name.maxLength = 80;
  name.autocomplete = 'off';
  const method = pick(methods);
  const howTo = el('textarea', null, 'control');
  howTo.rows = 8;
  howTo.maxLength = 20000;
  const source = pick([['', '직접 입력'], ...dataSources.map(([key, label]) => [key, 'DB에서 읽기 · ' + label])]);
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
  const removeButton = button('지우기', {className:'ui-popup-start', onClick:() => { const row = editing; box.close(); remove(row); }});
  box.body.append(field('이름', name), field('방식', method), field('가져오는 법', howTo),
    field('마지막 데이터 날짜', source), date, dbDate, field('갱신 주기(일)', every));
  box.foot.append(removeButton, button('취소', {onClick:box.requestClose}), button('저장', {primary:true, submit:true}));

  const snapshot = () => JSON.stringify([name, method, howTo, source, date, every].map(control => control.value));
  const paintDate = () => {
    const key = source.value;
    date.hidden = Boolean(key);
    dbDate.hidden = !key;
    if (!key) return;
    const view = connectorView({data_key:key}, views);
    dbDate.textContent = view.date ? `${view.date} · ${ageText(view.age)}` : stateLabels[view.state];
  };
  source.addEventListener('change', paintDate);
  async function save() {
    if (!name.value.trim()) { notice.bad('이름을 적어 주세요.'); name.focus(); return; }
    box.setBusy(true);
    notice.busy('저장 중…');
    const ok = await submit(editing?.id ?? null, {
      name:name.value.trim(), method:method.value, how_to:howTo.value,
      data_key:source.value || null,
      last_data_on:source.value ? null : date.value || null,
      every_days:every.value ? Number(every.value) : null,
    });
    box.setBusy(false);
    if (ok) box.close();
    else notice.bad('저장하지 못했어요. 다시 눌러 주세요.');
  }

  return {
    element:box.element,
    open(row, dates) {
      editing = row;
      views = dates;
      box.heading.textContent = row ? '커넥터 고치기' : '커넥터 추가';
      name.value = row?.name ?? '';
      method.value = row?.method ?? 'manual';
      howTo.value = row?.how_to ?? '';
      source.value = row?.data_key ?? '';
      date.value = row?.last_data_on ?? '';
      every.value = row?.every_days ?? '';
      removeButton.hidden = !row;
      paintDate();
      before = snapshot();
      box.open(row ? null : name);
    },
    close:box.close,
  };
}

export function createConnectors(client) {
  const element = card(null, {className:'connectors-card'});
  const chosen = {method:'', state:''};
  const count = summary();
  const sort = sorter([['old', '오래된순'], ['new', '최신순']]);
  const filters = filter({onReset:() => { chosen.method = chosen.state = ''; draw(); }});
  const add = addButton('커넥터 추가');
  const head = pageHead('커넥터', {actions:[add], refreshLabel:'커넥터 새로고침', onRefresh:() => void load()});
  const toolbar = controls(count, filters.element, sort.element);
  toolbar.classList.add('ui-card-top');
  toolbar.append(head.actions);
  const list = el('ul', null, 'collection-monitor-sources collection-monitor-table connectors-list');
  list.setAttribute('role', 'table');
  list.setAttribute('aria-label', '커넥터');
  const none = empty('');
  const notice = createNotice(element), loadNotice = createNotice(element);
  const editor = createEditor({submit:store, remove, notice});
  element.append(toolbar, list, none, editor.element);

  let rows = [], dates = null, loaded = false, busy = false, alive = true, undoTimer = 0;
  const request = new AbortController();
  add.addEventListener('click', () => editor.open(null, dates));
  sort.select.addEventListener('change', () => draw());

  async function load() {
    if (busy) return;
    busy = true;
    head.setBusy(true);
    if (!loaded) loadNotice.busy('불러오는 중…');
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
    if (failed.length) loadNotice.bad(failed.join(', ') + '을 불러오지 못했어요. 새로고침을 눌러 주세요.');
    else loadNotice.clear();
    draw();
  }

  async function store(id, values, done = '저장했어요.') {
    const query = id ? client.from('connectors').update(values).eq('id', id) : client.from('connectors').insert(values);
    const {data, error} = await query.select(FIELDS).single();
    if (!alive) return true;
    if (error) return false;
    rows = id ? rows.map(row => row.id === id ? data : row) : [...rows, data];
    loaded = true;
    draw();
    notice.ok(done);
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
      notice.bad(`${row.name}을(를) 지우지 못했어요.`);
      return;
    }
    notice.undo(`${row.name}을(를) 지웠어요.`, async () => {
      endUndo();
      const {id, ...values} = row;
      if (!await store(null, values, `${row.name}을(를) 되살렸어요.`) && alive) notice.bad(`${row.name}을(를) 되살리지 못했어요.`);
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
    method.append(el('span', methodName[view.row.method] ?? view.row.method, 'ui-tag'));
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
    const options = (key, choices) => choices.map(([value, label]) => ({value, label, pressed:chosen[key] === value}));
    const choose = key => value => { chosen[key] = value; draw(); };
    filters.set([
      {label:'방식', active:Boolean(chosen.method), onPick:choose('method'), options:options('method', [['', '전체'], ...methods])},
      {label:'상태', active:Boolean(chosen.state), onPick:choose('state'),
        options:options('state', [['', '전체'], ['late', stateLabels.late], ['fresh', stateLabels.fresh], ['nodate', stateLabels.nodate]])},
    ]);
    const views = sortViews(all.filter(view => (!chosen.method || view.row.method === chosen.method) && (!chosen.state || view.state === chosen.state)), sort.select.value);
    const narrowed = [chosen.method && methodName[chosen.method], chosen.state && stateLabels[chosen.state]].filter(Boolean);
    const late = all.filter(view => view.state === 'late').length;
    count.textContent = !loaded ? '—'
      : `${views.length}건 · ${narrowed.join(' · ') || '전체'}${late && !narrowed.length ? ` · 주기 지남 ${late}` : ''}`;
    list.hidden = !views.length;
    none.textContent = !loaded || views.length ? '' : narrowed.length ? '고른 조건에 맞는 커넥터가 없어요.' : '아직 커넥터가 없어요.';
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
