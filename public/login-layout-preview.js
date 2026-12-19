const region = document.querySelector('.login-face');
const eyes = [...region.querySelectorAll('[data-part="eye"]')];
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const blinks = new Map();
function blinkEye(index) {
  const eye = eyes[index];
  if (!eye || !motion.matches || blinks.get(eye)?.playState === 'running') return;
  blinks.set(eye, eye.animate([
    { transform: 'scaleY(1)', offset: 0 },
    { transform: 'scaleY(.09)', offset: .46 },
    { transform: 'scaleY(.09)', offset: .54 },
    { transform: 'scaleY(1)', offset: 1 },
  ], { duration: 185, iterations: 1, easing: 'ease-in-out' }));
}
motion.addEventListener('change', () => {
  if (motion.matches) return;
  for (const blink of blinks.values()) blink.cancel();
  blinks.clear();
});

const note = document.querySelector('#login-note');
const once = region.querySelector('[data-action="one-time"]');
const signIn = region.querySelector('[data-action="sign-in"]');
const signOut = region.querySelector('[data-action="sign-out"]');

once.addEventListener('click', () => { blinkEye(0); note.textContent = '일회용 로그인 화면입니다. 인증은 연결되어 있지 않습니다.'; });
signIn.addEventListener('click', () => { blinkEye(1); note.textContent = '패스키 로그인 화면입니다. 인증은 연결되어 있지 않습니다.'; });
signOut.addEventListener('click', () => {
  signOut.hidden = true;
  once.disabled = false;
  signIn.disabled = false;
  signIn.focus();
  note.textContent = '로그아웃 후 화면입니다.';
});
