const stage = document.querySelector('.login-brand .brand-stage');
const region = document.querySelector('.login-actions');
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const pose = { x:0, y:0 };
let point = null;
let frame = 0;
let prev = 0;

function paint(now) {
  frame = 0;
  const w = 1 - Math.exp(-clamp(now - prev, 1, 32) / 45);
  prev = now;
  const face = stage.getBoundingClientRect();
  const dx = point ? point.x - face.left - face.width / 2 : 0;
  const dy = point ? point.y - face.top - face.height / 2 : 0;
  // The face turns much more here than the small header logo. Use distance on
  // both axes so moving across the button and down to the options is visible.
  const x = clamp(dx / 290, -1, 1);
  const y = clamp(dy / 92, -1, 1);
  pose.x += (x - pose.x) * w;
  pose.y += (y - pose.y) * w;
  if (Math.hypot(x - pose.x, y - pose.y) < .008) { pose.x = x; pose.y = y; }
  else frame = requestAnimationFrame(paint);
  stage.toggleAttribute('data-turned', pose.x !== 0 || pose.y !== 0);
  stage.style.setProperty('--yaw', `${pose.x * 25}deg`);
  stage.style.setProperty('--pitch', `${-pose.y * 15}deg`);
  stage.style.setProperty('--gaze-x', `${pose.x * 3}px`);
  stage.style.setProperty('--gaze-y', `${pose.y * 2.4}px`);
}

function aim(next) {
  if (!stage || !motion.matches) return;
  point = next;
  if (!frame) { prev = performance.now(); frame = requestAnimationFrame(paint); }
}
function clear() {
  cancelAnimationFrame(frame);
  frame = 0;
  point = null;
  pose.x = 0;
  pose.y = 0;
  stage?.removeAttribute('data-turned');
}
region.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse' || e.pointerType === 'pen') aim({x:e.clientX,y:e.clientY});
}, {passive:true});
region.addEventListener('pointerleave', () => aim(null));
region.addEventListener('focusin', e => {
  if (!e.target.matches(':focus-visible')) return;
  const rect = e.target.getBoundingClientRect();
  aim({x:rect.left + rect.width / 2,y:rect.top + rect.height / 2});
});
region.addEventListener('focusout', e => { if (!region.contains(e.relatedTarget)) aim(null); });
window.addEventListener('blur', clear);
window.addEventListener('pagehide', clear);
motion.addEventListener('change', clear);

for (const action of region.querySelectorAll('button')) {
  action.addEventListener('click', () => {
    document.querySelector('#login-note').textContent = '실제 로그인은 연결되어 있지 않습니다.';
  });
}
