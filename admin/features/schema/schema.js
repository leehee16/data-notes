// 쿼리 편집기(작업공간 위에 뜨는 팝업): 맨 위에서 칼럼을 찾아 쿼리를 쓰고(finder.js), 그 아래에서 프로젝트와 스키마를 하나씩 골라
// 그 스키마의 이어짐(ERD), 무엇이 무엇으로 만들어지는지(흐름), 표 목록을 본다.
// 누르면 칼럼과 앞뒤 표가 팝업으로 열린다. 다른 스키마의 표는 이름만 보이고, 누르면 그 스키마로 넘어간다.
// 구조는 열 때마다 DB 목록에서 읽는다. 여기에는 표 이름도 스키마 이름도 적지 않는다.
import {button, card, chips, el, empty, page} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {readFunction} from '../../shared/warehouse.js';
import {layoutFlow} from '../../shared/diagram/flow-layout.js';
import {createFinder} from './finder.js';
import {finderSource} from './finder-source.js';
import {downstream, flowGraph, flowSteps, readFlow, scopeFlow, upstream} from './flow-logic.js';
import {createPicture, svg} from './picture.js';
import {planErd, schemaOrder, scopeLinks} from './scope.js';

// 프로젝트마다 구조를 읽는 창구. 둘 다 {tables, links, flows?}를 준다. 스키마는 창구가 알아서 다 보내므로 여기에 적지 않는다.
const projects = [
  {key:'hojin-dw', read:(client, signal) => readFunction(client, 'schema-map', {signal:() => signal})},
  {key:'hojin-apps', async read(client, signal) {
    const {data, error} = await client.rpc('schema_map').abortSignal(signal);
    if (error) throw error;
    return data;
  }},
];

// 창을 닫았다 열어도 보던 탭이 남는다.
let seen = 'query';

const lineClass = rule => 'schema-line' + (rule ? ' schema-line-rule' : '');

// 줄 모양 보기. paths: [[class, d]]
function sample(...paths) {
  const picture = svg('svg', {class:'schema-sample', viewBox:'0 0 34 12', 'aria-hidden':'true'});
  picture.append(...paths.map(([name, d]) => svg('path', {class:name, d})));
  return picture;
}
function legendItem(text, ...paths) {
  const item = el('span');
  item.append(sample(...paths), text);
  return item;
}

// ERD: 외래 키는 이은 선, 칼럼 이름은 끊은 선. 끝 모양은 한 줄(막대)인지 여러 줄(세 갈래)인지.
// 스키마 이름은 다른 스키마의 표에만 붙인다. 지금 보는 스키마는 위에서 골라 두었다.
function erdView({tables, links}, onOpen) {
  const cell = box => {
    const node = el('button', null, 'schema-node' + (box.table.other ? ' schema-node-other' : ' schema-node-own'));
    node.type = 'button';
    node.setAttribute('aria-label', box.id);
    if (box.table.other) node.append(el('span', box.table.schema, 'schema-node-place'));
    node.append(...box.lines.map(line => el('span', line, 'schema-node-name')));
    if (box.rows.length) {
      const rows = el('span', null, 'schema-node-rows');
      for (const row of box.rows) {
        const line = el('span', null, 'schema-node-row');
        line.append(el('span', row.name), el('span', [row.pk && 'PK', row.fk && 'FK'].filter(Boolean).join(' ')));
        rows.append(line);
      }
      node.append(rows);
    }
    node.addEventListener('click', () => onOpen(box.id));
    return {...box, node};
  };
  let last = {}; // 탭이나 스키마를 오갈 때 같은 폭이면 다시 계산하지 않는다.
  return {
    key:'erd', label:'ERD',
    legend:() => [[false, '외래 키'], [true, '칼럼 이름']].filter(([rule]) => links.some(link => Boolean(link.rule) === rule)).map(([rule, text]) => legendItem(text, [lineClass(rule), 'M1,6H33'])),
    plan(width) {
      if (last.width !== width) last = {width, plan:planErd({tables, links}, width)};
      const {plan} = last;
      return {...plan, cells:plan.nodes.map(cell), wires:plan.edges.map(({link, d, ends}) => ({data:link, paths:[[lineClass(link.rule), d], ['schema-end', ends]]}))};
    },
    around(id) {
      const mine = link => link.from === id || link.to === id;
      return {names:new Set([id, ...links.filter(mine).flatMap(link => [link.from, link.to])]), wire:mine};
    },
  };
}

// 흐름: 재료에서 결과로 가는 화살표. DB 바깥(원천)은 둥근 칸.
function flowView({tables}, flow, onOpen) {
  const place = new Map(tables.map((table, i) => [table.id, i]));
  const graph = flowGraph(flow, name => place.get(name) ?? -1);
  const boxes = new Map(graph.boxes.map(box => [box.id, box.names]));
  let last = {};
  return {
    key:'flow', label:'흐름',
    legend:() => [legendItem('재료에서 결과로', ['schema-line', 'M1,6H28'], ['schema-arrow', 'M26,2L33,6L26,10Z'])],
    plan(width) {
      if (last.width !== width) last = {width, plan:layoutFlow(graph, tables, width)};
      const {plan} = last;
      const cells = plan.boxes.flatMap(box => box.cells.map(cell => {
        const node = el('button', null, 'schema-node schema-node-flow schema-node-' + flow.kind(cell.id));
        node.type = 'button';
        node.setAttribute('aria-label', cell.id);
        if (flow.kind(cell.id) === 'other') node.append(el('span', cell.table.schema, 'schema-node-place'));
        node.append(...cell.lines.map(line => el('span', line, 'schema-node-name')));
        node.addEventListener('click', () => onOpen(cell.id));
        return {...cell, node, x:box.x + cell.x, y:box.y + cell.y};
      }));
      return {...plan, cells, frames:plan.boxes.filter(box => box.group), wires:plan.edges.map(edge => ({data:edge, paths:[['schema-line', edge.d], ['schema-arrow', edge.head]]}))};
    },
    around(id) {
      const before = upstream(flow, id).add(id), after = downstream(flow, id).add(id);
      const hidden = ![...boxes.values()].some(names => names.includes(id));
      const has = (box, names) => boxes.get(box).some(name => names.has(name));
      return {names:new Set([...before, ...after]),
        wire:({from, to}) => (has(from, before) && has(to, before)) || (has(from, after) && has(to, after)) || (hidden && has(from, before) && has(to, after))};
    },
  };
}

function tableList(tables, onOpen) {
  const element = card('테이블', {className:'schema-list'});
  const list = el('ul');
  for (const table of tables) {
    const item = el('li');
    const open = el('button', null, 'schema-row');
    open.type = 'button';
    const name = el('span', null, 'schema-row-name');
    name.append(el('span', table.name));
    if (table.view) name.append(el('span', '뷰', 'ui-tag'));
    open.append(name);
    if (table.note) open.append(el('span', table.note, 'schema-row-note'));
    open.addEventListener('click', () => onOpen(table.id));
    item.append(open);
    list.append(item);
  }
  element.append(list);
  return element;
}

// DB가 길게 적는 형식 이름은 같은 뜻의 짧은 이름으로 쓴다.
const typeText = type => type.replace('timestamp with time zone', 'timestamptz').replace('timestamp without time zone', 'timestamp').replace('character varying', 'varchar');

function flowSection(steps, isTable, onOpen) {
  const section = el('section', null, 'schema-steps');
  const list = el('ol');
  for (const step of steps) {
    const item = el('li');
    if (step.label) item.append(el('span', step.label, 'schema-step-label'));
    const names = el('span', null, 'schema-step-names');
    for (const name of step.names) {
      const open = !step.self && isTable(name);
      const node = el(open ? 'button' : 'span', name, open ? 'ui-chip schema-step' : 'schema-step-text');
      if (open) { node.type = 'button'; node.addEventListener('click', () => onOpen(name)); }
      if (step.self) node.dataset.self = '';
      names.append(node);
    }
    item.append(names);
    list.append(item);
  }
  section.append(el('h3', '흐름'), list);
  return section;
}

function nearSection(near, table, onOpen) {
  const section = el('section', null, 'schema-near');
  const list = el('ul');
  for (const link of near) {
    const points = link.from === table.id;
    const [mine, theirs] = points ? [link.fromColumns, link.toColumns] : [link.toColumns, link.fromColumns];
    const other = points ? link.to : link.from;
    // 왼쪽 끝이 이 표, 오른쪽 끝이 이어진 표
    const one = x => `M${x},2v8`;
    const many = points ? 'M1,2L8,6L1,10' : 'M33,2L26,6L33,10';
    const ends = points ? (link.one ? one(5) : many) + one(29) : one(5) + (link.one ? one(29) : many);
    const row = el('button', null, 'schema-near-row');
    row.type = 'button';
    const words = el('span');
    words.append(el('span', other, 'schema-near-name'),
      el('span', mine.join() === theirs.join() ? mine.join(', ') : `${mine.join(', ')} → ${theirs.join(', ')}`, 'schema-near-columns'));
    row.append(sample([lineClass(link.rule), 'M1,6H33'], ['schema-end', ends]), words);
    row.addEventListener('click', () => onOpen(other));
    const item = el('li');
    item.append(row);
    list.append(item);
  }
  section.append(el('h3', '이어진 테이블'), list);
  return section;
}

// row(칼럼, 꼬리표들): 칼럼 한 줄. 누르면 실제 값이 보이고, 넣기로 쿼리에 들어간다. columnsFirst: 찾아서 열었으면 칼럼부터 보인다.
function details(box, {links}, flow, table, onOpen, {row, columnsFirst}) {
  box.heading.textContent = table.id;
  if (table.view) box.heading.append(' ', el('span', '뷰', 'ui-tag'));
  const near = links.filter(link => link.from === table.id || link.to === table.id);
  const steps = flowSteps(flow, table.id);
  const section = el('section', null, 'schema-columns');
  const list = el('ul', null, 'schema-find-list');
  const foreign = new Set(near.filter(link => !link.rule && link.from === table.id).flatMap(link => link.fromColumns));
  for (const column of table.columns) {
    const tags = [table.key.includes(column.name) && 'PK', foreign.has(column.name) && 'FK', typeText(column.type)].filter(Boolean);
    list.append(row(column, tags));
  }
  section.append(el('h3', '칼럼'), list);
  const around = [steps.length && flowSection(steps, flow.isTable, onOpen), near.length && nearSection(near, table, onOpen)];
  box.body.replaceChildren(...[
    table.note && el('p', table.note, 'schema-note'),
    ...(columnsFirst ? [section, ...around] : [...around, section]),
  ].filter(Boolean));
}

export function mountSchema({client, label, params}) {
  const element = page({className:'schema-page'});
  element.append(el('h1', label, 'quota-sr-only'));
  const body = el('div');
  const notice = createNotice(element);
  const request = new AbortController();
  const box = popup({wide:true, className:'schema-detail'});
  const finder = createFinder({client, notice, openTable, onChange:() => finder.refresh(box.body)});
  const loaded = new Map(), ready = new Map(); // 프로젝트마다: 읽는 중인 약속, 다 읽은 구조
  let now = {project:projects[0].key, schema:null}, picture = null, view, failure = null;

  const where = card(null, {className:'schema-where'});
  const projectTabs = chips(projects.map(({key}) => ({value:key, label:key})), {tabs:true, label:'프로젝트', onChange:project => go({project})});
  const schemaBox = el('div');
  let schemaChips = null; // {project, element, set}
  where.append(projectTabs.element, schemaBox);
  // 탭 셋: 쿼리 편집기 · ERD · 테이블. ERD와 테이블은 위의 프로젝트·스키마 고르기를 같이 쓴다.
  const sections = chips([{value:'query', label:'쿼리 편집기'}, {value:'erd', label:'ERD'}, {value:'tables', label:'테이블'}], {tabs:true, label:'보기', selected:seen, onChange:value => { seen = value; section(); }});
  const section = () => {
    element.dataset.section = seen;
    finder.element.hidden = seen !== 'query';
    where.hidden = body.hidden = seen === 'query';
  };
  sections.element.classList.add('schema-sections');
  element.append(sections.element, finder.element, where, body);
  section();

  function read(key) {
    if (!loaded.has(key)) {
      const reading = projects.find(project => project.key === key).read(client, AbortSignal.any([request.signal, AbortSignal.timeout(15000)])).then(data => {
        const flow = readFlow(data.tables, data.flows ?? []);
        ready.set(key, {...data, flow, schemas:schemaOrder(data.tables, flow), views:new Map()});
        syncFinder();
      });
      loaded.set(key, reading);
      reading.catch(() => loaded.delete(key));
    }
    return loaded.get(key);
  }

  // 위 칼럼 찾기 칸은 지금 고른 프로젝트를 읽었을 때만 그 구조를 보여 준다.
  // 그 프로젝트를 읽지 못했으면 다른 프로젝트의 목록을 대신 보여 주지 않고, 어느 DB인지 적은 안내만 띄운다.
  function syncFinder() {
    const list = finderSource(projects, ready, now.project);
    if (list) { finder.set(list); return; }
    finder.set([], failure === now.project
      ? `${now.project} 구조를 불러오지 못해 칼럼을 찾을 수 없어요.`
      : `${now.project} 구조를 불러오는 중이에요.`);
  }

  // 다른 곳으로 넘어간다. 팝업이라 주소는 아래 화면의 것 그대로 둔다. pick: 넘어가서 또렷하게 할 표
  function go({project = now.project, schema = null, pick}) {
    show({project, schema}, pick);
  }

  function show(next, pick) {
    now = {project:projects.some(({key}) => key === next.project) ? next.project : projects[0].key, schema:next.schema};
    projectTabs.set(now.project);
    failure = null;
    const data = ready.get(now.project);
    if (data) { syncFinder(); draw(data, pick); return; }
    clear();
    schemaBox.replaceChildren();
    syncFinder();
    notice.busy('불러오는 중…');
    const {project} = now, mine = () => !request.signal.aborted && now.project === project;
    read(project).then(() => { if (mine()) { notice.clear(); syncFinder(); draw(ready.get(project)); } }, () => {
      if (!mine()) return;
      failure = project;
      syncFinder();
      notice.bad(project + ' 구조를 불러오지 못했어요. 다시 읽기를 눌러 주세요.');
      const retry = card(null, {className:'schema-error'});
      retry.append(el('p', `${project} 구조를 불러오지 못했어요.`, 'schema-note'), button('다시 읽기', {small:true, onClick:() => show(now)}));
      body.replaceChildren(retry);
    });
  }

  function clear() {
    picture?.dispose();
    picture = null;
    body.replaceChildren();
  }

  function draw(data, pick) {
    clear();
    notice.clear();
    if (!data.schemas.includes(now.schema)) now.schema = data.schemas[0] ?? null;
    if (schemaChips?.project !== now.project) {
      schemaChips = {project:now.project, ...chips(data.schemas.map(name => ({value:name, label:name})), {label:'스키마', onChange:schema => go({schema})})};
    }
    schemaChips.set(now.schema);
    if (!schemaBox.contains(schemaChips.element)) schemaBox.replaceChildren(...(data.schemas.length ? [schemaChips.element] : []));
    const tables = data.tables.filter(table => table.schema === now.schema);
    if (!tables.length) {
      const none = card();
      none.append(empty('테이블이 없어요.'));
      body.replaceChildren(none);
      return;
    }
    if (!data.views.has(now.schema)) {
      const near = scopeLinks(data, now.schema), flow = scopeFlow(data.flow, data.tables, now.schema);
      data.views.set(now.schema, [near.links.length && erdView(near, choose), flow.drawn.length && flowView(data, flow, choose)].filter(Boolean));
    }
    const views = data.views.get(now.schema);
    picture = views.length ? createPicture(views, {key:view, onView:key => { view = key; }}) : null;
    const blank = picture ? null : card(null, {className:'schema-picture'});
    blank?.append(empty('그릴 이어짐이 없어요.'));
    body.replaceChildren(picture?.element ?? blank, tableList(tables, open));
    if (pick) picture?.pick(pick, {find:true});
  }

  const tableOf = id => ready.get(now.project).tables.find(table => table.id === id);
  // 그림에서 고르기: 이 스키마의 표는 팝업, 다른 스키마의 표는 그 스키마로, DB 바깥의 원천은 칼럼이 없어 그림에서만 고른다.
  function choose(id) {
    const table = tableOf(id);
    if (table && table.schema !== now.schema) go({schema:table.schema, pick:id});
    else if (table) open(id);
    else picture?.pick(id);
  }
  // 팝업 열기. 팝업 안에서 다른 스키마의 표를 누르면 뒤의 화면도 그 스키마로 넘어간다.
  function open(id) {
    const table = tableOf(id);
    if (table.schema !== now.schema) go({schema:table.schema, pick:id});
    else picture?.pick(id);
    fill(now.project, table, open);
  }
  // 찾은 테이블의 팝업. 아래 그림은 그대로 두고, 팝업 안에서 다른 테이블로 넘어가도 팝업만 바뀐다.
  function openTable(project, id) {
    fill(project, ready.get(project).tables.find(table => table.id === id), next => openTable(project, next), true);
  }
  function fill(project, table, onOpen, columnsFirst = false) {
    const data = ready.get(project);
    details(box, data, data.flow, table, onOpen, {columnsFirst, row:(column, tags) => finder.row(project, table, column, tags)});
    box.open();
  }

  const fromAddress = params => ({project:params?.get('db'), schema:params?.get('schema')});
  show(fromAddress(params));
  for (const {key} of projects) read(key).catch(() => {}); // 프로젝트를 바꿀 때 바로 보이게 미리 읽는다.
  return {element, dispose() { request.abort(); picture?.dispose(); finder.dispose(); box.close(); box.element.remove(); }};
}
