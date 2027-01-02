// 글 옆 길: 목차와 코멘트 자리를 내비게이션 경로처럼 세로 눈금 한 줄로 보여 준다. 지금 읽는 자리의 눈금이 길고 밝다. 셈은 road-logic.js, 모양은 app/design/road.css.
// 공개 글과 글 관리의 글 읽기가 같이 쓴다. popup은 부르는 쪽이 넘긴다(blocks-view.js와 같은 까닭).
//   넓은 화면: 글 왼쪽에 길과 제목. 좁은 화면: 오른쪽 가장자리에 길만 있고, 손가락으로 누르면 목차 팝업이 열린다.
import { minutesLeft, nearness, readingLine, roadParts, roadTicks } from './road-logic.js';

const node = (tag, className, text) => {
  const made = document.createElement(tag);
  made.className = className;
  if (text) made.textContent = text;
  return made;
};
const HEADING = 'h1,h2,h3,h4,h5,h6';
function headOf(place) {
  const box = place.querySelector('.reader-para-text') ?? place;
  return box.matches(HEADING) ? box : box.firstElementChild?.matches(HEADING) ? box.firstElementChild : null;
}
const NEAR = 6; // 색이 든 자리는 얇아서 위아래 6px까지 같이 눌린다.

// read() → {kind, letters, text:글 요소, places:[{node, notes}]}. 글이나 코멘트가 바뀌면 refresh()를 부른다.
export function mountRoad(host, {popup, read}) {
  const element = node('div', 'road');
  element.setAttribute('role', 'navigation');
  element.setAttribute('aria-label', '목차');
  element.hidden = true;
  const stick = node('div', 'road-stick'), left = node('p', 'road-left');
  const opener = node('button', 'road-open');
  opener.type = 'button';
  opener.setAttribute('aria-label', '목차 열기');
  opener.addEventListener('click', openSheet);
  host.classList.add('road-host');
  host.append(element);

  let now = null, parts = [], drawn = '', side = null, sheet = null, held = null, frame = 0;

  // ---- 그리기
  function road() {
    const list = node('div', 'road-list');
    const rows = parts.map((part, i) => {
      const row = node('div', 'road-row');
      row.style.setProperty('--len', String(Math.round(Math.max(1, part.bottom - part.top))));
      row.toggleAttribute('data-sub', part.sub);
      row.append(node('span', 'road-ticks'));
      if (now.kind === 'names') {
        const name = node('button', 'road-name');
        name.type = 'button';
        name.append(node('span', 'road-text', part.name));
        if (part.notes) {
          name.append(node('small', '', `코멘트 ${part.notes}`));
          name.setAttribute('aria-label', `${part.name}, 코멘트 ${part.notes}개`);
        }
        name.addEventListener('click', event => { event.stopPropagation(); go(i, part.place); });
        row.append(name);
      }
      row.addEventListener('click', event => press(event, row, i));
      return row;
    });
    list.append(...rows);
    return {list, rows, ticks:[]};
  }
  // 눈금은 화면에 놓인 높이대로 그려서, 붙인 뒤와 높이가 바뀔 때 부른다.
  function tick(view) {
    view.ticks = view.rows.flatMap((row, i) => {
      const ticks = roadTicks(parts[i], row.offsetHeight).map(({y, level}) => {
        const mark = node('i', '');
        mark.style.top = y - 1 + 'px';
        if (level) mark.dataset.level = level;
        return {mark, y:row.offsetTop + y};
      });
      row.querySelector('.road-ticks').replaceChildren(...ticks.map(one => one.mark));
      return ticks;
    });
  }
  // 길을 누르면 색이 든 자리는 그 문단으로, 나머지는 그 구간의 처음으로 간다. 제목 없는 길은 누른 만큼 간다.
  function press(event, row, i) {
    const part = parts[i];
    const box = row.getBoundingClientRect(), y = event.clientY - box.top;
    const scale = box.height / (part.bottom - part.top);
    const far = jam => { const from = (jam.top - part.top) * scale, to = (jam.bottom - part.top) * scale; return y < from ? from - y : y > to ? y - to : 0; };
    const jam = part.jams.reduce((best, one) => !best || far(one) < far(best) ? one : best, null);
    if (jam && far(jam) <= NEAR) go(i, jam.place);
    else if (now.kind === 'names') go(i, part.place);
    else go(i, null, part.top + y / scale);
  }
  function go(i, place, at) {
    sheet?.box.close();
    held = i;
    // 글 맨 앞은 제목까지 보이게 올라간다.
    const target = place === -1 ? now.text.closest('.reading') ?? now.text : place === null ? now.text : now.places[place].node;
    const top = scrollY + target.getBoundingClientRect().top + (at ?? 0) - header() - 20;
    scrollTo({top, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    if (place === null) return;
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
    target.focus({preventScroll:true});
  }
  function openSheet() {
    const box = popup({title:'목차', className:'road-popup', onClose() { box.element.remove(); sheet = null; }});
    sheet = {box, ...road(), left:node('p', 'road-left')};
    box.body.append(sheet.list);
    box.foot.append(sheet.left);
    box.open();
    tick(sheet);
    follow();
    sheet.rows[current()].scrollIntoView({block:'nearest'});
  }

  // ---- 지금 읽는 곳
  // 머리말이 글 위를 덮는 높이. 공개 글의 넓은 화면처럼 머리말이 글 옆에 있으면 0이다.
  const header = () => {
    const bar = document.querySelector('.masthead')?.getBoundingClientRect();
    return bar && bar.right > host.getBoundingClientRect().left ? Math.max(0, bar.bottom) : 0;
  };
  let line = 0;
  const current = () => held ?? Math.max(0, parts.findLastIndex(part => part.top <= line + 1));
  function follow() {
    frame = 0;
    if (!side || !now.text.isConnected) return;
    const {top, height} = now.text.getBoundingClientRect();
    if (!height) return;
    line = readingLine({top, height, view:innerHeight, from:header() + 32});
    const at = current(), part = parts[at];
    const inside = Math.min(1, Math.max(0, (line - part.top) / (part.bottom - part.top)));
    const minutes = minutesLeft(now.letters, line / height);
    for (const view of [side, sheet]) {
      if (!view) continue;
      view.rows.forEach((row, i) => {
        row.toggleAttribute('data-now', i === at);
        const name = row.querySelector('.road-name');
        if (i === at) name?.setAttribute('aria-current', 'location'); else name?.removeAttribute('aria-current');
      });
      const row = view.rows[at], here = row.offsetTop + row.offsetHeight * inside;
      for (const {mark, y} of view.ticks) mark.style.setProperty('--near', nearness(y - here).toFixed(2));
      view.left.textContent = minutes ? `약 ${minutes}분 남음` : '';
    }
    // 제목이 너무 많아 줄이 넘치면 지금 구간이 보이게 따라간다.
    if (side.list.hasAttribute('data-scroll')) {
      const row = side.rows[at], {scrollTop, clientHeight} = side.list;
      if (row.offsetTop < scrollTop || row.offsetTop + row.offsetHeight > scrollTop + clientHeight) side.list.scrollTop = row.offsetTop - clientHeight / 3;
    }
  }
  const later = () => { frame ||= requestAnimationFrame(follow); };
  // 스스로 움직이기 시작하면, 눌러서 간 구간을 붙잡아 두던 것을 푼다.
  const release = event => { if (!element.contains(event.target)) held = null; };

  // 넘치면 작은 제목부터 이름을 접고, 그래도 넘치면 목차만 따로 굴린다.
  function fit() {
    side.list.removeAttribute('data-tight');
    side.list.removeAttribute('data-scroll');
    const over = () => side.list.scrollHeight > side.list.clientHeight + 2;
    if (over()) side.list.setAttribute('data-tight', '');
    if (over()) side.list.setAttribute('data-scroll', '');
  }
  function refresh() {
    now = read();
    const base = now?.kind ? now.text.getBoundingClientRect() : null;
    element.hidden = !base?.height;
    if (element.hidden) { side = null; drawn = ''; return; }
    element.dataset.kind = now.kind;
    parts = roadParts(now.places.map(place => {
      const {top, bottom} = place.node.getBoundingClientRect(), head = headOf(place.node);
      return {top:top - base.top, bottom:bottom - base.top, notes:place.notes, head:head && {name:head.textContent.trim(), level:Number(head.tagName[1])}};
    }), base.height, now.kind);
    if (held >= parts.length) held = null;
    const shape = JSON.stringify(parts, (key, value) => typeof value === 'number' ? Math.round(value) : value);
    if (shape !== drawn) {
      drawn = shape;
      side = {...road(), left};
      stick.replaceChildren(side.list, left, ...(now.kind === 'names' ? [opener] : []));
      element.replaceChildren(stick);
    }
    // 휴대폰에서 길이 화면 맨 위(머리말 아래 1rem)부터 맨 끝까지 서 있게, 글 위아래로 얼마나 더 뻗을지
    const box = host.getBoundingClientRect();
    element.style.setProperty('--road-up', Math.max(0, box.top + scrollY - header() - 16) + 'px');
    element.style.setProperty('--road-down', Math.max(0, document.body.getBoundingClientRect().bottom - box.bottom) + 'px');
    fit();
    tick(side);
    if (sheet) tick(sheet);
    follow();
  }

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(refresh) : null;
  observer?.observe(host);
  addEventListener('scroll', later, {passive:true});
  addEventListener('resize', refresh);
  for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(type, release, {passive:true});
  document.fonts?.ready.then(() => { if (side) refresh(); });
  refresh();
  return {element, refresh, dispose() {
    observer?.disconnect();
    removeEventListener('scroll', later);
    removeEventListener('resize', refresh);
    for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) removeEventListener(type, release);
    if (frame) cancelAnimationFrame(frame);
    sheet?.box.close();
    element.remove();
  }};
}
