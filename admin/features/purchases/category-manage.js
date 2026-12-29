// 카테고리 나무 화면: 갈래를 펼쳐 보고, 마디를 누르면 아래에 만들기(담긴 프로덕트가 있으면 나누기), 프로덕트 옮기기.
// 만들기와 옮기기는 구매 화면의 창구(data-fill)로 한다.
import {button, el, empty, searchBox} from '../../design/ui.js';
import {categoryLine} from './category-line.js';
import {isCustom} from './category-tree.js';
import {buildTree, sameName, treeRows} from './category-tree-model.js';

export function categoryManage({client, categories, call, data, view, open, press, picker, slow, redraw, notice, stop}) {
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

  const openNode = key => open({view:'node', key, typed:'', other:'', keep:null});
  // 이름 오른쪽 위의 층 번호(맨 위가 1). 마지막 층은 번호를 칠한다
  function level(key) {
    const depth = categories.above(key).length, last = categories.isLeaf(key);
    const node = el('sup', String(depth), 'buy-level');
    node.dataset.last = String(last);
    node.setAttribute('aria-label', `${depth}층${last ? ', 마지막 층' : ''}`);
    return node;
  }
  const many = count => count ? count.toLocaleString('ko-KR') : '';
  // 한 줄: 펼침 자리, 이름과 층 번호, 프로덕트 수
  function nodeRow(key, count, name, {depth = 0, fold} = {}) {
    const row = el('div', null, 'buy-node');
    row.style.setProperty('--depth', depth);
    const open_ = press(null, 'buy-node-name', 'node ' + key, () => openNode(key));
    open_.append(...name, level(key));
    if (isCustom(key)) open_.append(el('span', '직접', 'buy-by'));
    row.append(fold ?? el('span'), open_, el('small', many(count), 'buy-count'));
    return row;
  }
  function draw() {
    const built = tree();
    if (typed.trim()) {
      // 찾기는 표준 분류 전체에서. 아직 아무것도 담기지 않은 갈래 아래에도 만들 수 있다
      if (!found) return;
      list.replaceChildren(...found.map(key => {
        const row = nodeRow(key, built.nodes.get(key)?.count, [categoryLine(categories.trail(key))]);
        row.dataset.found = '';
        return row;
      }), ...found.length ? [] : [empty('카테고리가 없어요.')]);
      return;
    }
    list.replaceChildren(...treeRows(built, opened).map(({node, depth}) => {
      const name = [el('span', categories.text(node.key))];
      if (!node.children.length) return nodeRow(node.key, node.count, name, {depth});
      const on = opened.has(node.key);
      // 아래가 하나뿐인 갈래는 이어서 같이 펼친다
      const unfold = () => {
        for (let at = node; at?.children.length; at = at.children.length === 1 ? built.nodes.get(at.children[0]) : null) opened.add(at.key);
      };
      const fold = press(on ? '▾' : '▸', 'buy-fold', 'fold ' + node.key, () => { if (on) opened.delete(node.key); else unfold(); redraw(); });
      fold.setAttribute('aria-expanded', String(on));
      fold.setAttribute('aria-label', categories.text(node.key) + ' 펼치기');
      return nodeRow(node.key, node.count, name, {depth, fold});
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
  async function make(parent, name, other, moving) {
    let first = null, second = null;
    const steps = [() => ['add_category', {name, parent}]];
    if (moving.length) steps.push(
      (state, made) => { categories.take(made.categories); first = made.category; return ['add_category', {name:other, parent}]; },
      (state, made) => { categories.take(made.categories); second = made.category; return ['save', {answers:moving.map(id => ({product:id, category:second}))}]; },
    );
    for (const key of categories.above(parent)) opened.add(key);
    await slow(moving.length ? '둘로 나눴어요' : `${name}을(를) 만들었어요`, steps);
    await read().catch(() => {});
    redraw();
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
  const block = (rows, className = 'buy-rows') => { const node = el('div', null, className); node.append(...rows); return node; };
  const productRows = own => own.map(product => el('p', product.name, 'buy-row-name'));
  const heading = text => el('h3', text, 'buy-category-head');
  function nameInput(label, key, mark) {
    const shown = view(), input = el('input', null, 'control buy-typing');
    input.maxLength = 40;
    input.value = shown[key];
    input.placeholder = label;
    input.dataset.mark = mark;
    input.setAttribute('aria-label', label);
    input.addEventListener('input', () => { shown[key] = input.value; shown.sync?.(); });
    input.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
    return input;
  }
  // 마디 창. 이름은 여기서 바꾸지 않는다: 표준 분류의 원본은 그대로 둔다
  function panel() {
    const shown = view(), key = shown.key, own = tree().nodes.get(key)?.own ?? [];
    const where = el('div', null, 'buy-node-where');
    where.append(categoryLine(categories.trail(key)), level(key));
    const nodes = [where], foot = [];
    if (own.length) foot.push(button('프로덕트 옮기기', {onClick:() => open({view:'move', key, typed:'', chosen:new Set()})}));
    const holding = () => [heading(`담긴 프로덕트 ${many(own.length)}`), block(productRows(own))];
    shown.sync = null;
    // 직접 만든 것 아래에는 창구가 아직 만들지 못한다
    if (isCustom(key)) {
      if (own.length) nodes.push(...holding());
      return {title:categories.text(key), nodes, foot};
    }
    const split = own.length > 0 && categories.isLeaf(key);
    shown.keep ??= new Set(own.map(product => product.id)); // 새 카테고리로 가는 것
    const add = button(split ? '나누기' : '만들기', {primary:true, onClick:() => {
      const name = shown.typed.trim(), other = shown.other.trim(), moving = split ? own.filter(product => !shown.keep.has(product.id)).map(product => product.id) : [];
      if (!name || (moving.length && !other)) return;
      if (moving.length && sameName(name, other)) { notice.bad('두 이름이 같아요. 하나를 고쳐 주세요.'); return; }
      void make(key, name, other, moving);
    }});
    nodes.push(heading('아래에 만들기'), nameInput('새 카테고리 이름', 'typed', 'node-new'));
    // 이름을 치기 전에는 담긴 것을 보이고, 치면 새 카테고리로 옮길 것을 고른다
    const before = block(own.length ? holding() : [], 'buy-part'), picking = block([], 'buy-part'), rest = block([], 'buy-part');
    if (split) {
      picking.append(heading('새 카테고리로 옮길 프로덕트'), block(own.map(product => checkRow(product, shown.keep.has(product.id), on => { if (on) shown.keep.add(product.id); else shown.keep.delete(product.id); shown.sync(); }))));
      rest.append(heading('남는 프로덕트의 카테고리'), nameInput('남는 것의 카테고리 이름', 'other', 'node-other'));
    }
    nodes.push(before, rest, picking);
    shown.sync = () => {
      const named = Boolean(shown.typed.trim()), left = split && named && own.some(product => !shown.keep.has(product.id));
      before.hidden = split && named;
      picking.hidden = rest.hidden = !split || !named;
      const other = rest.querySelector('input');
      if (other) other.disabled = !left; // 누를 때 목록이 밀리지 않게 자리는 두고, 남는 것이 생기면 연다
      add.disabled = !named || (left && !shown.other.trim());
    };
    shown.sync();
    foot.push(add);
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
