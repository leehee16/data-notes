// 밀어서 옮기는 줄(클립보드·택배가 같이 쓴다). 행마다 가로 스크롤 트랙 [왼쪽 | 내용 | 오른쪽].
// 손가락을 그대로 따라가고, 반 넘게 밀면 그쪽으로 붙고, 아니면 튕겨 돌아온다(브라우저 기본 scroll-snap).
import { el, icon } from './ui.js';

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function alignSwipe(track) {
  const content = track.querySelector('.ui-swipe-content');
  if (!content || track.hasAttribute('data-committed')) return;
  // offsetLeft는 정수라 폭이 소수일 때 옆 칸이 한 줄 비친다. 실제 거리만큼 옮긴다.
  track.scrollLeft += content.getBoundingClientRect().left - track.getBoundingClientRect().left;
}
// 되돌리기로 돌아온 줄을 제자리로
export function resetSwipe(row) {
  row.removeAttribute('hidden');
  row.removeAttribute('style');
  const track = row.querySelector('.ui-swipe-track');
  if (track) { track.removeAttribute('data-committed'); alignSwipe(track); }
}

// row: li. nodes: 내용. left·right: {op, label, icon, leaves}. leaves면 줄이 접히며 사라진 뒤 onSwipe(op)를 부른다.
// 돌려주는 stop()은 다시 그리기 전에 부른다.
export function swipeRow(row, nodes, {left, right, onSwipe}) {
  const track = el('div', null, 'ui-swipe-track');
  track.dataset.noPageSwipe = '';
  const content = el('div', null, 'ui-swipe-content');
  content.append(...nodes);
  const side = ({op, label, icon:name}) => {
    const element = el('div', null, 'ui-swipe-side');
    element.dataset.op = op;
    element.setAttribute('aria-hidden', 'true');
    element.append(icon(name, 'ui-swipe-icon'), el('span', label));
    return element;
  };
  const sides = new Map([left, right].filter(Boolean).map(value => [side(value), value]));
  const [first, second] = [left, right].map(value => [...sides].find(([, v]) => v === value)?.[0]);
  track.append(...[first, content, second].filter(Boolean));
  row.classList.add('ui-swipe-row');

  // 사람이 이 행을 만진 직후에만 확정 (배치가 바뀌거나 다시 그리며 저절로 붙는 경우 막기)
  let touchedAt = 0;
  const touch = () => { touchedAt = Date.now(); };
  for (const type of ['pointerdown', 'pointermove', 'touchstart', 'touchmove', 'wheel']) track.addEventListener(type, touch, {passive:true});
  track.addEventListener('scroll', () => {
    const offset = track.scrollLeft - content.offsetLeft;
    const towards = offset < 0 ? left : right;
    if (Math.abs(offset) < 1 || !towards) {
      row.removeAttribute('data-swipe');
      row.removeAttribute('data-swipe-ready');
      return;
    }
    row.dataset.swipe = towards.op;
    row.toggleAttribute('data-swipe-ready', Math.abs(offset) >= track.clientWidth * .5);
  }, {passive:true});
  bindMouseDrag(track, content, Boolean(right));

  function settle({op, leaves}) {
    navigator.vibrate?.(8);
    if (leaves) {
      const ms = reducedMotion() ? 120 : 260;
      row.style.height = row.offsetHeight + 'px';
      row.style.overflow = 'hidden';
      void row.offsetHeight;
      row.style.transition = `height ${ms}ms ease, opacity ${ms}ms ease, margin ${ms}ms ease, padding ${ms}ms ease`;
      Object.assign(row.style, {height:'0px', opacity:'0', marginTop:'0px', paddingTop:'0px', borderTopWidth:'0px'});
      setTimeout(() => onSwipe(op), ms);
      return;
    }
    onSwipe(op);
    setTimeout(() => {
      track.removeAttribute('data-committed');
      track.scrollTo({left:content.offsetLeft, behavior:reducedMotion() ? 'auto' : 'smooth'});
    }, 320);
  }
  if (!('IntersectionObserver' in window)) return {track, stop() {}};
  const observer = new IntersectionObserver(items => {
    for (const item of items) {
      // 사용자가 실제로 민 경우에만 (숨김·폭 0 상태의 오작동 방지)
      const fresh = Date.now() - touchedAt <= 1500, reached = item.intersectionRatio >= .95;
      if (!reached || track.hasAttribute('data-committed') || !row.hasAttribute('data-swipe') || !item.boundingClientRect.width || !fresh) {
        if (reached && !fresh) alignSwipe(track);
        continue;
      }
      track.setAttribute('data-committed', '');
      settle(sides.get(item.target));
    }
  }, {root:track, threshold:[.95]});
  for (const element of sides.keys()) observer.observe(element);
  return {track, stop:() => observer.disconnect()};
}

// 컴퓨터 마우스로 끌기: 스크롤 위치를 직접 옮기고, 놓을 때 35% 넘게 끌었으면 그쪽으로 붙는다.
function bindMouseDrag(track, content, hasRight) {
  let start = null;
  track.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    start = {x:event.clientX, left:track.scrollLeft, moved:false, id:event.pointerId};
  });
  track.addEventListener('pointermove', event => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x;
    if (!start.moved) {
      if (Math.abs(dx) < 6) return;
      start.moved = true;
      track.setPointerCapture(event.pointerId);
      track.style.scrollSnapType = 'none';
      track.setAttribute('data-dragging', '');
    }
    track.scrollLeft = start.left - dx;
  });
  const end = () => {
    if (!start) return;
    const {moved} = start;
    start = null;
    if (!moved) return;
    const width = track.clientWidth, offset = track.scrollLeft - content.offsetLeft;
    const target = Math.abs(offset) < width * .35 ? content.offsetLeft : offset < 0 ? 0 : hasRight ? content.offsetLeft + width : content.offsetLeft;
    track.scrollTo({left:target, behavior:'smooth'});
    track.setAttribute('data-dragged', '');
    setTimeout(() => track.removeAttribute('data-dragged'), 60);
    setTimeout(() => { track.style.scrollSnapType = ''; track.removeAttribute('data-dragging'); }, 420);
  };
  track.addEventListener('pointerup', end);
  track.addEventListener('pointercancel', end);
  // 끌기 직후의 클릭(복사·열기)은 무시
  track.addEventListener('click', event => {
    if (!track.hasAttribute('data-dragged')) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}
