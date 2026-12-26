// 에이전트의 로그인: 주인이 만들어 준 일회용 코드로 이 탭에서만 유지되는 로그인을 만든다.
import { createClient } from './vendor/editor-deps.js';
import { authOptions, discardLocalAuth, setOneTime, workspaceOf } from './auth-session.js';

const {url, key} = document.body.dataset;
const form = document.querySelector('#code-form'), submit = form.querySelector('button');
const note = document.querySelector('#login-note');
const stop = shown => { throw Object.assign(new Error(shown), {shown}); };

async function signIn(code) {
  const response = await fetch(url + '/functions/v1/agent-login', {method:'POST', cache:'no-store', signal:AbortSignal.timeout(20000),
    headers:{apikey:key, 'Content-Type':'application/json'}, body:JSON.stringify({code})});
  if (response.status === 401) stop('코드가 맞지 않거나 이미 썼거나 10분이 지났어요. 새 코드를 받아 주세요.');
  if (!response.ok) stop('로그인하지 못했어요. 새 코드를 받아 다시 넣어 주세요.');
  const {auth} = createClient(url, key, {auth:authOptions(true)});
  const {data, error} = await auth.verifyOtp({token_hash:(await response.json()).token_hash, type:'email'});
  if (error || !data.session) stop('로그인하지 못했어요. 새 코드를 받아 다시 넣어 주세요.');
  const {user} = data.session;
  // 주인은 패스키와 Google로 들어온다. 이 입구는 권한을 받은 에이전트만 쓴다.
  if (user.app_metadata?.blog_admin === true || !workspaceOf(user)) {
    try { await auth.signOut({scope:'local'}); } finally { discardLocalAuth(true); }
    stop('이 계정은 작업공간을 쓸 수 없어요.');
  }
  setOneTime(true);
  location.replace('/workspace/');
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  note.textContent = '확인하는 중…';
  try { await signIn(form.elements.code.value.trim().toLowerCase()); }
  catch (error) { note.textContent = error.shown ?? '연결하지 못했어요. 다시 눌러 주세요.'; }
  finally { submit.disabled = false; }
});
