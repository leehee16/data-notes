// 구매 화면이 같이 쓰는 작은 조각. 화면의 상태를 모른다: 누르는 글자와 스위치, 이름과 값의 줄, 나오면 저장하는 칸.
import {el} from '../../design/ui.js';

// mark: 다시 그린 뒤 초점을 되찾을 이름
export function press(text, className, mark, onClick) {
  const node = el('button', text, className);
  node.type = 'button';
  node.dataset.mark = mark;
  node.addEventListener('click', onClick);
  return node;
}
export function toggle(on, name, mark, onChange) {
  const node = press(null, 'buy-switch', mark, () => onChange(!on));
  node.setAttribute('role', 'switch');
  node.setAttribute('aria-checked', String(on));
  node.setAttribute('aria-label', name);
  return node;
}
// 이름과 작은 글, 오른쪽 글자 링크
export function entry(name, small, link) {
  const node = el('div', null, 'buy-entry'), words = el('div');
  words.append(el('span', name), ...small ? [el('small', small)] : []);
  node.append(words, ...link ? [link] : []);
  return node;
}
export const fact = (name, value) => { const node = el('div', null, 'buy-fact'); node.append(el('span', name), value); return node; };
export const facts = (name, nodes) => { const node = el('div', null, 'buy-facts'); node.append(...name ? [el('h4', name)] : [], ...nodes); return node; };
// 목록 위의 칸 이름: 왼쪽은 그 탭의 이름이 무엇인지, 오른쪽은 스위치
export const heads = (name, answer) => { const node = el('div', null, 'buy-heads'); node.append(el('span', name), el('span', answer)); return node; };
// 칸을 나오거나 Enter를 누르면 저장한다
export function leaveToSave(input, onSave) {
  input.addEventListener('change', () => { input.value = input.value.trim(); onSave(); });
  input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); input.blur(); } });
  return input;
}
