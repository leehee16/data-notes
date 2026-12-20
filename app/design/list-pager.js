// The button path is shared with swipe, so both respect loading and page bounds.
export const listPageSize = 10;

export function createListPager(list, label, onPage) {
  const element = document.createElement('nav');
  element.className = 'list-pager';
  element.setAttribute('aria-label', label);
  element.hidden = true;
  const previous = document.createElement('button');
  const next = document.createElement('button');
  const position = document.createElement('span');
  position.setAttribute('role', 'status');
  let canBack = false, canNext = false, busy = false, start;
  function move(direction) {
    if (busy || !(direction < 0 ? canBack : canNext)) return false;
    onPage(direction);
    return true;
  }
  for (const [button, text, direction] of [[previous, '이전', -1], [next, '다음', 1]]) {
    button.type = 'button';
    button.className = 'button';
    button.textContent = text;
    button.setAttribute('aria-label', text + ' 페이지');
    button.addEventListener('click', () => move(direction));
  }
  element.append(previous, position, next);
  list.classList.add('swipe-page-list');
  list.addEventListener('touchstart', event => {
    start = null;
    if (event.touches.length !== 1 || busy || (!canBack && !canNext)) return;
    // 행 안에서 따로 미는 영역(data-no-page-swipe)은 페이지 넘김과 겹치지 않게
    if (event.target.closest('input,textarea,select,[contenteditable=true],[data-no-page-swipe]')) return;
    const {clientX:x, clientY:y, identifier} = event.touches[0];
    // Don't compete with the browser's back/forward gestures at the screen edges.
    if (x < 26 || x > window.innerWidth - 26) return;
    start = {x, y, identifier, time:performance.now()};
  }, {passive:true});
  list.addEventListener('touchmove', event => {
    if (!start) return;
    const touch = event.touches[0];
    if (event.touches.length !== 1 || touch.identifier !== start.identifier ||
        (Math.abs(touch.clientY - start.y) > 20 &&
         Math.abs(touch.clientY - start.y) >= Math.abs(touch.clientX - start.x))) start = null;
  }, {passive:true});
  list.addEventListener('touchcancel', () => { start = null; }, {passive:true});
  list.addEventListener('touchend', event => {
    if (!start) return;
    const origin = start;
    start = null;
    const touch = Array.from(event.changedTouches).find(t => t.identifier === origin.identifier);
    if (!touch || event.touches.length || performance.now() - origin.time > 800 ||
        String(window.getSelection() || '').trim()) return;
    const dx = touch.clientX - origin.x, dy = touch.clientY - origin.y;
    if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (move(dx < 0 ? 1 : -1) && event.cancelable) event.preventDefault();
  }, {passive:false});
  function sync() {
    previous.setAttribute('aria-disabled', String(busy || !canBack));
    next.setAttribute('aria-disabled', String(busy || !canNext));
  }
  return {element, update(index, hasNext, total) {
    canBack = index > 0;
    canNext = hasNext;
    element.hidden = !canBack && !canNext;
    const label = total ? (index + 1) + ' / ' + total + ' 페이지' : (index + 1) + ' 페이지';
    if (position.textContent !== label) position.textContent = label;
    sync();
  }, setBusy(value) { busy = value; sync(); }};
}

export function revealPageTop(list, fromButton = false) {
  if (list.getBoundingClientRect().top < 0 || fromButton) list.scrollIntoView({block:'start', behavior:'instant'});
}
