// 글 읽음 상태 배지: 점+글자(안 읽음), 옅은 체크+글자(읽음). 색만으로 구분하지 않는다.
// 읽은 뒤 글을 고쳤으면 '읽은 뒤 수정됨'을 덧붙인다.
import { el, icon } from '../../design/ui.js';
import { readState } from './read-logic.js';

export function readBadge(draft, read, tag = 'span') {
  const state = readState(draft, read);
  const badge = el(tag, null, 'draft-read-badge');
  badge.dataset.state = state.kind;
  const mark = el('span', null, 'draft-read-mark');
  mark.setAttribute('aria-hidden', 'true');
  if (state.kind === 'unread') mark.classList.add('draft-read-dot');
  else mark.append(icon('check'));
  badge.append(mark, el('span', state.label, 'draft-read-label'));
  if (state.edited) badge.append(el('span', state.note, 'draft-read-note'));
  return badge;
}

// 목록에서 누르면 읽음/안 읽음을 바로 바꾸는 배지. 누르면 지금과 반대가 된다
export function readToggle(draft, read, onToggle) {
  const state = readState(draft, read);
  const button = readBadge(draft, read, 'button');
  button.type = 'button';
  button.classList.add('draft-read-toggle');
  const action = state.kind === 'unread' ? '읽음으로 표시' : '안 읽음으로 표시';
  button.setAttribute('aria-label', `${draft.title} ${state.label}${state.edited ? ', ' + state.note : ''} — ${action}`);
  button.addEventListener('click', event => { event.stopPropagation(); onToggle(); });
  return button;
}
