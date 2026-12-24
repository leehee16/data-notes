// DB 구조: 표끼리의 이어짐(ERD), 무엇이 무엇으로 만들어지는지(흐름), 표 목록. 누르면 칼럼과 앞뒤 표가 팝업으로 열린다.
// 구조는 열 때마다 DB 목록에서 읽는다. 여기에는 표 이름도 스키마 이름도 적지 않는다.
import {button, card, el, empty, page} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {layoutErd} from './erd-layout.js';
import {layoutFlow} from './flow-layout.js';
import {downstream, flowGraph, flowSteps, readFlow, upstream} from './flow-logic.js';
import {createPicture, svg} from './picture.js';

const DW_URL = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/schema-map';

async function readSchema(client, signal) {
  const {data} = await client.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('no session');
  const response = await fetch(DW_URL, {method:'POST', signal, cache:'no-store', headers:{Authorization:'Bearer ' + token}});
  if (!response.ok) throw new Error('schema-map ' + response.status);
  return response.json();
}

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
function erdView({tables, links}, onOpen) {
  const cell = box => {
    const node = el('button', null, 'schema-node');
    node.type = 'button';
    node.setAttribute('aria-label', box.id);
    node.append(el('span', box.table.schema, 'schema-node-place'), ...box.lines.map(line => el('span', line, 'schema-node-name')));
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
  return {
    key:'erd', label:'ERD',
    legend:() => [legendItem('외래 키', [lineClass(false), 'M1,6H33']), legendItem('칼럼 이름', [lineClass(true), 'M1,6H33'])],
    plan(width) {
      const plan = layoutErd(tables, links, width);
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
  let last = {}; // 탭을 오갈 때 같은 폭이면 다시 계산하지 않는다.
  return {
    key:'flow', label:'흐름',
    legend:() => [legendItem('재료에서 결과로', ['schema-line', 'M1,6H28'], ['schema-arrow', 'M26,2L33,6L26,10Z'])],
    plan(width) {
      if (last.width !== width) last = {width, plan:layoutFlow(graph, tables, width)};
      const {plan} = last;
      const cells = plan.boxes.flatMap(box => box.cells.map(cell => {
        const node = el('button', null, 'schema-node schema-node-flow' + (cell.table ? '' : ' schema-node-outside'));
        node.type = 'button';
        node.setAttribute('aria-label', cell.id);
        if (cell.table) node.append(el('span', cell.table.schema, 'schema-node-place'));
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

function tableList({tables, onOpen}) {
  const element = card('표', {className:'schema-list'});
  for (const schema of new Set(tables.map(table => table.schema))) {
    const section = el('section');
    const list = el('ul');
    section.append(el('h3', schema), list);
    for (const table of tables.filter(table => table.schema === schema)) {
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
    element.append(section);
  }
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
  section.append(el('h3', '이어진 표'), list);
  return section;
}

function details(box, {links}, flow, table, onOpen) {
  box.heading.textContent = table.id;
  if (table.view) box.heading.append(' ', el('span', '뷰', 'ui-tag'));
  const near = links.filter(link => link.from === table.id || link.to === table.id);
  const steps = flowSteps(flow, table.id);
  const section = el('section', null, 'schema-columns');
  const list = el('ul');
  const foreign = new Set(near.filter(link => !link.rule && link.from === table.id).flatMap(link => link.fromColumns));
  for (const column of table.columns) {
    const item = el('li');
    const name = el('span', null, 'schema-column-name');
    name.append(el('span', column.name));
    if (table.key.includes(column.name)) name.append(el('span', 'PK', 'ui-tag'));
    if (foreign.has(column.name)) name.append(el('span', 'FK', 'ui-tag'));
    item.append(name, el('span', typeText(column.type), 'schema-column-type'));
    if (column.note) item.append(el('span', column.note, 'schema-column-note'));
    list.append(item);
  }
  section.append(el('h3', '칼럼'), list);
  box.body.replaceChildren(...[
    table.note && el('p', table.note, 'schema-note'),
    steps.length && flowSection(steps, flow.isTable, onOpen),
    near.length && nearSection(near, table, onOpen),
    section,
  ].filter(Boolean));
}

export function mountSchema({client, label}) {
  const element = page({className:'schema-page'});
  element.append(el('h1', label, 'quota-sr-only'));
  const body = el('div');
  element.append(body);
  const notice = createNotice(element);
  const request = new AbortController();
  const box = popup({wide:true, className:'schema-popup'});
  let picture = null;

  async function load() {
    body.replaceChildren();
    notice.busy('불러오는 중…');
    let data;
    try {
      data = await readSchema(client, AbortSignal.any([request.signal, AbortSignal.timeout(15000)]));
    } catch {
      if (request.signal.aborted) return;
      notice.bad('DB 구조를 불러오지 못했어요. 다시 읽기를 눌러 주세요.');
      const retry = card();
      retry.append(button('다시 읽기', {small:true, onClick:load}));
      body.replaceChildren(retry);
      return;
    }
    if (request.signal.aborted) return;
    notice.clear();
    const {tables, links} = data, flow = readFlow(tables, data.flows ?? []);
    // DB 바깥의 원천은 칼럼이 없어 팝업 없이 그림에서만 고른다.
    const open = id => {
      picture?.pick(id);
      const table = tables.find(table => table.id === id);
      if (!table) return;
      details(box, data, flow, table, open);
      box.open();
    };
    if (!tables.length) {
      const none = card();
      none.append(empty('표가 없어요.'));
      body.replaceChildren(none);
      return;
    }
    const views = [links.length && erdView(data, open), flow.drawn.length && flowView(data, flow, open)].filter(Boolean);
    picture = views.length ? createPicture(views) : null;
    body.replaceChildren(...[picture?.element, tableList({tables, onOpen:open})].filter(Boolean));
  }
  void load();
  return {element, dispose() { request.abort(); picture?.dispose(); box.close(); box.element.remove(); }};
}
