// 줄에 마우스를 올리거나 키보드로 옮겨 가면 뜨는 원문 미리보기. 손가락으로 누를 때는 뜨지 않고, Esc로 닫는다.
import { el } from '../../design/ui.js';

export function createRowPreview() {
  const bubble = el('div', null, 'clipboard-hover-preview');
  bubble.id = 'clipboard-hover-preview';
  bubble.setAttribute('role', 'tooltip');
  bubble.hidden = true;
  document.body.append(bubble);
  let anchor, focused, dismissed, pointer;
  function close() {
    anchor?.removeAttribute('aria-describedby');
    anchor = null;
    pointer = null;
    bubble.hidden = true;
    bubble.textContent = '';
  }
  function place() {
    if (!anchor?.isConnected) { close(); return; }
    const r = anchor.getBoundingClientRect();
    const scroller = anchor.closest('.clipboard-scroll').getBoundingClientRect();
    const pad = 8, gap = 14;
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    if (r.bottom <= Math.max(0, scroller.top) || r.top >= Math.min(height, scroller.bottom)) { close(); return; }
    const aboveY = pointer?.y ?? r.top;
    const belowY = pointer?.y ?? r.bottom;
    const above = aboveY - pad - gap;
    const below = height - belowY - pad - gap;
    const useAbove = above >= Math.min(bubble.scrollHeight + 2, 150) || above >= below;
    bubble.style.maxHeight = Math.max(0, Math.min(320, useAbove ? above : below)) + 'px';
    const x = pointer ? pointer.x - bubble.offsetWidth / 2 : r.left;
    bubble.style.left = Math.max(pad, Math.min(x, width - bubble.offsetWidth - pad)) + 'px';
    bubble.style.top = (useAbove ? aboveY - gap - bubble.offsetHeight : belowY + gap) + 'px';
  }
  function open(button, value, event) {
    if (button === dismissed) return;
    if (anchor !== button) {
      close();
      anchor = button;
      bubble.textContent = value;
      bubble.hidden = false;
      button.setAttribute('aria-describedby', bubble.id);
    }
    pointer = event ? {x:event.clientX, y:event.clientY} : null;
    place();
  }
  function escape(event) {
    if (event.key === 'Escape' && anchor) {
      dismissed = anchor;
      close();
      event.preventDefault();
    }
  }
  document.addEventListener('keydown', escape);
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);
  return {
    bind(button, value) {
      function follow(event) {
        if (event.pointerType !== 'touch') open(button, value, event);
      }
      button.addEventListener('pointerenter', follow);
      button.addEventListener('pointermove', follow);
      button.addEventListener('pointerleave', () => {
        if (dismissed === button && focused !== button) dismissed = null;
        if (anchor === button) {
          if (focused === button) open(button, value);
          else close();
        }
      });
      button.addEventListener('focus', () => {
        if (!button.matches(':focus-visible')) return;
        focused = button;
        open(button, value);
      });
      button.addEventListener('blur', () => {
        if (focused === button) focused = null;
        if (dismissed === button) dismissed = null;
        if (anchor === button && !pointer) close();
      });
    },
    reset() {
      focused = dismissed = null;
      close();
    },
    dispose() {
      this.reset();
      bubble.remove();
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    },
  };
}
