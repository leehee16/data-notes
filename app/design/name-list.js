// 이름 목록을 관리하는 창(클립보드의 분류, 글과 프로덕트의 카테고리, 글의 태그): 만들기, 이름 바꾸기(이름을 눌러 고침), 순서(손잡이를 끌거나 ↑↓), 합치기, 지우기.
import { button, chips, el, empty, iconButton, searchBox } from './ui.js';
import { ask, popup } from './popup.js';
// 받침이 있으면 앞의 것, 없으면 뒤의 것을 붙인다
const withTail = (word, closed, open) => word + ((word.charCodeAt(word.length - 1) - 0xAC00) % 28 ? closed : open);

const gripIcon = 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01';

// lists: 창에서 고칠 목록들. 둘 이상이면 탭으로 나눈다. 목록 하나는
// value · label: 탭의 값과 이름. word: 이름의 종류. items(): 지금 목록 [{id, name, count}] — count가 있으면 unit(편, 개)을 붙여 보이고, note가 있으면 그 글을 보인다. 아직 못 읽었으면 null.
// read(다시 그리기): 창이나 탭을 열 때 목록을 새로 읽는다(없어도 된다). reload(): 저장한 뒤 목록을 다시 읽는다.
// add(이름) · rename(id, 이름) · order([id]) · remove(id) · merge(id, 받을 id): 저장할 요청을 돌려준다. add, order, remove가 없으면 만들기, 손잡이, 지우기가 보이지 않는다. merge가 있으면 있는 이름으로 고칠 때 합칠지 묻는다. same(이름, 이름): 같은 이름으로 볼지(없으면 글자가 똑같을 때만)
// askRemove(항목) · askMerge(항목, 받을 항목): 지우거나 합치기 전에 물을 말
// extra(id): 줄마다 붙는 추가 동작 {element, sync(항목)} (예: 태그의 엔티티 연결). 없으면 붙지 않는다
// rename이 없으면 이름은 보기만 한다. locked(항목): 지울 수 없는 줄에 지우기 대신 보일 말, 지울 수 있으면 ''
// source: 목록 위에 적는 원천 표의 위치. search: 이름 찾기 칸을 둔다. find(글자): 찾은 항목(없으면 지금 목록에서 이름으로 거른다)
// head(): 목록 위에 두는 것(갈래 길). 없으면 null
// inline: 창이 아니라 화면 안에 둔다(분류 편집기). 되묻기는 작은 창으로 한다
export function nameList({title, notice, lists, inline = false}) {
  let now = lists[0];
  const list = el('ul', null, 'name-list');
  const none = empty('');
  const input = el('input', null, 'control');
  const add = button('추가', {primary:true, submit:true});
  const line = el('div', null, 'name-list-add');
  line.append(input, add);
  let added = '', closed;
  const box = inline ? panel() : popup({title, changed:() => Boolean(input.value.trim()), onSubmit:create, onClose() {
    notice.clear('bad');
    closed?.(added);
  }});
  const tabs = lists.length > 1 ? chips(lists, {label:title, tabs:true, onChange:value => show(value)}) : null;
  if (tabs) {
    tabs.element.classList.add('name-list-tabs');
    box.body.append(tabs.element);
  }
  const search = searchBox(title), source = el('p', null, 'name-list-source'), headSlot = el('div', null, 'name-list-head');
  search.addEventListener('input', () => draw());
  search.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
  box.body.append(source, line, search, headSlot, list, none);

  const entries = new Map(lists.map(one => [one, new Map()])); // 목록마다 id → 줄. 다시 그려도 쓰던 이름칸과 초점이 남게 줄을 다시 쓴다.
  let queue = Promise.resolve();

  // 저장은 온 순서대로 하나씩. 바뀐 결과는 목록에 바로 보이므로 실패만 알린다.
  function save(from, query) {
    const result = queue.then(async () => {
      notice.clear('bad');
      let saved = false;
      try {
        const {data, error} = await query().abortSignal(AbortSignal.timeout(10000));
        if (error) throw error;
        if (Array.isArray(data) && !data.length) throw new Error('nothing changed');
        saved = true;
      } catch (error) {
        notice.bad(error?.code === '23505' ? `이미 있는 ${withTail(from.word, '이에요', '예요')}.` : '저장하지 못했어요. 다시 해 주세요.');
      }
      await from.reload().catch(() => {});
      draw();
      return saved;
    });
    queue = result.catch(() => {});
    return result;
  }
  const idsInList = () => [...list.children].map(entry => entry.dataset.id);
  function saveOrder() {
    const ids = idsInList();
    if (ids.join() !== now.items().map(item => item.id).join()) { const from = now; void save(from, () => from.order(ids)); }
  }

  function createEntry(from, id) {
    const element = el('li');
    element.dataset.id = id;
    const grip = iconButton('순서 바꾸기', gripIcon, {className:'name-list-grip'});
    const name = el('input', null, 'name-list-name');
    if (from.maxLength) name.maxLength = from.maxLength;
    name.readOnly = !from.rename;
    const total = el('span', null, 'name-list-count');
    const remove = iconButton('지우기', 'trash', {className:'ui-row-action', onClick:async () => {
      // 지우면 되살릴 수 없으므로 창의 버튼 줄에서 먼저 묻는다.
      if (await box.ask(from.askRemove(item), '지우기')) void save(from, () => from.remove(id));
    }});
    const extra = from.extra?.(id);
    const lock = el('span', null, 'name-list-lock');
    let item = {}, current = '';
    element.append(...from.order ? [grip] : [], name, total, ...extra ? [extra.element] : [], ...from.locked ? [lock] : [], ...from.remove ? [remove] : []);

    const commit = async () => {
      const next = name.value.trim();
      if (!from.rename || !next || next === current) { name.value = current; return; }
      name.value = next;
      const other = from.merge && from.items().find(one => one.id !== id && (from.same ? from.same(one.name, next) : one.name === next));
      if (other) {
        if (!await box.ask(from.askMerge(item, other), '합치기') || !await save(from, () => from.merge(id, other.id))) name.value = current;
        return;
      }
      if (!await save(from, () => from.rename(id, next))) name.value = current;
    };
    name.addEventListener('blur', commit);
    name.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'Enter') { event.preventDefault(); name.blur(); }
      // 고치던 이름만 되돌리고 창은 닫지 않는다.
      if (event.key === 'Escape' && name.value !== current) { event.preventDefault(); name.value = current; }
    });

    grip.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      grip.focus();
      grip.setPointerCapture(event.pointerId);
      element.dataset.dragging = '';
    });
    grip.addEventListener('pointermove', event => {
      if (!grip.hasPointerCapture(event.pointerId)) return;
      const before = element.previousElementSibling, after = element.nextElementSibling;
      const middle = node => { const box = node.getBoundingClientRect(); return box.top + box.height / 2; };
      // 손잡이를 쥔 줄이 아니라 옆 줄을 옮긴다(쥔 줄을 떼었다 붙이면 끌기가 끊긴다).
      if (before && event.clientY < middle(before)) element.after(before);
      else if (after && event.clientY > middle(after)) element.before(after);
    });
    const drop = () => {
      if (!('dragging' in element.dataset)) return;
      delete element.dataset.dragging;
      saveOrder();
    };
    grip.addEventListener('lostpointercapture', drop);
    grip.addEventListener('keydown', event => {
      const up = event.key === 'ArrowUp';
      if (!up && event.key !== 'ArrowDown') return;
      event.preventDefault();
      const other = up ? element.previousElementSibling : element.nextElementSibling;
      if (!other) return;
      if (up) element.after(other); else element.before(other);
      saveOrder();
    });
    return {element, sync(next) {
      item = next;
      // 고치는 중인 이름은 건드리지 않는다.
      if (name.value === current) name.value = next.name;
      current = next.name;
      total.textContent = next.note ?? (next.count === undefined ? '' : next.count.toLocaleString('ko-KR') + from.unit);
      extra?.sync(next);
      lock.textContent = from.locked?.(next) ?? '';
      lock.hidden = !lock.textContent;
      remove.hidden = !lock.hidden;
      name.setAttribute('aria-label', next.name + ' 이름');
      grip.setAttribute('aria-label', next.name + ' 순서 바꾸기');
      remove.setAttribute('aria-label', next.name + ' 지우기');
    }};
  }

  // 찾는 글자가 있으면 그 이름이 든 것만. 빈칸과 대소문자는 가리지 않는다
  const plain = text => text.replace(/\s/g, '').toLowerCase();
  function draw() {
    const from = now, term = from.search ? plain(search.value) : '', read = from.items(), made = entries.get(from);
    const items = !read ? [] : !term ? read : from.find?.(term) ?? read.filter(item => plain(item.name).includes(term));
    source.hidden = !from.source;
    source.textContent = from.source ? `원천 테이블: ${from.source}` + (from.total && read ? ` · ${from.total()}` : '') : '';
    search.hidden = !from.search;
    headSlot.replaceChildren(...[from.head?.()].filter(Boolean));
    const rows = items.map(item => {
      let entry = made.get(item.id);
      if (!entry) made.set(item.id, entry = createEntry(from, item.id));
      entry.sync(item);
      // 거른 목록에서는 순서를 바꾸지 않는다
      const grip = entry.element.querySelector('.name-list-grip');
      if (grip) grip.hidden = Boolean(term);
      return entry.element;
    });
    for (const id of made.keys()) if (!items.some(item => item.id === id)) made.delete(id);
    none.textContent = !read ? '불러오는 중…' : term ? '찾은 이름이 없어요.' : `아직 ${withTail(from.word, '이', '가')} 없어요.`;
    none.hidden = read ? items.length > 0 : !inline || failed;
    // 끄는 중이면 순서는 놓은 뒤에 맞춘다.
    if (list.querySelector('[data-dragging]')) return;
    if (rows.length !== list.children.length || rows.some((row, i) => list.children[i] !== row)) {
      const focused = document.activeElement;
      list.replaceChildren(...rows);
      if (list.contains(focused)) focused.focus();
    }
  }

  // 탭을 바꾼다. 있는 목록을 먼저 보이고 새로 읽은 것으로 바꾼다
  let failed = false;
  function show(value) {
    failed = false;
    search.value = '';
    now = lists.find(one => one.value === value) ?? lists[0];
    search.placeholder = (now.label ?? now.word) + ' 검색';
    search.setAttribute('aria-label', search.placeholder);
    tabs?.set(now.value);
    line.hidden = !now.add;
    input.value = '';
    if (now.maxLength) input.maxLength = now.maxLength;
    input.placeholder = `새 ${now.word} 이름`;
    input.setAttribute('aria-label', input.placeholder);
    box.body.scrollTop = 0;
    draw();
    void now.read?.(draw).then(draw, () => {
      failed = true;
      notice.bad(inline ? '목록을 불러오지 못했어요. 탭을 다시 눌러 주세요.' : '목록을 불러오지 못했어요. 닫고 다시 열어 주세요.');
      draw();
    });
  }
  async function create() {
    const name = input.value.trim();
    if (!name || !now.add || add.disabled) return;
    add.disabled = true;
    if (await save(now, () => now.add(name))) { input.value = ''; added = name; }
    add.disabled = false;
    input.focus();
  }
  // 화면 안에 둘 때의 틀. 추가 칸의 Enter와 버튼은 폼이 받는다
  function panel() {
    const element = el('form', null, 'name-list-panel');
    element.addEventListener('submit', event => { event.preventDefault(); void create(); });
    return {element, body:element, ask, close() {}};
  }
  return {
    // show(값): 화면 안에 둘 때 탭을 연다
    show,
    element: box.element,
    close: box.close,
    draw,
    // value: 열 탭. onClosed(이름): 닫은 뒤에 부른다. 마지막으로 만든 이름, 없으면 ''
    open(value, onClosed) {
      closed = onClosed;
      added = '';
      show(value);
      box.open(now.add ? input : undefined);
    },
  };
}
