// 작업공간 공통 부품을 만드는 함수. CSS는 parts.css.
// 기능 폴더에서 import { pageHead, chips, … } from '../../design/ui.js';
import { createRefreshButton } from './refresh-button.js';
import { tip } from './tip.js';

export function el(tag, text, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null && text !== '') node.textContent = text;
  return node;
}

// 높이는 보통 44px, small이면 36px. submit이면 폼을 보낸다.
export function button(text, {primary = false, small = false, submit = false, onClick, className} = {}) {
  const node = el('button', text, ['button', primary && 'button-primary', small && 'button-small', className].filter(Boolean).join(' '));
  node.type = submit ? 'submit' : 'button';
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
// 오른쪽 동작·새로고침 버튼만 메뉴 줄 바로 아래 오른쪽에 남는다.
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
  return {element, heading, actions:right, setBusy:busy => refresh?.setBusy(busy)};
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

// 24칸 선 그림. 이름을 주거나 path를 그대로 준다.
export const icons = {
  filter:'M4 6h16M7 12h10M10 18h4',
  sort:'M7 4v16m0 0-3-3m3 3 3-3M17 20V4m0 0-3 3m3-3 3 3',
  plus:'M12 5v14M5 12h14',
  close:'M6 6l12 12M18 6 6 18',
  check:'m20 6-11 11-5-5',
  trash:'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  restore:'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
};
export function icon(name, className = 'ui-icon') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [key, value] of Object.entries({viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', 'stroke-width':'2',
    'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':'true', class:className})) svg.setAttribute(key, value);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', icons[name] ?? name);
  svg.append(path);
  return svg;
}

// 아이콘만 있는 버튼. label은 읽기 프로그램용 이름이고, 마우스를 올리면 hint(없으면 label)가 이름표로 뜬다.
export function iconButton(label, name, {className = 'button button-icon', hint, onClick} = {}) {
  const element = el('button', null, className);
  element.type = 'button';
  element.setAttribute('aria-label', label);
  element.append(icon(name));
  if (onClick) element.addEventListener('click', onClick);
  return tip(element, hint ?? label);
}

// 이름 붙은 입력칸. 이름은 칸 위에 작은 회색으로 붙는다.
export function field(label, control) {
  const element = el('label', null, 'ui-field');
  element.append(el('span', label), control);
  return element;
}

// 고르기: choices = [[value, label]]. 진짜 select라 휴대폰에서는 휴대폰 고르기 창이 뜬다.
export function pick(choices, {value, label} = {}) {
  const element = el('select', null, 'control ui-pick');
  if (label) element.setAttribute('aria-label', label);
  element.append(...choices.map(([key, text]) => {
    const option = el('option', text);
    option.value = key;
    return option;
  }));
  if (value !== undefined) element.value = value;
  return element;
}

// 빈 목록: 카드 안에 작은 회색 글 한 줄
export const empty = text => el('p', text, 'ui-empty');

// 묶음 접기. 자세히 보기는 접기가 아니라 팝업으로 연다(popup.js).
export function fold(summary, {open = false, className = ''} = {}) {
  const element = el('details', null, ('ui-fold ' + className).trim());
  const head = el('summary');
  head.append(...[summary].flat());
  element.append(head);
  element.open = open;
  return element;
}

// 새로 만들기: 새로고침과 같은 모양의 + 버튼. href를 주면 링크.
export function addButton(label, {href} = {}) {
  const element = el(href ? 'a' : 'button', null, 'button button-icon ui-add');
  if (href) element.href = href; else element.type = 'button';
  element.setAttribute('aria-label', label);
  element.append(icon('plus'));
  return tip(element, label);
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

// 카드 격자(.tile-frame 안의 .tile-grid)를 그리는 함수를 만든다. 다시 읽어도 바뀌지 않은 카드는 그대로 두어 깜박이지 않는다.
// makeCard(item): 카드 하나. shows(item): 그 카드에 보이는 것. 이것이 같으면 카드를 새로 만들지 않는다.
export function tileDrawer(tiles, makeCard, shows = item => item) {
  let drawn = new Map();
  return items => {
    drawn = new Map(items.map(item => {
      const kept = drawn.get(item.id), sign = JSON.stringify(shows(item));
      return [item.id, kept?.sign === sign ? kept : {sign, node:makeCard(item)}];
    }));
    const cards = [...drawn.values()].map(({node}) => node);
    if (cards.length === tiles.children.length && cards.every((node, i) => node === tiles.children[i])) return;
    // 사파리는 카드를 바꾸는 동안 격자가 납작해져서 화면이 맨 위로 올라간다. 그동안 높이를 붙잡아 둔다.
    const frame = tiles.parentNode;
    frame.style.minHeight = frame.offsetHeight + 'px';
    tiles.replaceChildren(...cards);
    void frame.offsetHeight;
    frame.style.minHeight = '';
  };
}

// 창이 열리고 닫힌 것을 알린다. box: {isOpen, requestClose()}
export const announcePopup = box => document.dispatchEvent(new CustomEvent('ui-popup', {detail:box}));

// 필터: 버튼을 누르면 판이 열리고, 고르면 바로 적용된다.
// set(groups): [{label, action:{label, onClick}, options:[{value, label, pressed, disabled, tag}], multi, onPick(value), node, active}]
//   tag: 태그를 고르는 칸이면 true. 태그 모양(tag.js)으로 그린다.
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
  const done = button('닫기', {primary:true, onClick:() => box.requestClose()});
  foot.append(reset, done);
  body.append(groupsBox, foot);
  dialog.append(body);
  const box = {get isOpen() { return dialog.open && dialog.isConnected; }, requestClose() { dialog.close(); announcePopup(box); }};
  open.addEventListener('click', () => { dialog.showModal(); announcePopup(box); });
  dialog.addEventListener('close', () => announcePopup(box));
  dialog.addEventListener('click', event => { if (event.target === dialog) box.requestClose(); });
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
        if (group.action) { // 이름 오른쪽의 버튼 {label, onClick}
          const head = el('div', null, 'ui-sheet-head'), action = el('button', group.action.label, 'ui-text');
          action.type = 'button';
          action.setAttribute('aria-label', `${group.label} ${group.action.label}`);
          action.addEventListener('click', group.action.onClick);
          head.append(section.firstChild, action);
          section.append(head);
        }
        section.append(box);
        sections.set(key, entry = {section, box, buttons:new Map()});
      }
      if (group.node) place(entry.box, [group.node]);
      else place(entry.box, group.options.map(option => {
        let node = entry.buttons.get(option.value);
        if (!node) {
          node = el('button', null, option.tag ? 'ui-tag' : 'ui-option');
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
