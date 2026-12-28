// 이름 목록을 관리하는 창(클립보드의 분류, 글의 카테고리): 만들기, 이름 바꾸기(이름을 눌러 고침), 순서(손잡이를 끌거나 ↑↓), 합치기, 지우기.
import { button, el, empty, iconButton } from './ui.js';
import { popup } from './popup.js';

const gripIcon = 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01';

// word: 이름의 종류(받침 없는 말). items(): 지금 목록 [{id, name, count}] — count가 있으면 몇 편인지 보인다. reload(): 저장한 뒤 목록을 다시 읽는다.
// add(이름) · rename(id, 이름) · order([id]) · remove(id) · merge(id, 받을 id): 저장할 요청을 돌려준다. merge가 있으면 있는 이름으로 고칠 때 합칠지 묻는다.
// askRemove(항목) · askMerge(항목, 받을 항목): 지우거나 합치기 전에 물을 말
export function nameList({word, maxLength, notice, items, reload, add:insert, rename, order, remove:erase, merge, askRemove, askMerge}) {
  const list = el('ul', null, 'name-list');
  const none = empty(`아직 ${word}가 없어요.`);
  const input = el('input', null, 'control');
  input.maxLength = maxLength;
  input.placeholder = `새 ${word} 이름`;
  input.setAttribute('aria-label', input.placeholder);
  const add = button('추가', {primary:true, submit:true});
  const line = el('div', null, 'name-list-add');
  line.append(input, add);
  let added = '', closed;
  const box = popup({title:word, changed:() => Boolean(input.value.trim()), onSubmit:create, onClose() {
    notice.clear('bad');
    closed?.(added);
  }});
  box.body.append(line, list, none);

  const entries = new Map(); // id → 줄. 다시 그려도 쓰던 이름칸과 초점이 남게 줄을 다시 쓴다.
  let queue = Promise.resolve();

  // 저장은 온 순서대로 하나씩. 바뀐 결과는 목록에 바로 보이므로 실패만 알린다.
  function save(query) {
    const result = queue.then(async () => {
      notice.clear('bad');
      let saved = false;
      try {
        const {data, error} = await query().abortSignal(AbortSignal.timeout(10000));
        if (error) throw error;
        if (Array.isArray(data) && !data.length) throw new Error('nothing changed');
        saved = true;
      } catch (error) {
        notice.bad(error?.code === '23505' ? `이미 있는 ${word}예요.` : '저장하지 못했어요. 다시 해 주세요.');
      }
      await reload().catch(() => {});
      draw();
      return saved;
    });
    queue = result.catch(() => {});
    return result;
  }
  const idsInList = () => [...list.children].map(entry => entry.dataset.id);
  function saveOrder() {
    const ids = idsInList();
    if (ids.join() !== items().map(item => item.id).join()) void save(() => order(ids));
  }

  function createEntry(id) {
    const element = el('li');
    element.dataset.id = id;
    const grip = iconButton('순서 바꾸기', gripIcon, {className:'name-list-grip'});
    const name = el('input', null, 'name-list-name');
    name.maxLength = maxLength;
    const total = el('span', null, 'name-list-count');
    const remove = iconButton('지우기', 'trash', {className:'ui-row-action', onClick:async () => {
      // 지우면 되살릴 수 없으므로 창의 버튼 줄에서 먼저 묻는다.
      if (await box.ask(askRemove(item), '지우기')) void save(() => erase(id));
    }});
    let item = {}, current = '';
    element.append(grip, name, total, remove);

    const commit = async () => {
      const next = name.value.trim();
      if (!next || next === current) { name.value = current; return; }
      name.value = next;
      const other = merge && items().find(one => one.id !== id && one.name === next);
      if (other) {
        if (!await box.ask(askMerge(item, other), '합치기') || !await save(() => merge(id, other.id))) name.value = current;
        return;
      }
      if (!await save(() => rename(id, next))) name.value = current;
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
      total.textContent = next.count === undefined ? '' : next.count + '편';
      name.setAttribute('aria-label', next.name + ' 이름');
      grip.setAttribute('aria-label', next.name + ' 순서 바꾸기');
      remove.setAttribute('aria-label', next.name + ' 지우기');
    }};
  }

  function draw() {
    const now = items();
    const rows = now.map(item => {
      let entry = entries.get(item.id);
      if (!entry) entries.set(item.id, entry = createEntry(item.id));
      entry.sync(item);
      return entry.element;
    });
    for (const id of entries.keys()) if (!now.some(item => item.id === id)) entries.delete(id);
    none.hidden = now.length > 0;
    // 끄는 중이면 순서는 놓은 뒤에 맞춘다.
    if (list.querySelector('[data-dragging]')) return;
    if (rows.length !== list.children.length || rows.some((row, i) => list.children[i] !== row)) {
      const focused = document.activeElement;
      list.replaceChildren(...rows);
      if (list.contains(focused)) focused.focus();
    }
  }

  async function create() {
    const name = input.value.trim();
    if (!name || add.disabled) return;
    add.disabled = true;
    if (await save(() => insert(name))) { input.value = ''; added = name; }
    add.disabled = false;
    input.focus();
  }
  return {
    element: box.element,
    close: box.close,
    draw,
    // onClosed(이름): 닫은 뒤에 부른다. 마지막으로 만든 이름, 없으면 ''
    open(onClosed) {
      closed = onClosed;
      added = input.value = '';
      draw();
      box.open(input);
    },
  };
}
