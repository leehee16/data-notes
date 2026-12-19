const region = document.querySelector('.login-face');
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
