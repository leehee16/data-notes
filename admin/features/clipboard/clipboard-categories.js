// 분류 만들기·지우기 창.
const make = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
};
const button = (label, onClick, className = 'button') => {
  const element = make('button', label, className);
  element.type = 'button';
  if (onClick) element.addEventListener('click', onClick);
  return element;
};

export function createCategoryDialog(client, {getCategories, onChange}) {
  const dialog = make('dialog', null, 'clipboard-detail clipboard-category-dialog');
  const heading = make('h2', '분류 관리');
  heading.id = 'clipboard-category-heading';
  dialog.setAttribute('aria-labelledby', heading.id);
  const head = make('div', null, 'clipboard-detail-head');
  head.append(heading, button('닫기', () => dialog.close()));
  const list = make('ul', null, 'clipboard-category-list');
  const form = make('form', null, 'clipboard-category-add');
  const input = make('input', null, 'control');
  input.maxLength = 20;
  input.placeholder = '새 분류 이름';
  input.setAttribute('aria-label', '새 분류 이름');
  const add = button('추가', null, 'button button-primary');
  add.type = 'submit';
  form.append(input, add);
  const status = make('p', null, 'clipboard-detail-status');
  status.setAttribute('role', 'status');
  dialog.append(head, list, form, status);

  let busy = false;
  function draw(confirming) {
    list.replaceChildren(...getCategories().map(category => {
      const entry = make('li');
      if (confirming === category.id) {
        const cancel = button('취소', () => draw());
        entry.append(make('span', `'${category.name}' 분류를 지울까요? 항목은 '분류 전'이 돼요.`), cancel,
          button('지우기', () => void run(
            () => client.from('clipboard_categories').delete().eq('id', category.id).select('id'),
            `'${category.name}' 분류를 지웠어요.`), 'button button-primary'));
        queueMicrotask(() => cancel.focus());
      } else {
        entry.append(make('span', category.name), button('삭제', () => draw(category.id)));
      }
      return entry;
    }));
  }
  async function run(query, done) {
    if (busy) return false;
    busy = true;
    status.removeAttribute('data-error');
    status.textContent = '저장하는 중…';
    let ok = false;
    try {
      const {data, error} = await query();
      if (error) throw error;
      if (Array.isArray(data) && !data.length) throw new Error('nothing changed');
      ok = true;
      await onChange();
      status.textContent = done;
    } catch (error) {
      status.dataset.error = 'true';
      status.textContent = error?.code === '23505' ? '이미 있는 분류예요.' : '저장하지 못했습니다. 다시 시도해 주세요.';
    }
    busy = false;
    draw();
    return ok;
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    if (await run(() => client.from('clipboard_categories').insert({name}), `'${name}' 분류를 만들었어요.`)) input.value = '';
  });
  return {
    element: dialog,
    open() {
      status.textContent = '';
      status.removeAttribute('data-error');
      input.value = '';
      draw();
      dialog.showModal();
    },
  };
}
