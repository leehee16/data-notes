// 글 읽기가 같이 쓰는 작은 조각: 쓰는 칸, 누가 언제, 손그림 상자.
import { el } from '../../design/ui.js';
import { writerName } from '../../design/badges.js';
import { handBox, handCard } from '../../design/hand-card.js';
import { stamp } from '../../shared/post/comment-logic.js';

export const grow = area => { area.style.height = 'auto'; if (area.scrollHeight) area.style.height = area.scrollHeight + 'px'; };
export function textarea(label, className) {
  const area = el('textarea', null, className);
  area.rows = 1;
  area.setAttribute('aria-label', label);
  return area;
}
// Ctrl(⌘)+Enter로 저장
export const saveKey = (area, run) => area.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.isComposing) return;
  event.preventDefault();
  run();
});

// 누가 언제. set: 여러 판을 같이 볼 때 이름 뒤에 붙는 '#1'
export function byline(comment, set) {
  const line = el('p', null, 'note-by');
  const time = el('time', stamp(comment.created_at));
  time.dateTime = comment.created_at;
  if (comment.writers) line.append(writerName(comment.writers.name, comment.writers.badge));
  if (set) line.append(el('span', set));
  line.append(time);
  return line;
}
// 손그림 테두리를 두른 상자
export function noteBox(tag, className, id) {
  const box = el(tag, null, className);
  box.innerHTML = `<svg class="hand-shape note-shape" viewBox="${handBox}" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="${handCard(id)}"/></svg>`;
  return box;
}
