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

// 제목 줄 자리: 화면 이름은 화면에 보이지 않게(읽기 프로그램용) 두고, 설명 문구는 쓰지 않는다.
// 오른쪽 동작·새로고침 버튼만 메뉴 줄 바로 아래 오른쪽에 남는다. note·setNote는 예전 호출을 위해 받기만 한다.
export function pageHead(title, {actions = [], onRefresh, refreshLabel} = {}) {
  const element = el('header', null, 'ui-page-head');
  const heading = el('h1', title, 'quota-sr-only');
  const right = el('div', null, 'ui-page-head-actions');
  right.append(...actions);
  let refresh = null;
  if (onRefresh) {
    refresh = createRefreshButton(refreshLabel ?? title + ' 새로고침');
    refresh.element.addEventListener('click', onRefresh);
    right.append(refresh.element);
  }
  element.append(heading, right);
  return {element, heading, actions:right, setBusy:busy => refresh?.setBusy(busy), setNote() {}};
}

export function card(title, {className = ''} = {}) {
  const element = el('section', null, ('ui-card ' + className).trim());
  if (title) element.append(el('h2', title, 'ui-card-title'));
  return element;
}

// 고르기 칩: items = [{value, label}], 하나만 켜진다. onChange(value)
// tabs: 보기를 바꾸는 탭(밑줄) 모양. 목록·보관함·휴지통처럼 보이는 목록이 바뀌는 곳에 쓴다.
export function chips(items, {selected, onChange, label, scroll = false, tabs = false} = {}) {
  const element = el('div', null, tabs ? 'ui-tabs' : 'ui-chips');
  element.setAttribute('role', 'group');
  if (label) element.setAttribute('aria-label', label);
  if (scroll) element.dataset.scroll = '';
  let current = selected ?? items[0]?.value;
  const buttons = items.map(item => {
    const node = el('button', item.label, tabs ? 'ui-tab' : 'ui-chip');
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

// 검색·필터·정렬 한 줄: controls(searchBox 또는 summary, filter.element, sorter.element). 모양은 controls.css.
export function searchBox(subject) {
  const element = el('input', null, 'control ui-search');
  element.type = 'search';
  element.placeholder = subject + ' 검색';
  element.setAttribute('aria-label', subject + ' 검색');
  return element;
}

// 검색이 없는 화면에서 검색칸 자리에 두는 건수 줄
export function summary() {
  const element = el('p', null, 'ui-summary');
  element.setAttribute('role', 'status');
  return element;
}

export function controls(...nodes) {
  const element = el('div', null, 'ui-controls');
  element.append(...nodes);
  return element;
}

const icons = {
  filter:'M4 6h16M7 12h10M10 18h4',
  sort:'M7 4v16m0 0-3-3m3 3 3-3M17 20V4m0 0-3 3m3-3 3 3',
  plus:'M12 5v14M5 12h14',
};
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [key, value] of Object.entries({viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', 'stroke-width':'2',
    'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':'true', class:'ui-icon'})) svg.setAttribute(key, value);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', icons[name]);
  svg.append(path);
  return svg;
}

// 새로 만들기: 새로고침과 같은 모양의 + 버튼. href를 주면 링크.
export function addButton(label, {href} = {}) {
  const element = el(href ? 'a' : 'button', null, 'button button-icon ui-add');
  if (href) element.href = href; else element.type = 'button';
  element.setAttribute('aria-label', label);
  element.title = label;
  element.append(icon('plus'));
  return element;
}

// 정렬: choices = [[value, label]]
export function sorter(choices, {value} = {}) {
  const element = el('label', null, 'ui-sort');
  const select = el('select');
  select.setAttribute('aria-label', '정렬');
  select.append(...choices.map(([key, label]) => {
    const node = el('option', label);
    node.value = key;
    return node;
  }));
  if (value !== undefined) select.value = value;
  element.append(icon('sort'), select);
  return {element, select};
}

// 필터: 버튼을 누르면 판이 열리고, 고르면 바로 적용된다.
// set(groups): [{label, options:[{value, label, pressed, disabled}], multi, onPick(value), node, active}]
//   node를 주면 options 대신 그 요소를 넣는다. active는 버튼의 숫자(걸린 필터 수)에 센다.
export function filter({onReset} = {}) {
  const element = el('div', null, 'ui-filter');
  const open = el('button', null, 'ui-tool');
  open.type = 'button';
  open.setAttribute('aria-haspopup', 'dialog');
  const badge = el('span', null, 'ui-badge');
  badge.hidden = true;
  open.append(icon('filter'), '필터', badge);
  const dialog = el('dialog', null, 'ui-sheet');
  dialog.setAttribute('aria-label', '필터');
  const body = el('div', null, 'ui-sheet-body');
  const groupsBox = el('div');
  const foot = el('div', null, 'ui-sheet-foot');
  const reset = el('button', '초기화', 'ui-text');
  reset.type = 'button';
  reset.addEventListener('click', () => onReset?.());
  const done = button('닫기', {primary:true, onClick:() => dialog.close()});
  foot.append(reset, done);
  body.append(groupsBox, foot);
  dialog.append(body);
  open.addEventListener('click', () => dialog.showModal());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  element.append(open, dialog);

  const sections = new Map();
  // 열어 둔 채 다시 그려도 누른 칸의 초점이 남게, 있는 요소는 다시 쓰고 순서가 바뀔 때만 옮긴다.
  const place = (parent, children) => {
    if (children.length !== parent.children.length || children.some((node, i) => parent.children[i] !== node)) parent.replaceChildren(...children);
  };
  function set(groups) {
    const shown = groups.map(group => {
      const key = group.label || 'extra';
      let entry = sections.get(key);
      if (!entry) {
        const section = el('section');
        const box = el('div', null, 'ui-sheet-options');
        box.setAttribute('role', 'group');
        if (group.label) { section.append(el('h3', group.label)); box.setAttribute('aria-label', group.label); }
        section.append(box);
        sections.set(key, entry = {section, box, buttons:new Map()});
      }
      if (group.node) place(entry.box, [group.node]);
      else place(entry.box, group.options.map(option => {
        let node = entry.buttons.get(option.value);
        if (!node) {
          node = el('button', null, 'ui-option');
          node.type = 'button';
          node.dataset.value = option.value;
          if (group.multi) node.dataset.multi = '';
          node.addEventListener('click', () => node.pick?.(option.value));
          entry.buttons.set(option.value, node);
        }
        node.pick = group.onPick;
        if (node.textContent !== option.label) node.textContent = option.label;
        node.disabled = Boolean(option.disabled);
        node.setAttribute('aria-pressed', String(Boolean(option.pressed)));
        return node;
      }));
      return entry.section;
    });
    place(groupsBox, shown);
    const count = groups.filter(group => group.active).length;
    badge.textContent = count || '';
    badge.hidden = !count;
    open.setAttribute('aria-label', count ? `필터 (${count}개 적용)` : '필터');
  }
  return {element, set, close:() => dialog.close()};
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
