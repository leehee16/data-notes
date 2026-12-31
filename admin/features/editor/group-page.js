// 묶음 하나의 페이지: [← 묶음 · ⋯] / 이름 / 편수 / 번호가 붙은 글 줄. 데이터는 post-groups.js가 넣어 준다.
// '순서 바꾸기'를 누르면 손잡이를 끌어(키보드는 위·아래 화살표) 옮기고 저장한다.
import { button, el, iconButton } from '../../design/ui.js';
import { cardDay } from '../../design/card-day.js';
import { cardOf } from '../../shared/post/post-summary.js';
import { moved } from './group-logic.js';

// onBack(): 묶음 목록으로. onMore(): ⋯(고치기, 휴지통으로). onOpen(글 id): 읽기로 연다
// onSaveOrder(글 id 목록): 그 차례로 저장한다. 저장했으면 true
export function mountGroupPage({moreShape, onBack, onMore, onOpen, onSaveOrder}) {
  const element = el('div', null, 'group-page');
  element.hidden = true;
  const top = el('div', null, 'reader-top'), back = button('← 묶음', {onClick:onBack});
  const more = iconButton('묶음 더 보기', moreShape, {className:'ui-row-action', hint:'더 보기', onClick:onMore});
  more.setAttribute('aria-haspopup', 'dialog');
  top.append(back, more);
  const title = el('h2', '', 'group-title'), count = el('p', '', 'draft-count');
  title.tabIndex = -1;
  const empty = el('p', '아직 든 글이 없어요.', 'ui-empty'), list = el('ol', null, 'group-lines');
  const bar = el('div', null, 'group-order-bar'), label = el('h3', '글');
  const start = el('button', '순서 바꾸기', 'ui-text'), cancel = el('button', '취소', 'ui-text');
  start.type = cancel.type = 'button';
  const save = button('저장', {primary:true, small:true});
  bar.append(label, start, cancel, save);
  element.append(top, title, count, bar, empty, list);
  let group = null, shown = [], canManage = false;
  let order = null; // 순서를 바꾸는 동안의 글 번호. 아니면 null
  let saving = false;

  function line(post, index) {
    const row = el('li', null, 'group-line'), open = el('button', post.title, 'group-line-title');
    open.type = 'button';
    open.addEventListener('click', () => onOpen(post.id));
    row.append(el('span', '#' + (index + 1), 'group-line-number'), open, el('span', cardDay(cardOf(post).at), 'group-line-day'));
    return row;
  }
  const ids = () => [...list.children].map(row => row.dataset.id);
  const renumber = () => [...list.children].forEach((row, i) => { row.querySelector('.group-line-number').textContent = '#' + (i + 1); });
  // 끄는 줄은 그대로 두고 옆줄을 옮긴다. 끄는 줄을 옮기면 붙잡은 손가락(pointer capture)이 풀린다.
  function follow(row, y) {
    const middle = node => { const box = node.getBoundingClientRect(); return box.top + box.height / 2; };
    let changed = false;
    while (row.previousElementSibling && y < middle(row.previousElementSibling)) { list.insertBefore(row.previousElementSibling, row.nextElementSibling); changed = true; }
    while (row.nextElementSibling && y > middle(row.nextElementSibling)) { list.insertBefore(row.nextElementSibling, row); changed = true; }
    if (changed) renumber();
  }
  let dragging = null; // {row, id(pointer), y, frame}
  function drop() {
    if (!dragging) return;
    cancelAnimationFrame(dragging.frame);
    delete dragging.row.dataset.dragging;
    dragging = null;
    order = ids();
  }
  // 화면 위아래 끝에 대면 따라 내려간다
  function scroll() {
    if (!dragging) return;
    const by = dragging.y < 90 ? -10 : dragging.y > window.innerHeight - 90 ? 10 : 0;
    if (by) { window.scrollBy(0, by); follow(dragging.row, dragging.y); }
    dragging.frame = requestAnimationFrame(scroll);
  }
  function handleFor(row, post) {
    const handle = el('button', '≡', 'group-line-handle');
    handle.type = 'button';
    handle.setAttribute('aria-label', post.title + ' 옮기기(위·아래 화살표)');
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || dragging || saving) return;
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
      row.dataset.dragging = '';
      dragging = {row, id:event.pointerId, y:event.clientY, frame:0};
      scroll();
    });
    handle.addEventListener('pointermove', event => {
      if (!dragging || event.pointerId !== dragging.id) return;
      dragging.y = event.clientY;
      follow(row, event.clientY);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(type, drop);
    handle.addEventListener('keydown', event => {
      const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
      if (!step || saving) return;
      event.preventDefault();
      order = moved(ids(), post.id, step);
      drawList();
      list.querySelector(`[data-id="${post.id}"] .group-line-handle`)?.focus();
    });
    return handle;
  }
  function orderLine(post, index) {
    const row = el('li', null, 'group-line');
    row.dataset.id = post.id;
    row.append(handleFor(row, post), el('span', '#' + (index + 1), 'group-line-number'), el('span', post.title, 'group-line-title'));
    return row;
  }
  function drawList() {
    const ordering = order !== null;
    list.toggleAttribute('data-ordering', ordering);
    start.hidden = ordering || !canManage || shown.length < 2;
    cancel.hidden = save.hidden = !ordering;
    label.textContent = ordering ? '순서 바꾸기' : '글';
    bar.hidden = !shown.length;
    if (!ordering) { list.replaceChildren(...shown.map(line)); return; }
    const byId = new Map(shown.map(post => [post.id, post]));
    list.replaceChildren(...order.map(id => byId.get(id)).map(orderLine));
  }
  function stopOrdering() {
    drop();
    order = null;
    if (group) drawList();
  }
  start.addEventListener('click', () => { order = shown.map(post => post.id); drawList(); list.querySelector('.group-line-handle')?.focus({preventScroll:true}); });
  cancel.addEventListener('click', () => { stopOrdering(); start.focus({preventScroll:true}); });
  save.addEventListener('click', async () => {
    if (saving || order === null) return;
    drop();
    saving = true;
    save.disabled = cancel.disabled = true;
    const done = await onSaveOrder(order);
    saving = false;
    save.disabled = cancel.disabled = false;
    if (done) { stopOrdering(); start.focus({preventScroll:true}); }
  });
  const dirty = () => order !== null && order.join() !== shown.map(post => post.id).join();
  // posts: 보일 차례대로. manage: ⋯와 순서 바꾸기를 보일지
  function draw(next, posts, manage) {
    const other = group?.id !== next.id;
    // 순서를 바꾸는 중에는 옮겨 놓은 것을 두고, 든 글이 달라졌으면 그만둔다
    const same = posts.map(post => post.id).sort().join() === shown.map(post => post.id).sort().join();
    if (order !== null && (other || !same)) { drop(); order = null; }
    group = next;
    canManage = manage;
    if (order === null || saving) shown = posts;
    title.textContent = group.name;
    count.textContent = posts.length + '편';
    empty.hidden = posts.length > 0;
    more.hidden = !canManage;
    more.setAttribute('aria-label', group.name + ' 더 보기');
    if (order === null) drawList();
  }
  return {element, draw, stopOrdering, dirty, focus:() => title.focus({preventScroll:true})};
}
