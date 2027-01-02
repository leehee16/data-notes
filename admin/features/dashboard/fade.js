// 대시보드 카드에서 잘린 글과 더 스크롤할 수 있는 가장자리를 표시한다. 옅게 하는 모양은 dashboard.css.
// 실제로 넘칠 때만 표시하므로 짧은 글과 끝까지 내린 목록은 그대로 선명하다.
const LINES = '.workspace-tile :is(.clipboard-text, .clipboard-date, .clipboard-source, .vault-widget-title, .vault-widget-sub, .notif-kind)';
const BLOCKS = '.workspace-tile .notif-text b'; // 두 줄까지 보이는 제목
const SCROLLERS = '.workspace-tile :is(.notifications-card > .widget-body, .clipboard-scroll, .vault-widget-open)';

export function scrollEdges({scrollTop, clientHeight, scrollHeight}) {
  return [scrollTop > 1 && 'top', scrollHeight - clientHeight - scrollTop > 1 && 'bottom'].filter(Boolean).join(' ');
}

const mark = (node, name, value) => {
  if (!value) node.removeAttribute(name);
  else if (node.getAttribute(name) !== value) node.setAttribute(name, value);
};

export function markFades(root) {
  for (const node of root.querySelectorAll(LINES)) mark(node, 'data-clipped', node.scrollWidth > node.clientWidth ? 'x' : '');
  for (const node of root.querySelectorAll(BLOCKS)) mark(node, 'data-clipped', node.scrollHeight > node.clientHeight + 1 ? 'y' : '');
  for (const node of root.querySelectorAll(SCROLLERS)) mark(node, 'data-fade', scrollEdges(node));
}

// 내용·크기·스크롤이 바뀌면 다시 표시한다. 멈추는 함수를 돌려준다.
export function watchFades(root) {
  const view = root.ownerDocument.defaultView;
  if (!view?.ResizeObserver || !view.MutationObserver) return () => {};
  let frame = 0, stopped = false;
  const schedule = () => {
    if (!frame && !stopped) frame = view.requestAnimationFrame(() => { frame = 0; markFades(root); });
  };
  const resize = new view.ResizeObserver(schedule), mutation = new view.MutationObserver(schedule);
  resize.observe(root);
  mutation.observe(root, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:['hidden']});
  root.addEventListener('scroll', schedule, {capture:true, passive:true});
  void root.ownerDocument.fonts?.ready.then(schedule);
  schedule();
  return () => {
    stopped = true;
    view.cancelAnimationFrame(frame);
    resize.disconnect();
    mutation.disconnect();
    root.removeEventListener('scroll', schedule, {capture:true});
  };
}
