// One passive listener and at most one pending frame for every enabled symbol.
const enabled = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 48rem) and (prefers-reduced-motion: no-preference)');
const symbols = () => document.querySelectorAll('.brand-symbol[data-gaze="pointer"]');
let frame = 0;
let x, y;

function reset() {
  cancelAnimationFrame(frame);
  frame = 0;
  for (const svg of symbols()) {
    svg.style.removeProperty('--gaze-x');
    svg.style.removeProperty('--gaze-y');
  }
}

function paint() {
  frame = 0;
  for (const svg of symbols()) {
    const box = svg.getBoundingClientRect();
    if (!box.width) continue;
    const dx = x - box.left - box.width / 2;
    const dy = y - box.top - box.height / 2;
    const scale = 1.5 * svg.viewBox.baseVal.width / box.width / Math.max(40, Math.hypot(dx, dy));
    svg.style.setProperty('--gaze-x', dx * scale + 'px');
    svg.style.setProperty('--gaze-y', dy * scale + 'px');
  }
}

function move(event) {
  if (event.pointerType !== 'mouse') return reset();
  x = event.clientX;
  y = event.clientY;
  if (!frame) frame = requestAnimationFrame(paint);
}

function configure() {
  reset();
  if (enabled.matches) window.addEventListener('pointermove', move, {passive:true});
  else window.removeEventListener('pointermove', move);
}
window.addEventListener('pointerout', event => { if (!event.relatedTarget) reset(); });
window.addEventListener('blur', reset);
window.addEventListener('pagehide', reset);
enabled.addEventListener('change', configure);
configure();
