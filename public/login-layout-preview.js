const stage = document.querySelector('.login-face .brand-stage');
const region = document.querySelector('.login-face');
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
  // Look toward each fixed hit target without moving the buttons with the drawing.
  const x = clamp(dx / (face.width * .4), -1, 1);
  const y = clamp(dy / (face.height * .43), -1, 1);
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
function entersControl(point) {
  return [...region.querySelectorAll('.face-control:not([hidden])')].some(control => {
    const box = control.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    const nx = (point.x - box.left - box.width / 2) / (box.width / 2);
    const ny = (point.y - box.top - box.height / 2) / (box.height / 2);
    return nx * nx + ny * ny <= 1;
  });
}
window.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
  const next = {x:e.clientX,y:e.clientY};
  aim(entersControl(next) ? null : next);
}, {passive:true});
document.documentElement.addEventListener('pointerleave', () => aim(null));
region.addEventListener('focusin', () => aim(null));
window.addEventListener('blur', clear);
window.addEventListener('pagehide', clear);
motion.addEventListener('change', clear);

const note = document.querySelector('#login-note');
const once = region.querySelector('[data-action="one-time"]');
const signIn = region.querySelector('[data-action="sign-in"]');
const signOut = region.querySelector('[data-action="sign-out"]');

once.addEventListener('click', () => { note.textContent = '일회용 로그인 화면입니다. 인증은 연결되어 있지 않습니다.'; });
signIn.addEventListener('click', () => { note.textContent = '패스키 로그인 화면입니다. 인증은 연결되어 있지 않습니다.'; });
signOut.addEventListener('click', () => {
  signOut.hidden = true;
  once.disabled = false;
  signIn.disabled = false;
  signIn.focus();
  note.textContent = '로그아웃 후 화면입니다.';
});
