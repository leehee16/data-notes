import { createClient } from './vendor/editor-deps.js';
import { authOptions, discardLocalAuth, googleStartedKey, isOneTime, setOneTime, workspaceOf } from './auth-session.js';

const {url,key,callback,oneTime} = document.body.dataset;
const note = document.querySelector('#login-note');
const method = document.querySelector('#login-method-link');
const face = document.querySelector('.login-face');
const eyes = face ? [...face.querySelectorAll('[data-part="eye"]')] : [];
const actions = [...document.querySelectorAll('[data-action]')];
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const blinks = new Map();
let navigating = false, busy = false;

function blink(i) {
  const eye = eyes[i];
  if (!eye || !motion.matches || blinks.get(eye)?.playState === 'running') return;
  blinks.set(eye,eye.animate([
    {transform:'scaleY(1)',offset:0},{transform:'scaleY(.09)',offset:.46},
    {transform:'scaleY(.09)',offset:.54},{transform:'scaleY(1)',offset:1}
  ],{duration:185,iterations:1,easing:'ease-in-out'}));
}
motion.addEventListener('change', () => {
  if (!motion.matches) for (const blink of blinks.values()) blink.cancel();
});
function lock(state) {
  busy = state;
  for (const action of actions) action.disabled = state;
}
function enter() {
  navigating = true;
  location.replace('/workspace/');
}
function client(temp) {
  return createClient(url,key,{auth:authOptions(temp)});
}
function showGoogle(temp, message) {
  if (method) {
    method.href = '/admin/?method=google' + (temp ? '&session=once' : '');
    method.textContent = 'Google이나 이메일로 계속';
  }
  note.textContent = message;
}
async function signIn(temp) {
  if (busy) return;
  blink(temp ? 0 : 1);
  if (!window.PublicKeyCredential) {
    showGoogle(temp, '이 브라우저에서는 Google로 계속하세요.');
    return;
  }
  lock(true);
  try {
    const {auth} = client(temp);
    const attempt = await auth.signInWithPasskey();
    if (attempt.error || !attempt.data.session) {
      // 브라우저는 창을 닫은 것과 이 기기에 패스키가 없는 것을 구분해 주지 않는다.
      showGoogle(temp, '패스키를 확인하지 못했습니다. 창을 닫았거나 이 기기에 패스키가 없을 수 있어요. ' + (temp
        ? 'Google이나 이메일로도 일회용 로그인이 됩니다.' : '다시 누르거나 Google이나 이메일로 계속하세요.'));
      return;
    }
    const session = attempt.data.session;
    const verified = await auth.getUser(session.access_token);
    if (verified.error || verified.data.user?.id !== session.user.id || verified.data.user.app_metadata?.blog_admin !== true) {
      try { await auth.signOut({scope:'local'}); }
      finally { discardLocalAuth(temp); }
      note.textContent = '작업공간에 접근할 수 없는 계정입니다.';
      return;
    }
    setOneTime(temp);
    enter();
  } catch {
    showGoogle(temp, '패스키 연결을 끝내지 못했습니다. 다시 시도하거나 Google로 계속하세요.');
  } finally { if (!navigating) lock(false); }
}
async function startGoogle() {
  if (busy) return;
  const temp = oneTime === 'true';
  lock(true);
  try {
    if (callback !== location.origin + '/admin/google/callback/') throw Error();
    setOneTime(temp);
    sessionStorage.setItem(googleStartedKey,String(Date.now()));
    const result = await client(temp).auth.signInWithOAuth({provider:'google', options:{redirectTo:callback,skipBrowserRedirect:true}});
    if (result.error || !result.data.url || new URL(result.data.url).origin !== new URL(url).origin) throw Error();
    navigating = true;
    location.assign(result.data.url);
  } catch {
    sessionStorage.removeItem(googleStartedKey);
    note.textContent = 'Google 연결을 시작하지 못했습니다. 다시 시도해 주세요.';
  } finally { if (!navigating) lock(false); }
}

const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get('type') === 'recovery') {
  location.replace('/admin/?method=legacy' + location.hash);
} else {
  face?.querySelector('[data-action="one-time"]').addEventListener('click',() => signIn(true));
  face?.querySelector('[data-action="sign-in"]').addEventListener('click',() => signIn(false));
  document.querySelector('[data-action="google"]')?.addEventListener('click',startGoogle);
  if (face && !new URL(location.href).searchParams.has('signed_out')) {
    // Avoid showing private content until the server verifies the account.
    (async () => {
      if (!((isOneTime() ? sessionStorage : localStorage).getItem(authOptions().storageKey))) return;
      const {data,error} = await client().auth.getUser();
      if (!busy && !navigating && !error && workspaceOf(data.user)) enter();
    })().catch(() => {});
  }
}
window.addEventListener('pageshow',event => {
  if (event.persisted) { navigating = false; lock(false); }
});
