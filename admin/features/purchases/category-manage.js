// 카테고리 나무 화면: 갈래를 펼쳐 보고, 마디를 누르면 이름 고치기, 아래에 만들기(담긴 프로덕트가 있으면 나누기), 프로덕트 옮기기.
// 만들기와 옮기기는 구매 화면의 창구(data-fill)로, 이름은 표 purchase.product_categories에 적는다.
import {button, el, empty, field, searchBox} from '../../design/ui.js';
import {categoryLine} from './category-line.js';
import {isCustom} from './category-tree.js';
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

  const openNode = key => open({view:'node', key, typed:'', other:'', keep:null});
  function nodeRow(key, many, depth, toggle) {
    const row = el('div', null, 'buy-node');
    row.style.setProperty('--depth', depth);
    const fold = toggle ?? el('span', null, 'buy-fold');
    const name = press(null, 'buy-node-name', 'node ' + key, () => openNode(key));
    name.append(toggle === undefined && depth === null ? categoryLine(categories.trail(key)) : el('span', categories.text(key)));
    if (isCustom(key)) name.append(el('span', '직접', 'buy-by'));
    row.append(fold, name, el('small', many ? many.toLocaleString('ko-KR') : ''));
    return row;
  }
  function draw() {
    const built = tree();
    if (typed.trim()) {
      // 찾기는 표준 분류 전체에서. 아직 아무것도 담기지 않은 갈래 아래에도 만들 수 있다
      if (!found) return;
      list.replaceChildren(...found.map(key => {
        const row = el('div', null, 'buy-node');
        const name = press(null, 'buy-node-name', 'node ' + key, () => openNode(key));
        name.append(categoryLine(categories.trail(key)));
        row.append(name, el('small', built.nodes.get(key)?.count ? built.nodes.get(key).count.toLocaleString('ko-KR') : ''));
        row.dataset.found = '';
        return row;
      }), ...found.length ? [] : [empty('카테고리가 없어요.')]);
      return;
    }
    list.replaceChildren(...treeRows(built, opened).map(({node, depth}) => {
      if (!node.children.length) return nodeRow(node.key, node.count, depth);
      const on = opened.has(node.key);
      const fold = press(on ? '▾' : '▸', 'buy-fold', 'fold ' + node.key, () => { if (on) opened.delete(node.key); else opened.add(node.key); redraw(); });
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

  function rename(key, value) {
    const name = value.trim(), before = categories.text(key);
    if (!name || name === before) return;
    const put = next => send(async () => {
      const {error} = await categories.names.rename(key, next);
      if (error) throw error;
      await categories.read();
      return latest();
    }).then(redraw, () => {});
    put(name);
    remember({text:'이름을 바꿨어요', back() { put(before); }});
  }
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
  // 마디 창
  function panel() {
    const shown = view(), key = shown.key, built = tree(), node = built.nodes.get(key), own = node?.own ?? [];
    const rename_ = el('input', null, 'control buy-typing');
    rename_.maxLength = 40;
    rename_.value = categories.text(key);
    rename_.dataset.mark = 'node-name';
    const nodes = [categoryLine(categories.trail(key)), field('이름', leaveToSave(rename_, () => rename(key, rename_.value)))];
    // 직접 만든 것 아래에는 창구가 아직 만들지 못한다
    if (!isCustom(key)) {
      const split = own.length > 0 && categories.isLeaf(key);
      shown.keep ??= new Set(own.map(product => product.id)); // 새 카테고리로 가는 것
      const add = button(split ? '나누기' : '만들기', {onClick:() => {
        const name = shown.typed.trim(), other = shown.other.trim(), moving = split ? own.filter(product => !shown.keep.has(product.id)).map(product => product.id) : [];
        if (!name || (moving.length && !other)) return;
        if (moving.length && sameName(name, other)) { notice.bad('두 이름이 같아요. 하나를 고쳐 주세요.'); return; }
        void make(key, name, other, moving);
      }});
      const rest = el('div', null, 'buy-rest-name');
      shown.sync = () => {
        const left = split && own.some(product => !shown.keep.has(product.id));
        rest.hidden = !left;
        add.disabled = !shown.typed.trim() || (left && !shown.other.trim());
      };
      nodes.push(el('h3', '아래에 만들기', 'buy-category-head'), nameInput('새 카테고리 이름', 'typed', 'node-new'));
      if (split) {
        nodes.push(el('h3', '새 카테고리로 옮길 프로덕트', 'buy-category-head'),
          ...own.map(product => checkRow(product, shown.keep.has(product.id), on => { if (on) shown.keep.add(product.id); else shown.keep.delete(product.id); shown.sync(); })));
        rest.append(el('h3', '남은 프로덕트의 카테고리', 'buy-category-head'), nameInput('남은 것의 카테고리 이름', 'other', 'node-other'));
        nodes.push(rest);
      }
      nodes.push(add);
      shown.sync();
    } else shown.sync = null;
    // 나누기의 체크 칸이 이미 목록이라 두 번 보이지 않는다
    if (own.length && (isCustom(key) || !categories.isLeaf(key))) nodes.push(el('h3', `담긴 프로덕트 ${own.length.toLocaleString('ko-KR')}`, 'buy-category-head'),
      ...own.map(product => el('p', product.name, 'buy-ordered')));
    if (own.length) nodes.push(button('프로덕트 옮기기', {onClick:() => open({view:'move', key, typed:'', chosen:new Set()})}));
    return {title:categories.text(key), nodes};
  }
  // 옮길 프로덕트를 고른 뒤 마지막 층 하나를 누르면 옮긴다
  function movePanel() {
    const shown = view(), key = shown.key, own = tree().nodes.get(key)?.own ?? [];
    const nodes = [...own.map(product => checkRow(product, shown.chosen.has(product.id), on => { if (on) shown.chosen.add(product.id); else shown.chosen.delete(product.id); redraw(); })),
      el('h3', '옮길 카테고리', 'buy-category-head')];
    if (shown.chosen.size) nodes.push(...picker({
      now:() => null, near:() => categories.near(key).filter(categories.isLeaf), use:categories.isLeaf, leaf:true,
      pick:to => { if (to !== key) void slow(`${categories.text(to)}(으)로 옮겼어요`, [() => ['save', {answers:[...shown.chosen].map(id => ({product:id, category:to}))}]]); },
    }));
    else nodes.push(empty('옮길 프로덕트를 먼저 골라 주세요.'));
    return {title:'옮기기', nodes};
  }
  return {search, list, load, draw, panel, movePanel, leave() { clearTimeout(wait); }};
}
