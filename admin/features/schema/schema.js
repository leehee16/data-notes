// DB 구조: 표끼리의 이어짐(ERD)과 표 목록. 누르면 칼럼과 이어진 표가 팝업으로 열린다.
// 구조는 열 때마다 DB 목록에서 읽는다. 여기에는 표 이름도 스키마 이름도 적지 않는다.
import {button, card, el, empty, page} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {layoutErd} from './erd-layout.js';

const DW_URL = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/schema-map';
const svgNS = 'http://www.w3.org/2000/svg';

async function readSchema(client, signal) {
  const {data} = await client.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('no session');
  const response = await fetch(DW_URL, {method:'POST', signal, cache:'no-store', headers:{Authorization:'Bearer ' + token}});
  if (!response.ok) throw new Error('schema-map ' + response.status);
  return response.json();
}

function svg(tag, attributes) {
  const node = document.createElementNS(svgNS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}
const lineClass = rule => 'schema-line' + (rule ? ' schema-line-rule' : '');

// 이어짐의 줄 모양: 외래 키는 이은 선, 칼럼 이름은 끊은 선. d를 주면 끝 모양도 그린다.
function lineSample(rule, d = '') {
  const picture = svg('svg', {class:'schema-sample', viewBox:'0 0 34 12', 'aria-hidden':'true'});
  picture.append(svg('path', {class:lineClass(rule), d:'M1,6H33'}));
  if (d) picture.append(svg('path', {class:'schema-end', d}));
  return picture;
}
function legend() {
  const list = el('ul', null, 'schema-legend');
  for (const [rule, text] of [[false, '외래 키'], [true, '칼럼 이름']]) {
    const item = el('li');
    item.append(lineSample(rule), text);
    list.append(item);
  }
  return list;
}

function createErd({tables, links, onOpen}) {
  const element = card('ERD', {className:'schema-erd'});
  const head = el('div', null, 'schema-erd-head');
  head.append(element.querySelector('h2'), legend());
  const canvas = el('div', null, 'schema-canvas');
  element.append(head, canvas);
  const marks = new Map(), lines = [];
  let picked = null, width = 0;

  // 고르거나 마우스를 올린 표와 바로 이어진 표·선만 또렷하게 남긴다.
  function show(id = picked) {
    const on = marks.has(id);
    canvas.toggleAttribute('data-picked', on);
    const near = new Set([id]);
    for (const {link, nodes} of lines) {
      const mine = on && (link.from === id || link.to === id);
      if (mine) near.add(link.from).add(link.to);
      for (const node of nodes) node.toggleAttribute('data-near', mine);
    }
    for (const [key, node] of marks) {
      node.toggleAttribute('data-near', on && near.has(key));
      node.toggleAttribute('data-chosen', on && key === id);
    }
  }

  function draw() {
    const plan = layoutErd(tables, links, width);
    const focused = [...marks].find(([, node]) => node === document.activeElement)?.[0];
    const board = el('div', null, 'schema-board');
    board.style.width = plan.width + 'px';
    board.style.height = plan.height + 'px';
    board.toggleAttribute('data-compact', plan.compact);
    const wires = svg('svg', {class:'schema-wires', width:plan.width, height:plan.height, 'aria-hidden':'true'});
    board.append(wires);
    marks.clear();
    lines.length = 0;
    for (const {link, d, ends} of plan.edges) {
      const nodes = [svg('path', {class:lineClass(link.rule), d}), ...(ends ? [svg('path', {class:'schema-end', d:ends})] : [])];
      wires.append(...nodes);
      lines.push({link, nodes});
    }
    for (const box of plan.nodes) {
      const node = el('button', null, 'schema-node');
      node.type = 'button';
      node.setAttribute('aria-label', box.id);
      node.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px`;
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
      node.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') show(box.id); });
      node.addEventListener('pointerleave', () => show());
      node.addEventListener('click', () => onOpen(box.id));
      marks.set(box.id, node);
      board.append(node);
    }
    canvas.replaceChildren(board);
    show();
    if (focused) marks.get(focused)?.focus({preventScroll:true});
  }

  canvas.addEventListener('click', event => { if (!event.target.closest('.schema-node')) { picked = null; show(); } });
  const observer = new ResizeObserver(() => {
    const now = canvas.clientWidth;
    if (!now || now === width) return;
    width = now;
    draw();
  });
  observer.observe(canvas);
  return {element, pick(id) { picked = id; show(); }, dispose() { observer.disconnect(); }};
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

function details(box, {tables, links}, table, onOpen) {
  box.heading.textContent = table.id;
  if (table.view) box.heading.append(' ', el('span', '뷰', 'ui-tag'));
  const parts = [];
  if (table.note) parts.push(el('p', table.note, 'schema-note'));
  const near = links.filter(link => link.from === table.id || link.to === table.id);
  if (near.length) {
    const section = el('section', null, 'schema-near');
    const list = el('ul');
    for (const link of near) {
      const points = link.from === table.id;
      const [mine, theirs] = points ? [link.fromColumns, link.toColumns] : [link.toColumns, link.fromColumns];
      const other = points ? link.to : link.from;
      // 왼쪽 끝이 이 표, 오른쪽 끝이 이어진 표
      const one = x => `M${x},2v8`;
      const many = points ? 'M1,2L8,6L1,10' : 'M33,2L26,6L33,10';
      const sample = lineSample(link.rule, points ? (link.one ? one(5) : many) + one(29) : one(5) + (link.one ? one(29) : many));
      const row = el('button', null, 'schema-near-row');
      row.type = 'button';
      const words = el('span');
      words.append(el('span', other, 'schema-near-name'),
        el('span', mine.join() === theirs.join() ? mine.join(', ') : `${mine.join(', ')} → ${theirs.join(', ')}`, 'schema-near-columns'));
      row.append(sample, words);
      row.addEventListener('click', () => onOpen(other));
      const item = el('li');
      item.append(row);
      list.append(item);
    }
    section.append(el('h3', '이어진 표'), list);
    parts.push(section);
  }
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
  parts.push(section);
  box.body.replaceChildren(...parts);
}

export function mountSchema({client, label}) {
  const element = page({className:'schema-page'});
  element.append(el('h1', label, 'quota-sr-only'));
  const body = el('div');
  element.append(body);
  const notice = createNotice(element);
  const request = new AbortController();
  const box = popup({wide:true, className:'schema-popup'});
  let erd = null;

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
    const {tables, links} = data;
    const open = id => {
      const table = tables.find(table => table.id === id);
      if (!table) return;
      details(box, data, table, open);
      erd?.pick(id);
      box.open();
    };
    if (!tables.length) {
      const none = card();
      none.append(empty('표가 없어요.'));
      body.replaceChildren(none);
      return;
    }
    erd = links.length ? createErd({tables, links, onOpen:open}) : null;
    body.replaceChildren(...[erd?.element, tableList({tables, onOpen:open})].filter(Boolean));
  }
  void load();
  return {element, dispose() { request.abort(); erd?.dispose(); box.close(); box.element.remove(); }};
}
