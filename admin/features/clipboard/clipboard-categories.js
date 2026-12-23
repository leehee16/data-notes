// 분류 관리 창: 만들기, 이름 바꾸기(이름을 눌러 고침), 순서(손잡이를 끌거나 ↑↓), 지우기.
import { button, el } from '../../design/ui.js';

const NS = 'http://www.w3.org/2000/svg';
function iconButton(label, d, className) {
  const element = el('button', null, className);
  element.type = 'button';
  element.title = label;
  const svg = document.createElementNS(NS, 'svg');
  for (const [name, value] of Object.entries({viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', 'stroke-width':'2',
    'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':'true', class:'ui-icon'})) svg.setAttribute(name, value);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  element.append(svg);
  return element;
}
const gripIcon = 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01';
const trashIcon = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';

export function createCategoryDialog(client, {getCategories, onChange}) {
  const dialog = el('dialog', null, 'clipboard-detail clipboard-category-dialog');
  const heading = el('h2', '분류');
  heading.id = 'clipboard-category-heading';
  dialog.setAttribute('aria-labelledby', heading.id);
  const head = el('div', null, 'clipboard-detail-head');
  head.append(heading, button('닫기', {onClick:() => dialog.close()}));
  const list = el('ul', null, 'clipboard-category-list');
  const form = el('form', null, 'clipboard-category-add');
  const input = el('input', null, 'control');
  input.maxLength = 20;
  input.placeholder = '새 분류 이름';
  input.setAttribute('aria-label', '새 분류 이름');
  const add = button('추가', {primary:true});
  add.type = 'submit';
  form.append(input, add);
  const status = el('p', null, 'clipboard-detail-status');
  status.setAttribute('role', 'status');
  dialog.append(head, form, status, list);

  const table = () => client.from('clipboard_categories');
  const entries = new Map(); // 분류 id → 줄. 다시 그려도 쓰던 이름칸과 초점이 남게 줄을 다시 쓴다.
  let queue = Promise.resolve();

  // 저장은 온 순서대로 하나씩. 바뀐 결과는 목록에 바로 보이므로 실패만 글로 알린다.
  function save(query) {
    const result = queue.then(async () => {
      status.textContent = '';
      status.removeAttribute('data-error');
      let saved = false;
      try {
        const {data, error} = await query().abortSignal(AbortSignal.timeout(10000));
        if (error) throw error;
        if (Array.isArray(data) && !data.length) throw new Error('nothing changed');
        saved = true;
      } catch (error) {
        status.dataset.error = 'true';
        status.textContent = error?.code === '23505' ? '이미 있는 분류예요.' : '저장하지 못했어요. 다시 시도해 주세요.';
      }
      await onChange().catch(() => {});
      draw();
      return saved;
    });
    queue = result.catch(() => {});
    return result;
  }
  const idsInList = () => [...list.children].map(entry => entry.dataset.id);
  function saveOrder() {
    const ids = idsInList();
    if (ids.join() !== getCategories().map(category => category.id).join()) {
      void save(() => client.rpc('order_clipboard_categories', {p_ids:ids}));
    }
  }

  function createEntry(id) {
    const element = el('li');
    element.dataset.id = id;
    const grip = iconButton('순서 바꾸기', gripIcon, 'clipboard-category-grip');
    const name = el('input', null, 'clipboard-category-name');
    name.maxLength = 20;
    const remove = iconButton('지우기', trashIcon, 'clipboard-category-remove');
    const question = el('span', null, 'clipboard-category-question');
    const cancel = button('취소', {onClick:() => { ask(false); remove.focus(); }});
    const confirm = button('지우기', {primary:true, onClick:() => {
      confirm.disabled = true;
      void save(() => table().delete().eq('id', id).select('id')).finally(() => { confirm.disabled = false; });
    }});
    let current = '';
    function ask(on) {
      element.replaceChildren(...(on ? [question, cancel, confirm] : [grip, name, remove]));
      if (on) cancel.focus();
    }
    remove.addEventListener('click', () => ask(true));

    const commit = async () => {
      const next = name.value.trim();
      if (!next || next === current) { name.value = current; return; }
      name.value = next;
      if (!await save(() => table().update({name:next}).eq('id', id).select('id'))) name.value = current;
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
    ask(false);
    return {element, ask, sync(category) {
      // 고치는 중인 이름은 건드리지 않는다.
      if (name.value === current) name.value = category.name;
      current = category.name;
      name.setAttribute('aria-label', category.name + ' 이름');
      grip.setAttribute('aria-label', category.name + ' 순서 바꾸기');
      remove.setAttribute('aria-label', category.name + ' 지우기');
      question.textContent = `'${category.name}' 분류를 지울까요? 항목은 '분류 전'이 돼요.`;
    }};
  }

  function draw() {
    const categories = getCategories();
    const rows = categories.map(category => {
      let entry = entries.get(category.id);
      if (!entry) entries.set(category.id, entry = createEntry(category.id));
      entry.sync(category);
      return entry.element;
    });
    for (const id of entries.keys()) if (!categories.some(category => category.id === id)) entries.delete(id);
    // 끄는 중이면 순서는 놓은 뒤에 맞춘다.
    if (list.querySelector('[data-dragging]')) return;
    if (rows.length !== list.children.length || rows.some((row, i) => list.children[i] !== row)) {
      const focused = document.activeElement;
      list.replaceChildren(...rows);
      if (list.contains(focused)) focused.focus();
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const name = input.value.trim();
    if (!name || add.disabled) return;
    add.disabled = true;
    if (await save(() => table().insert({name}))) input.value = '';
    add.disabled = false;
    input.focus();
  });
  return {
    element: dialog,
    open() {
      status.textContent = '';
      status.removeAttribute('data-error');
      input.value = '';
      for (const entry of entries.values()) entry.ask(false);
      draw();
      dialog.showModal();
    },
  };
}
