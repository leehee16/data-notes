// 이름표: 아이콘 버튼에 마우스를 올리거나 키보드로 옮겨 가면 뜨는 작은 글. 손가락 화면에서는 뜨지 않는다.
// 브라우저 기본 기능(popover, CSS anchor)만 쓴다. 붙여 띄우기를 모르는 브라우저는 기본 title을 그대로 쓴다.
let count = 0;
const anchored = () => typeof CSS !== 'undefined' && CSS.supports?.('position-area', 'block-start') && 'popover' in HTMLElement.prototype;

export function tip(target, text = target.getAttribute('aria-label')) {
  if (!anchored()) { target.title = text; return target; }
  let box = null, timer;
  const show = () => {
    if (!target.isConnected || box) return;
    const name = `--ui-tip-${++count}`;
    target.style.setProperty('anchor-name', name);
    box = document.createElement('span');
    box.className = 'ui-tip';
    box.textContent = text;
    box.popover = 'manual';
    box.setAttribute('aria-hidden', 'true');
    box.style.setProperty('position-anchor', name);
    // 버튼 안에 둬야 팝업 위에서도 제자리에 뜬다. 띄우는 동안만 있다.
    target.append(box);
    box.showPopover();
  };
  const hide = () => { clearTimeout(timer); box?.remove(); box = null; };
  target.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') { clearTimeout(timer); timer = setTimeout(show, 400); } });
  target.addEventListener('focus', () => { if (target.matches(':focus-visible')) show(); });
  for (const type of ['pointerleave', 'pointerdown', 'blur', 'click']) target.addEventListener(type, hide);
  target.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
  return target;
}
