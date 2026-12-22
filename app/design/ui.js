// 작업공간 공통 부품을 만드는 함수. CSS는 parts.css.
// 기능 폴더에서 import { pageHead, chips, … } from '../../design/ui.js';
import { createRefreshButton } from './refresh-button.js';

export function el(tag, text, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null && text !== '') node.textContent = text;
  return node;
}

export function button(text, {primary = false, onClick} = {}) {
  const node = el('button', text, primary ? 'button button-primary' : 'button');
  node.type = 'button';
  if (onClick) node.addEventListener('click', onClick);
  return node;
}

// 화면 틀. 모든 화면이 메뉴 줄과 같은 폭을 쓴다(width 옵션은 예전 호출을 위해 남겨 둠).
export function page({className = '', width = 'narrow'} = {}) {
  const element = el('section', null, ('ui-page ' + className).trim());
  if (width === 'wide') element.dataset.width = 'wide';
  return element;
}

// 제목 줄: 제목, 오른쪽 동작들, 새로고침(onRefresh를 주면). note는 제목 아래 한 줄.
export function pageHead(title, {actions = [], onRefresh, refreshLabel, note} = {}) {
  const element = el('header', null, 'ui-page-head');
  const heading = el('h1', title);
  const right = el('div', null, 'ui-page-head-actions');
  right.append(...actions);
  let refresh = null;
  if (onRefresh) {
    refresh = createRefreshButton(refreshLabel ?? title + ' 새로고침');
    refresh.element.addEventListener('click', onRefresh);
    right.append(refresh.element);
  }
  element.append(heading);
  if (right.childElementCount) element.append(right);
  const noteLine = el('p', note, 'ui-page-note');
  if (note) element.append(noteLine);
  return {element, heading, actions:right, setBusy:busy => refresh?.setBusy(busy), setNote(text) {
    noteLine.textContent = text ?? '';
    if (text && !noteLine.isConnected) element.append(noteLine);
    else if (!text) noteLine.remove();
  }};
}

export function card(title, {className = ''} = {}) {
  const element = el('section', null, ('ui-card ' + className).trim());
  if (title) element.append(el('h2', title, 'ui-card-title'));
  return element;
}

// 고르기 칩: items = [{value, label}], 하나만 켜진다. onChange(value)
export function chips(items, {selected, onChange, label, scroll = false} = {}) {
  const element = el('div', null, 'ui-chips');
  element.setAttribute('role', 'group');
  if (label) element.setAttribute('aria-label', label);
  if (scroll) element.dataset.scroll = '';
  let current = selected ?? items[0]?.value;
  const buttons = items.map(item => {
    const node = el('button', item.label, 'ui-chip');
    node.type = 'button';
    node.dataset.value = item.value;
    node.addEventListener('click', () => { if (current !== item.value) { set(item.value); onChange?.(item.value); } });
    return node;
  });
  const set = value => {
    current = value;
    for (const node of buttons) node.setAttribute('aria-pressed', String(node.dataset.value === String(value)));
  };
  set(current);
  element.append(...buttons);
  return {element, set, get value() { return current; }};
}

// 상태 글자: tone은 'ok' | 'warn' | 'bad' | 없음
export function status(text = '', tone) {
  const element = el('p', text, 'ui-status');
  element.setAttribute('role', 'status');
  const set = (next, nextTone) => {
    element.textContent = next ?? '';
    if (nextTone) element.dataset.tone = nextTone; else delete element.dataset.tone;
  };
  set(text, tone);
  return {element, set};
}

export function dot(color) {
  const element = el('span', null, 'ui-dot');
  element.setAttribute('aria-hidden', 'true');
  if (color) element.style.setProperty('--dot', color);
  return element;
}

export function toggle(label, {pressed = false, onChange} = {}) {
  const element = el('button', pressed ? '✓' : '+', 'ui-toggle');
  element.type = 'button';
  element.setAttribute('aria-label', label);
  const set = value => { element.setAttribute('aria-pressed', String(value)); element.textContent = value ? '✓' : '+'; };
  set(pressed);
  element.addEventListener('click', () => { const next = element.getAttribute('aria-pressed') !== 'true'; set(next); onChange?.(next); });
  return {element, set};
}

// 이전·오늘·다음
export function pager({onPrev, onToday, onNext, prevLabel = '이전', nextLabel = '다음', todayLabel = '오늘'} = {}) {
  const element = el('div', null, 'ui-pager');
  const prev = el('button', '‹'); prev.type = 'button'; prev.setAttribute('aria-label', prevLabel);
  const today = el('button', todayLabel); today.type = 'button'; today.dataset.today = '';
  const next = el('button', '›'); next.type = 'button'; next.setAttribute('aria-label', nextLabel);
  if (onPrev) prev.addEventListener('click', onPrev);
  if (onToday) today.addEventListener('click', onToday);
  if (onNext) next.addEventListener('click', onNext);
  element.append(prev, today, next);
  return {element, prev, today, next};
}

// 분류색 이름 → CSS 값. 기록 잔디 카테고리 색 키와 같은 이름을 쓴다.
export const seriesNames = ['green', 'blue', 'violet', 'orange', 'pink', 'teal', 'red', 'slate'];
export const seriesColor = name => `var(--series-${seriesNames.includes(name) ? name : 'slate'})`;
