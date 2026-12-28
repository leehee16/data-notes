// 예약글 탭: 쓸 글의 제목과 메모를 먼저 적어 둔다. 한 줄 = blog.drafts의 is_planned 글 하나이고, 메모는 본문(body)이다.
// '글쓰기'를 누르면 보통 글이 되어 글 탭으로 가고, 메모가 본문에 든 채로 편집이 열린다.
import { button, el, empty as emptyText, field } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { cardDay } from '../../design/card-day.js';

// rights: rights.js. add(제목): 더했으면 true. read(글): {title, body, revision} 또는 null. save(글, 칸들): 저장했으면 true
// write(글, 칸들): 글로 바꾸고 편집을 연다. 바꿨으면 true. trash(글): 휴지통으로
export function mountPlannedPosts({rights, notice, add, read, save, write, trash}) {
  const element = el('div', null, 'planned'), rows = el('ul', null, 'draft-rows'), empty = emptyText('쓸 글의 제목을 적어 두세요.');
  const form = el('form', null, 'planned-add'), title = el('input', null, 'control');
  title.maxLength = 200;
  title.placeholder = '쓸 글의 제목';
  title.setAttribute('aria-label', '쓸 글의 제목');
  form.append(title, button('추가', {primary:true, submit:true}));
  form.hidden = !rights.create;
  let adding = false;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const text = title.value.trim();
    if (!text) { title.focus(); return; }
    if (adding) return;
    adding = true;
    if (await add(text) && title.value.trim() === text) title.value = '';
    adding = false;
    title.focus();
  });
  element.append(form, empty, rows);

  const name = el('input', null, 'control'), memo = el('textarea', null, 'control planned-memo');
  name.maxLength = 200;
  memo.rows = 6;
  let row = null, before = '', opening = 0;
  const fields = () => ({title:name.value.trim(), body:memo.value}), snapshot = () => JSON.stringify(fields());
  const changed = () => snapshot() !== before;
  // run(글, 칸들): 끝났으면 true
  async function finish(run) {
    if (!name.value.trim()) { notice.bad('제목을 적어 주세요.'); return; }
    box.setBusy(true);
    const done = await run(row, fields(), box.close);
    box.setBusy(false);
    if (done && box.isOpen) box.close();
  }
  const box = popup({title:'예약글', changed, onSubmit:() => { if (changed()) void finish(save); else box.close(); }, onClose:() => { opening++; notice.clear('bad'); }});
  const remove = button('휴지통으로', {className:'ui-popup-start', onClick:() => { box.close(); trash(row); }});
  remove.hidden = !rights.manage;
  box.body.append(field('제목', name), field('메모', memo));
  box.foot.append(remove, button('저장', {submit:true}), button('글쓰기', {primary:true, onClick:() => void finish(write)}));
  async function open(item, control) {
    const token = ++opening;
    control.disabled = true;
    const found = await read(item);
    control.disabled = false;
    if (!found || token !== opening) return;
    row = {...item, ...found};
    name.value = found.title;
    memo.value = found.body;
    before = snapshot();
    box.open(memo);
  }

  function rowElement(item) {
    const li = el('li', null, 'kept-row'), mine = rights.edits(item.writer), line = el(mine ? 'button' : 'div', null, 'kept-open planned-row');
    line.append(el('span', item.title, 'planned-title'));
    if (item.summary) line.append(el('span', item.summary, 'planned-text'));
    line.append(el('span', cardDay(item.created_at), 'planned-day'));
    if (mine) { line.type = 'button'; line.addEventListener('click', () => void open(item, line)); }
    li.append(line);
    return li;
  }
  return {element, popup:box.element,
    // items: 예약글들. 나중에 적은 것이 위에 온다
    render(items, loaded) {
      empty.hidden = !loaded || items.length > 0;
      rows.replaceChildren(...[...items].sort((a, b) => new Date(b.created_at) - new Date(a.created_at) || a.id.localeCompare(b.id)).map(rowElement));
    },
    leave() { opening++; box.close(); }};
}
