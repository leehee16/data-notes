// ERD와 흐름을 번갈아 보이는 그림 카드. 두 그림은 고른 표를 같이 쓴다.
//   views: [{key, label, legend, plan(width) → {width, height, compact, rows, frames, wires:[{data, paths:[[class, d]]}], cells:[{id, node, x, y, w, h}]}, around(id) → {names, wire(data)}}]
import {chips, el} from '../../design/ui.js';

const svgNS = 'http://www.w3.org/2000/svg';
export function svg(tag, attributes) {
  const node = document.createElementNS(svgNS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

// key: 처음 보일 그림. onView(key): 그림을 바꿨을 때
export function createPicture(views, {key, onView} = {}) {
  const element = el('section', null, 'ui-card schema-picture');
  element.setAttribute('aria-label', '표끼리의 이어짐');
  const top = el('div', null, 'ui-card-tabs');
  const canvas = el('div', null, 'schema-canvas');
  let view = views.find(view => view.key === key) ?? views[0], picked = null, found = false, width = 0, cells = new Map(), wires = [];
  const tabs = chips(views.map(({key, label}) => ({value:key, label})), {tabs:true, label:'그림', selected:view.key, onChange(key) { view = views.find(view => view.key === key); legend(); draw(); onView?.(key); }});
  const right = el('div', null, 'schema-legend');
  top.append(tabs.element, right);
  element.append(top, canvas);
  const legend = () => right.replaceChildren(...view.legend());
  legend();

  // 고르거나 마우스를 올린 표와 이어진 것만 또렷하게 남긴다.
  function show(id = picked) {
    const near = id === null ? null : view.around(id);
    const on = Boolean(near) && [...cells.keys()].some(name => near.names.has(name));
    canvas.toggleAttribute('data-picked', on);
    for (const {data, nodes} of wires) { const mine = on && near.wire(data); for (const node of nodes) node.toggleAttribute('data-near', mine); }
    for (const [name, node] of cells) {
      node.toggleAttribute('data-near', on && near.names.has(name));
      node.toggleAttribute('data-chosen', on && name === id);
    }
  }

  function draw() {
    if (!width) return;
    const plan = view.plan(width);
    const focused = [...cells].find(([, node]) => node === document.activeElement)?.[0];
    const board = el('div', null, 'schema-board');
    board.dataset.view = view.key;
    board.style.width = plan.width + 'px';
    board.style.height = plan.height + 'px';
    board.toggleAttribute('data-compact', plan.compact);
    board.toggleAttribute('data-rows', Boolean(plan.rows));
    const place = (node, {x, y, w, h}) => { node.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`; return node; };
    const lines = svg('svg', {class:'schema-wires', width:plan.width, height:plan.height, 'aria-hidden':'true'});
    wires = plan.wires.map(({data, paths}) => {
      const nodes = paths.filter(([, d]) => d).map(([name, d]) => svg('path', {class:name, d}));
      lines.append(...nodes);
      return {data, nodes};
    });
    board.append(...(plan.frames ?? []).map(frame => place(el('div', null, 'schema-frame'), frame)), lines);
    cells = new Map(plan.cells.map(cell => {
      const {id, node} = cell;
      place(node, cell);
      node.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') show(id); });
      node.addEventListener('pointerleave', () => show());
      board.append(node);
      return [id, node];
    }));
    canvas.replaceChildren(board);
    show();
    if (focused) cells.get(focused)?.focus({preventScroll:true});
    if (found) reveal();
  }

  // 다른 스키마에서 넘어왔을 때, 그 표가 보이는 곳까지 화면을 옮긴다.
  function reveal() { found = !cells.size; cells.get(picked)?.scrollIntoView({block:'center', inline:'nearest'}); }
  function pick(id, {find = false} = {}) { picked = id; show(); if (find) reveal(); }
  canvas.addEventListener('click', event => { if (!event.target.closest('.schema-node')) pick(null); });
  const observer = new ResizeObserver(() => {
    const now = canvas.clientWidth;
    if (!now || now === width) return;
    width = now;
    draw();
  });
  observer.observe(canvas);
  return {element, pick, dispose() { observer.disconnect(); }};
}
