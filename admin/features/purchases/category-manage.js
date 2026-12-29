// 카테고리 나무 화면: 갈래를 펼쳐 보고, 마디를 누르면 만들기(마지막 층이면 같은 층에, 아니면 아래에)와 프로덕트 옮기기.
// 창의 갈래 줄은 층마다 눌러 그 층의 창으로 간다. 직접 만든 것은 이름도 고친다(원본 purchase.custom_category).
// 만들기와 옮기기는 구매 화면의 창구(data-fill)로 한다.
import {button, el, empty, field, searchBox} from '../../design/ui.js';
import {isCustom, STEP} from './category-tree.js';
import {buildTree, sameName, treeRows} from './category-tree-model.js';

export function categoryManage({client, categories, call, data, view, open, press, leaveToSave, picker, slow, send, latest, remember, redraw, notice, stop}) {
  let custom = [];
  const opened = new Set();
  const search = searchBox('카테고리'), list = el('div', null, 'buy-tree');
  let typed = '', found = null, wait = null;
  search.maxLength = 40;
  const tree = () => buildTree({products:[...data().productById.values()], custom, categories});

  async function read() {
    const {data:rows, error} = await client.schema('purchase').from('custom_category').select('category,name,parent').abortSignal(AbortSignal.timeout(10000));
    if (error) throw error;
    custom = rows;
    // 빈 카테고리의 위 갈래 이름은 읽은 것에 없을 수 있다
    await Promise.all(rows.filter(row => !categories.text(row.category)).map(row => categories.find(call, row.name)));
  }
  async function load() {
    notice.busy('불러오는 중…');
    try { await read(); notice.clear('busy'); redraw(); }
    catch { if (!stop.aborted) { notice.clear('busy'); notice.bad('카테고리를 불러오지 못했어요. 목록으로 갔다가 다시 눌러 주세요.'); } }
  }

  const openNode = key => open({view:'node', key, typed:''});
  // 맨 위 갈래부터 자신까지. 층마다 눌러 그 층의 창을 연다
  function path(key) {
    const node = el('span', null, 'buy-crumbs'), keys = categories.above(key).reverse();
    keys.forEach((one, at) => {
      const step = press(null, 'buy-crumb', 'node ' + one, () => openNode(one));
      step.append(at === keys.length - 1 ? el('b', categories.text(one)) : categories.text(one));
      node.append(...at ? [STEP] : [], step);
    });
    return node;
  }
  // 이름 오른쪽 위의 층 번호(맨 위가 1). 마지막 층은 번호를 칠한다
  function level(key) {
    const depth = categories.above(key).length, last = categories.isLeaf(key);
    const node = el('sup', String(depth), 'buy-level');
    node.dataset.last = String(last);
    node.setAttribute('aria-label', `${depth}층${last ? ', 마지막 층' : ''}`);
    return node;
  }
  const many = count => count ? count.toLocaleString('ko-KR') : '';
  const tags = key => [level(key), ...isCustom(key) ? [el('span', '직접', 'buy-by')] : []];
  // 한 줄: 펼침 자리, 이름과 층 번호, 프로덕트 수
  function nodeRow(key, count, depth = 0, fold) {
    const row = el('div', null, 'buy-node');
    row.style.setProperty('--depth', depth);
    const name = press(null, 'buy-node-name', 'node ' + key, () => openNode(key));
    name.append(el('span', categories.text(key)), ...tags(key));
    row.append(fold ?? el('span'), name, el('small', many(count), 'buy-count'));
    return row;
  }
  function draw() {
    const built = tree();
    if (typed.trim()) {
      // 찾기는 표준 분류 전체에서. 아직 아무것도 담기지 않은 갈래 아래에도 만들 수 있다
      if (!found) return;
      list.replaceChildren(...found.map(key => {
        const row = el('div', null, 'buy-node'), name = el('div', null, 'buy-node-path');
        name.append(path(key), ...tags(key));
        row.append(el('span'), name, el('small', many(built.nodes.get(key)?.count), 'buy-count'));
        row.dataset.found = '';
        return row;
      }), ...found.length ? [] : [empty('카테고리가 없어요.')]);
      return;
    }
    list.replaceChildren(...treeRows(built, opened).map(({node, depth}) => {
      if (!node.children.length) return nodeRow(node.key, node.count, depth);
      const on = opened.has(node.key);
      // 아래가 하나뿐인 갈래는 이어서 같이 펼친다
      const unfold = () => {
        for (let at = node; at?.children.length; at = at.children.length === 1 ? built.nodes.get(at.children[0]) : null) opened.add(at.key);
      };
      const fold = press(on ? '▾' : '▸', 'buy-fold', 'fold ' + node.key, () => { if (on) opened.delete(node.key); else unfold(); redraw(); });
      fold.setAttribute('aria-expanded', String(on));
      fold.setAttribute('aria-label', categories.text(node.key) + ' 펼치기');
      return nodeRow(node.key, node.count, depth, fold);
    }));
  }
  search.addEventListener('input', () => {
    typed = search.value;
    found = null;
    clearTimeout(wait);
    const name = typed.trim();
    if (!name) { draw(); return; }
    wait = setTimeout(async () => {
      try {
        const keys = await categories.find(call, name);
        if (typed.trim() !== name) return;
        found = keys;
        draw();
      } catch { if (!stop.aborted) notice.bad('카테고리를 찾지 못했어요. 다시 검색해 주세요.'); }
    }, 200);
  });

  // 만든 뒤에는 만든 것의 목록을 다시 읽고, 위 갈래를 펼쳐 보인다
  async function make(parent, name) {
    for (const key of categories.above(parent)) opened.add(key);
    await slow(`${name}을(를) 만들었어요`, [() => ['add_category', {name, parent}]]);
    await read().catch(() => {});
    redraw();
  }
  // 직접 만든 것의 이름. 같은 갈래 바로 아래에 같은 이름이 있으면 고치지 않는다
  function rename(key, value) {
    const name = value.trim(), before = categories.text(key);
    if (!name || name === before) return;
    const parent = categories.above(key)[1], beside = tree().nodes.get(parent)?.children ?? [];
    if (beside.some(other => other !== key && sameName(categories.text(other), name))) { notice.bad('그 아래에 같은 이름의 카테고리가 이미 있어요.'); return; }
    const put = next => send(async () => {
      await categories.renameOwn(key, next);
      await read();
      return latest();
    }).then(redraw, () => {});
    put(name);
    remember({text:'이름을 바꿨어요', back() { put(before); }});
  }
  const checkRow = (product, on, onChange) => {
    const label = el('label', null, 'buy-check'), box = el('input');
    box.type = 'checkbox';
    box.checked = on;
    box.dataset.mark = 'check ' + product.id;
    box.addEventListener('change', () => onChange(box.checked));
    label.append(box, el('span', product.name));
    return label;
  };
  // 줄끼리는 사이를 두지 않는다
  const block = rows => { const node = el('div', null, 'buy-rows'); node.append(...rows); return node; };
  const heading = text => el('h3', text, 'buy-category-head');
  function nameInput() {
    const shown = view(), input = el('input', null, 'control buy-typing');
    input.maxLength = 40;
    input.value = shown.typed;
    input.placeholder = '새 카테고리 이름';
    input.dataset.mark = 'node-new';
    input.setAttribute('aria-label', '새 카테고리 이름');
    input.addEventListener('input', () => { shown.typed = input.value; shown.sync?.(); });
    input.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
    return input;
  }
  // 마디 창. 표준 분류의 원본 이름은 바꾸지 않는다
  function panel() {
    const shown = view(), key = shown.key, own = tree().nodes.get(key)?.own ?? [];
    const where = el('div', null, 'buy-node-where');
    where.append(path(key), level(key));
    const nodes = [where], foot = [];
    if (isCustom(key)) {
      const input = el('input', null, 'control buy-typing');
      input.maxLength = 40;
      input.value = categories.text(key);
      input.dataset.mark = 'node-name';
      nodes.push(field('이름', leaveToSave(input, () => rename(key, input.value))));
    }
    // 마지막 층 아래에는 층을 더하지 않고 옆에 만든다. 맨 위층의 마지막 층은 옆자리의 갈래가 없어 창구가 못 만든다
    const last = categories.isLeaf(key), parent = last ? categories.above(key)[1] : key;
    shown.sync = null;
    if (own.length) {
      nodes.push(heading(`담긴 프로덕트 ${many(own.length)}`), block(own.map(product => el('p', product.name, 'buy-row-name'))));
      foot.push(button('프로덕트 옮기기', {onClick:() => open({view:'move', key, typed:'', chosen:new Set()})}));
    }
    if (parent) {
      const add = button('만들기', {primary:true, onClick:() => { const name = shown.typed.trim(); if (name) void make(parent, name); }});
      shown.sync = () => { add.disabled = !shown.typed.trim(); };
      shown.sync();
      // 담긴 것이 많아도 만들 칸이 먼저 보인다
      nodes.splice(isCustom(key) ? 2 : 1, 0, heading(last ? '같은 층에 만들기' : '아래에 만들기'), nameInput());
      foot.push(add);
    }
    return {title:categories.text(key), nodes, foot};
  }
  // 옮길 프로덕트를 고른 뒤 마지막 층 하나를 누르면 옮긴다
  function movePanel() {
    const shown = view(), key = shown.key, own = tree().nodes.get(key)?.own ?? [];
    const nodes = [block(own.map(product => checkRow(product, shown.chosen.has(product.id), on => { if (on) shown.chosen.add(product.id); else shown.chosen.delete(product.id); redraw(); }))),
      heading('옮길 카테고리')];
    if (shown.chosen.size) nodes.push(...picker({
      now:() => null, near:() => categories.near(key).filter(categories.isLeaf), use:categories.isLeaf, leaf:true,
      pick:to => { if (to !== key) void slow(`${categories.text(to)}(으)로 옮겼어요`, [() => ['save', {answers:[...shown.chosen].map(id => ({product:id, category:to}))}]]); },
    }));
    else nodes.push(empty('옮길 프로덕트를 먼저 골라 주세요.'));
    return {title:'옮기기', nodes};
  }
  return {search, list, load, draw, panel, movePanel, leave() { clearTimeout(wait); }};
}
