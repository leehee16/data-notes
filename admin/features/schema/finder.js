// 쿼리 편집기 맨 위: 이름이나 설명으로 칼럼을 찾아 옆의 쿼리 칸에 넣고, 그 자리에서 실행한다.
// 넣는 규칙은 query-insert.js, 찾는 규칙은 column-index.js. 실행과 값 읽기는 프로젝트마다 그 DB의 함수 run-query가 하고, 주인 로그인으로만 된다.
import {button, card, chips, el, empty, searchBox} from '../../design/ui.js';
import {popup} from '../../design/popup.js';
import {createQueries, queryProblem} from '../../shared/post/query-run.js';
import {buildIndex, columnOf, everything, find, meanings, neighbors, tableOf} from './column-index.js';
import {insertInto, tablesIn, usesColumn} from './query-insert.js';
import {readRange, readTop, valuesQuery} from './column-values.js';

// 실행할 수 있는 프로젝트와 그 함수의 주소. hojin-dw는 글의 데이터 상자와 같은 주소(createQueries의 기본값)다.
const databases = [
  {key:'hojin-dw'},
  {key:'hojin-apps', url:() => document.body.dataset.url + '/functions/v1/run-query'},
];
const STEP = 20;
const stops = {project:'한 쿼리에는 한 프로젝트의 테이블만 들어가요.', apart:'이어진 길이 없는 테이블이에요. join을 직접 써 주세요.', has:'이미 쿼리에 있어요.'};
// 다른 화면에 다녀와도 쓰던 쿼리가 남는다.
const kept = {sql:'', sel:[0, 0], text:'', tab:'columns', db:databases[0].key};
const count = number => number.toLocaleString('ko-KR');
const label = ({table, name}) => table.id + '.' + name;

// openTable(project, id): 테이블 팝업을 연다. onChange(): 쿼리가 바뀌었다.
export function createFinder({client, notice, openTable, onChange}) {
  const element = card(null, {className:'schema-find'});
  const search = searchBox('칼럼, 테이블, 설명');
  const list = el('ul', null, 'schema-find-list'), results = el('div', null, 'schema-result');
  const tabItems = [{value:'tables', label:'테이블'}, {value:'columns', label:'칼럼'}];
  const tabs = chips(tabItems, {tabs:true, selected:kept.tab, label:'찾은 것', onChange(value) { kept.tab = value; most = STEP; draw(); }});
  const {box:pane, input, paint} = editor();
  const run = button('실행', {primary:true, onClick:() => void execute()});
  const copy = button('복사', {onClick:() => void copyQuery()});
  const actions = el('div', null, 'schema-find-actions'), write = el('div', null, 'schema-find-write'), seek = el('div', null, 'schema-find-seek');
  // 쿼리에 아는 테이블이 있으면 그 테이블의 프로젝트가 골라지고, 없으면 여기서 고른 곳에서 실행한다.
  const db = chips(databases.map(({key}) => ({value:key, label:key})), {selected:kept.db, label:'실행할 프로젝트', onChange:pick});
  actions.append(db.element, run, copy);
  // 오른쪽: 위는 결과 모니터, 아래는 입력창. 결과는 실행 전에도 자리를 지킨다.
  write.append(results, actions, pane);
  seek.append(search, tabs.element, list);
  element.append(seek, write);
  let screen = resultScreen(null);
  results.append(screen.element);

  // 값은 SQL 글자로 기억하니 프로젝트마다 따로 둔다.
  const queries = Object.fromEntries(databases.map(({key, url}) => [key, createQueries(client, null, url && {url:url()})])), values = popup({wide:true, className:'schema-detail schema-values', onClose() { asked++; }});
  const past = [];
  let index = buildIndex([]), projects = [], note = '', most = STEP, marks = [], asked = 0, turn = 0, applying = false, undoTimer, disposed = false;

  // 쿼리에 든 테이블이 있는 프로젝트. 아직 비었으면 null
  const here = () => tablesIn(kept.sql).map(({id}) => index.order.find(key => tableOf(index, key, id))).find(Boolean) ?? null;
  // 지금 쿼리를 실행할 곳
  const target = () => here() ?? kept.db;
  const inQuery = project => tablesIn(kept.sql).map(({id}) => id).filter(id => tableOf(index, project, id));

  // 칼럼 하나의 버튼 줄: [이름·설명(누르면 값)] [넣기] [설명에 적힌 값]
  function columnRow(column, {where = true, tags = []} = {}) {
    const row = el('li', null, 'schema-find-row'), open = el('button', null, 'schema-find-open'), {table} = column;
    open.type = 'button';
    if (where) open.append(el('span', `${table.project} / ${table.id}`, 'schema-find-place'));
    const name = el('span', null, 'schema-find-name'), used = el('span', '쿼리에 있음', 'ui-tag schema-find-used');
    name.append(el('span', column.name), ...tags.concat(where && table.view ? '뷰' : [], where && table.key.includes(column.name) ? 'PK' : []).map(text => el('span', text, 'ui-tag')), used);
    used.hidden = !usesColumn(kept.sql, table.id, column.name) || here() !== table.project;
    row.dataset.project = table.project;
    row.dataset.table = table.id;
    row.dataset.column = column.name;
    open.append(name);
    if (column.note) open.append(el('span', column.note, 'schema-find-note'));
    open.addEventListener('click', () => showValues(column));
    row.append(open, button('넣기', {small:true, onClick:() => put({table, column})}));
    row.lastChild.setAttribute('aria-label', label(column) + ' 넣기');
    const known = meanings(column.note).slice(0, 4);
    if (known.length) {
      const chipsBox = el('span', null, 'schema-find-values');
      for (const [value, meaning] of known) {
        const chip = el('button', value, 'ui-chip');
        chip.type = 'button';
        chip.append(el('span', meaning.replace(/\(.*$/, '').slice(0, 12)));
        chip.addEventListener('click', () => put({table, column, value}));
        chipsBox.append(chip);
      }
      row.append(chipsBox);
    }
    return row;
  }
  function tableRow(table, many = false) {
    const row = el('li', null, 'schema-find-row'), open = el('button', null, 'schema-find-open'), name = el('span', null, 'schema-find-name');
    open.type = 'button';
    name.append(el('span', table.id), ...[table.view && '뷰', many && '여러 줄', `칼럼 ${table.columns.length}`].filter(Boolean).map(text => el('span', text, 'ui-tag')));
    open.append(name);
    if (table.note) open.append(el('span', table.note, 'schema-find-note'));
    open.addEventListener('click', () => openTable(table.project, table.id));
    row.append(open, button('넣기', {small:true, onClick:() => put({table})}));
    row.lastChild.setAttribute('aria-label', table.id + ' 넣기');
    return row;
  }

  function draw() {
    // 구조를 읽은 뒤와 쿼리가 바뀐 뒤에 같이 맞춘다.
    const used = here();
    if (used) kept.db = used;
    db.set(kept.db);
    const project = target(), ids = inQuery(project), text = search.value.trim();
    const all = text ? find(index, text, {project, ids}) : everything(index);
    // 찾는 말이 없으면 쿼리에 든 테이블의 칼럼을 보인다.
    const found = text || !ids.length ? all : {...all, columns:[...new Set(ids)].flatMap(id => tableOf(index, project, id).columns)};
    for (const [i, {value, label}] of tabItems.entries()) tabs.element.children[i].replaceChildren(label + ' ', el('span', count(found[value].length), 'schema-find-count'));
    const rows = [], heading = words => el('li', words, 'schema-find-heading');
    if (kept.tab === 'columns') rows.push(...found.columns.slice(0, most).map(column => columnRow(column)));
    else {
      const near = text ? [] : neighbors(index, project, ids);
      if (near.length) rows.push(heading('쿼리와 이어진 테이블'), ...near.map(({table, many}) => tableRow(table, many)));
      let last = '';
      for (const table of found.tables.slice(0, most)) {
        const group = `${table.project} / ${table.schema}`;
        if (!text && group !== last) rows.push(heading(last = group));
        rows.push(tableRow(table));
      }
    }
    if (found[kept.tab].length > most) {
      const more = el('li');
      more.append(button('더 보기', {onClick() { most += STEP * 2; draw(); }}));
      rows.push(more);
    }
    if (!rows.length) { const none = el('li'); none.append(empty(projects.length ? '찾은 것이 없어요.' : note || '구조를 아직 읽지 못했어요.')); rows.push(none); }
    list.replaceChildren(...rows);
  }

  // 쿼리 칸을 kept에 맞춘다. PC에서는 브라우저의 되돌리기(Ctrl Z)에도 남게 바뀐 곳만 쳐 넣는다.
  function apply(sql, sel, changed = []) {
    Object.assign(kept, {sql, sel});
    marks = changed;
    applying = true;
    if (matchMedia('(pointer:fine)').matches && element.isConnected) input.focus({preventScroll:true});
    const old = input.value;
    if (old !== sql && document.activeElement === input) {
      let head = 0, tail = 0;
      while (head < old.length && old[head] === sql[head]) head++;
      while (tail < old.length - head && tail < sql.length - head && old[old.length - 1 - tail] === sql[sql.length - 1 - tail]) tail++;
      input.setSelectionRange(head, old.length - tail);
      const words = sql.slice(head, sql.length - tail);
      document.execCommand?.(words ? 'insertText' : 'delete', false, words);
    }
    if (input.value !== sql) input.value = sql;
    if (document.activeElement === input) input.setSelectionRange(...sel);
    applying = false;
    changedQuery();
    const mark = pane.querySelector('mark');
    if (mark) pane.scrollTop = Math.max(0, mark.offsetTop - 40); // 화면은 그대로 두고 쿼리 칸만 옮긴다
  }
  function showQuery() {
    const none = !kept.sql.trim();
    paint(kept.sql, kept.sel, marks);
    run.disabled = copy.disabled = none;
    element.toggleAttribute('data-empty', none);
    draw();
  }
  function changedQuery() {
    showQuery();
    if (screen.filled) results.dataset.old = ''; // 고치는 동안 앞의 결과는 흐리게 둔다
    onChange();
  }

  function pick(key) {
    const found = here();
    if (found && found !== key) { db.set(found); notice.info(`이 쿼리의 테이블은 ${found}에 있어요.`); return; }
    kept.db = key;
    notice.clear();
    if (screen.filled) results.dataset.old = ''; // 다른 DB에서 나온 결과는 흐리게 둔다
    draw();
  }

  const endUndo = () => { clearTimeout(undoTimer); notice.endUndo(); };
  function put(what) {
    const made = insertInto(index, kept.sql, kept.sel, what);
    endUndo(); // 되돌리기가 떠 있으면 다른 안내가 가려진다
    if (made.stop) { notice.bad(stops[made.stop]); return; }
    past.push([kept.sql, kept.sel]);
    notice.clear();
    apply(made.sql, [made.at, made.at], made.marks);
    notice.undo(`${what.column?.name ?? what.table.id} 넣었어요.`, () => { endUndo(); const back = past.pop(); if (back) apply(...back); });
    undoTimer = setTimeout(endUndo, 5000);
  }

  async function execute() {
    const sql = kept.sql, key = target(), mine = ++turn;
    endUndo();
    run.disabled = true;
    notice.busy('실행하는 중…');
    try {
      const result = await queries[key].run(sql);
      if (disposed || mine !== turn) return;
      notice.clear();
      screen.dispose();
      screen = resultScreen(result);
      results.replaceChildren(screen.element);
      screen.fit();
      if (kept.sql === sql && target() === key) delete results.dataset.old; else results.dataset.old = '';
    } catch (error) {
      if (!disposed && mine === turn) notice.bad(queryProblem(error));
    } finally {
      if (mine === turn) run.disabled = !kept.sql.trim();
    }
  }
  async function copyQuery() {
    endUndo();
    try { await navigator.clipboard.writeText(kept.sql); notice.ok('복사했어요.'); } catch { notice.bad('복사하지 못했어요. 쿼리를 직접 골라 복사해 주세요.'); }
  }

  // 칼럼에 실제로 들어 있는 값. 많은 순서로 20개, 날짜와 금액은 처음과 끝.
  async function showValues(column) {
    endUndo();
    const {table} = column, mine = ++asked, body = el('div', null, 'schema-values-body');
    const use = what => { values.close(); put(what); };
    values.heading.textContent = label(column);
    const type = el('p', null, 'schema-values-top');
    type.append(button('칼럼 넣기', {small:true, onClick:() => use({table, column})}), el('span', column.type, 'schema-column-type'));
    values.body.replaceChildren(...[column.note && el('p', column.note, 'schema-note'), type, body].filter(Boolean));
    values.open();
    const {sql, kind} = valuesQuery(table, column), from = queries[table.project];
    body.append(empty('값을 세는 중…'));
    let result;
    try { result = from.known(sql) ?? await from.run(sql); } catch (error) {
      if (mine !== asked || disposed) return;
      body.replaceChildren();
      notice.bad(queryProblem(error));
      return;
    }
    if (mine !== asked || disposed) return;
    if (kind === 'range') {
      const {from, to, total} = readRange(result);
      body.replaceChildren(heading(total), from === null ? empty('들어 있는 값이 없어요.') : el('p', `${from} ~ ${to}`, 'schema-values-range'));
      return;
    }
    const {total, different, top} = readTop(result), means = new Map(meanings(column.note)), items = el('ul');
    for (const {value, count:rows, cut} of top) {
      const item = el('li'), pick = el('button', null, 'schema-value'), bar = el('i');
      pick.type = 'button';
      pick.disabled = cut;
      pick.append(el('span', value === null ? '비어 있음' : value === '' ? '빈 글자' : value, value ? 'schema-value-name' : 'schema-value-none'), el('span', means.get(value) ?? '', 'schema-value-meaning'), el('span', count(rows), 'schema-value-count'), bar);
      bar.style.width = Math.max(1, rows / top[0].count * 100) + '%';
      pick.addEventListener('click', () => use({table, column, value}));
      item.append(pick);
      items.append(item);
    }
    body.replaceChildren(heading(total, different), top.length ? items : empty('들어 있는 값이 없어요.'));

    function heading(rows, kinds) {
      const node = el('h3', '들어 있는 값 ');
      node.append(el('span', `${count(rows)}줄` + (kinds > 1 ? `, ${count(kinds)}가지` : '')));
      return node;
    }
  }

  search.value = kept.text;
  search.addEventListener('input', () => { kept.text = search.value; most = STEP; draw(); });
  input.value = kept.sql;
  input.addEventListener('input', () => {
    if (applying) return;
    Object.assign(kept, {sql:input.value, sel:[input.selectionStart, input.selectionEnd]});
    marks = [];
    past.length = 0;
    endUndo();
    changedQuery();
  });
  const moved = () => {
    if (applying || document.activeElement !== input || input.value !== kept.sql) return;
    kept.sel = [input.selectionStart, input.selectionEnd];
    paint(kept.sql, kept.sel, marks);
  };
  document.addEventListener('selectionchange', moved);
  showQuery();

  return {
    element,
    // 구조를 읽은 프로젝트들 [{key, tables, links, flow}]. note: 보여 줄 구조가 없을 때 대신 띄우는 말
    set(next, message = '') { projects = next; note = message; index = buildIndex(next); draw(); },
    // 테이블 팝업의 칼럼 줄
    // 옛 이름 뷰처럼 찾기에서 뺀 테이블이면 읽은 그대로 보인다.
    row(project, table, column, tags) { return columnRow(columnOf(index, project, table.id, column.name) ?? {...column, table:{...table, project}}, {where:false, tags}); },
    // 이미 그린 칼럼 줄의 '쿼리에 있음'을 맞춘다.
    refresh(root) {
      for (const row of root.querySelectorAll('.schema-find-row[data-column]')) row.querySelector('.schema-find-used').hidden = here() !== row.dataset.project || !usesColumn(kept.sql, row.dataset.table, row.dataset.column);
    },
    dispose() { disposed = true; screen.dispose(); endUndo(); document.removeEventListener('selectionchange', moved); values.close(); values.element.remove(); },
  };
}

// 쿼리 칸. 뒤에 같은 글자를 깔아 방금 넣은 곳과, 칸을 떠난 뒤의 커서 자리를 보인다.
function editor() {
  const box = el('div', null, 'schema-query'), layer = el('div', null, 'schema-query-layer'), back = el('div', null, 'schema-query-back'), input = el('textarea', null, 'schema-query-input');
  back.setAttribute('aria-hidden', 'true');
  input.setAttribute('aria-label', '쿼리');
  input.placeholder = 'select';
  for (const [name, value] of Object.entries({spellcheck:'false', autocapitalize:'off', autocorrect:'off', autocomplete:'off'})) input.setAttribute(name, value);
  layer.append(back, input);
  box.append(layer);
  function paint(sql, [caret], marks) {
    const cuts = [...new Set([0, sql.length, caret, ...marks.flat()])].sort((a, b) => a - b), nodes = [];
    cuts.forEach((from, i) => {
      if (from === caret) nodes.push(el('i', null, 'schema-query-caret'));
      if (i + 1 < cuts.length) nodes.push(el(marks.some(([a, b]) => a <= from && cuts[i + 1] <= b) ? 'mark' : 'span', sql.slice(from, cuts[i + 1])));
    });
    back.replaceChildren(...nodes, '\u200b');
  }
  return {box, input, paint};
}

// 결과 모니터: 머리줄(실행 결과·줄·칼럼 수)과 표. 창 안에서 스크롤하지 않게, 칸에 들어가는 만큼만 보이고 ‹ › 로 넘긴다.
// 줄이 넘치면 줄 쪽, 칼럼이 넘치면 칼럼 쪽을 나눈다. 빼는 값은 없다.
function resultScreen(result) {
  const box = el('section', null, 'schema-result-box'), head = el('div', null, 'schema-result-head'), tools = el('div', null, 'schema-result-tools');
  head.append(el('h2', '실행 결과', 'schema-result-title'), tools);
  box.append(head);
  const none = {element:box, filled:false, fit() {}, dispose() {}};
  if (!result) return none;
  const {columns, rows} = result;
  tools.append(el('p', `${count(rows.length)}줄 · ${count(columns.length)}칼럼`, 'schema-result-count'));
  if (!rows.length) { box.append(empty('나온 줄이 없어요.')); return {...none, filled:true}; }
  const view = el('div', null, 'schema-result-view'), table = el('table'), headRow = el('tr'), body = el('tbody'), thead = el('thead');
  const number = columns.map((_, i) => rows.every(row => row[i] === null || /^-?\d+(\.\d+)?$/.test(row[i])) && rows.some(row => row[i] !== null));
  headRow.append(...columns.map((name, i) => { const cell = el('th', name); cell.scope = 'col'; if (number[i]) cell.dataset.number = ''; return cell; }));
  const lines = rows.map(row => {
    const line = el('tr');
    line.append(...row.map((value, i) => { const cell = el('td', value); if (number[i]) cell.dataset.number = ''; return cell; }));
    return line;
  });
  body.append(...lines);
  thead.append(headRow);
  table.append(thead, body);
  view.append(table);
  box.append(view);

  const turner = (label, move) => {
    const element = el('span', null, 'schema-result-pages'), back = el('button', '‹'), now = el('span'), next = el('button', '›');
    for (const [node, words, step] of [[back, '이전', -1], [next, '다음', 1]]) { node.type = 'button'; node.setAttribute('aria-label', `${words} ${label}`); node.addEventListener('click', () => move(step)); }
    element.append(back, now, next);
    tools.append(element);
    return (at, total, words) => { element.hidden = total < 2; now.textContent = words; back.disabled = at <= 0; next.disabled = at >= total - 1; };
  };
  let rowPages = [[0, rows.length]], columnPages = [[0, columns.length]], rowAt = 0, columnAt = 0, size = '';
  const columnTurn = turner('칼럼', step => { columnAt += step; showColumns(); cutRows(); });
  // 다시 나눠도 보던 줄·칼럼이 든 쪽에 머문다.
  const holds = (pages, at) => Math.max(0, pages.findIndex(([from, to]) => at >= from && at < to));
  const rowTurn = turner('줄', step => { rowAt += step; showRows(); });
  const cells = () => [headRow, ...lines].map(line => [...line.children]);
  // 앞에서부터 칸에 들어가는 만큼씩 나눈다.
  function pages(sizes, room) {
    const made = [];
    let from = 0, used = 0;
    sizes.forEach((one, i) => { if (i > from && used + one > room) { made.push([from, i]); from = i; used = 0; } used += one; });
    made.push([from, sizes.length]);
    return made;
  }
  function showColumns() {
    const [from, to] = columnPages[columnAt];
    for (const line of cells()) line.forEach((cell, i) => { cell.hidden = i < from || i >= to; });
    columnTurn(columnAt, columnPages.length, to - from > 1 ? `칼럼 ${from + 1}–${to}` : `칼럼 ${to}`);
  }
  function showRows() {
    const [from, to] = rowPages[rowAt];
    lines.forEach((line, i) => { line.hidden = i < from || i >= to; });
    rowTurn(rowAt, rowPages.length, to - from > 1 ? `${count(from + 1)}–${count(to)}줄` : `${count(to)}줄`);
  }
  function cutRows() {
    const first = rowPages[rowAt][0];
    for (const line of lines) line.hidden = false;
    const room = view.clientHeight - thead.offsetHeight, heights = lines.map(line => line.offsetHeight);
    rowPages = pages(heights, room);
    // 한 줄이 칸보다 크면(긴 글 값) 잘라 버리지 않고 그 칸 안에서 내려 볼 수 있게 둔다.
    view.toggleAttribute('data-tall', heights.some(height => height > room));
    rowAt = holds(rowPages, first);
    showRows();
  }
  function fit() {
    if (!view.clientWidth || !view.clientHeight) return;
    const now = view.clientWidth + 'x' + view.clientHeight;
    if (now === size) return;
    size = now;
    const column = columnPages[columnAt][0];
    for (const line of cells()) for (const cell of line) cell.hidden = false;
    // 칸을 좁히지 않은 제 폭으로 재서 나눈다. 그래야 값이 좁은 칸에서 여러 줄로 접히지 않는다.
    table.style.width = 'max-content';
    columnPages = pages([...headRow.children].map(cell => cell.offsetWidth), view.clientWidth);
    table.style.width = '';
    columnAt = holds(columnPages, column);
    showColumns();
    cutRows();
  }
  const observer = new ResizeObserver(() => fit());
  observer.observe(view);
  return {element:box, filled:true, fit, dispose() { observer.disconnect(); }};
}
