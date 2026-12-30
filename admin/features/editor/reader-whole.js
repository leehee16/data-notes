// 글 맨 밑의 글 전체 코멘트: 어느 문단에도 걸지 않은 코멘트를 모아 보이고 새로 남긴다. 답글은 코멘트 상자 안에서 쓴다.
import { button, el } from '../../design/ui.js';
import { threads } from '../../shared/post/comment-logic.js';
import { grow, noteBox, saveKey, textarea } from './reader-parts.js';

// seat: reader.js의 글 전체 자리 {comments, failed}. 여기서 list(다시 그리기)와 area(쓰는 칸)를 붙인다.
// writable, commentCard, save, redraw: reader.js의 함수다
export function wholeSection(seat, {writable, commentCard, save, redraw}) {
  const box = el('section', null, 'reader-whole');
  box.setAttribute('aria-label', '글 전체 코멘트');
  const count = el('span', '', 'reader-whole-count');
  const head = el('h3', '글 전체 코멘트');
  head.append(count);
  const list = el('div', null, 'note-list');
  box.append(head, list);
  seat.list = () => {
    count.textContent = seat.comments.length ? String(seat.comments.length) : '';
    list.replaceChildren(...threads(seat.comments).map(comment => commentCard(seat, comment)));
    box.hidden = !seat.failed && !seat.comments.length && !writable();
  };
  seat.list();
  if (seat.failed) box.append(el('p', '글 전체 코멘트를 불러오지 못했어요.', 'reader-whole-failed'));
  else if (writable()) box.append(composeBox(seat, {save, redraw}));
  return box;
}

function composeBox(seat, {save, redraw}) {
  const form = noteBox('form', 'note-card note-compose');
  const area = seat.area = textarea('글 전체 코멘트 쓰기', 'note-pen');
  area.placeholder = '코멘트 쓰기';
  const submit = button('남기기', {small:true, primary:true, submit:true});
  const foot = el('div', null, 'note-foot');
  foot.append(submit);
  form.append(area, foot);
  const run = async () => {
    if (submit.disabled || !area.value.trim()) return;
    submit.disabled = true;
    const saved = await save(seat, null, area.value);
    submit.disabled = false;
    if (!saved) return;
    area.value = '';
    grow(area);
    redraw(seat);
  };
  form.addEventListener('submit', event => { event.preventDefault(); void run(); });
  area.addEventListener('input', () => grow(area));
  saveKey(area, run);
  return form;
}
