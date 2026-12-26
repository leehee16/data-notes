// AI 계정의 로그인: 메일로 일회용 코드를 받아 이 탭에서만 유지되는 로그인을 만든다.
// 메일에는 링크가 오고, 코드는 그 링크의 token 값이다. 링크를 통째로 넣어도 된다.
import { createClient } from './vendor/editor-deps.js';
import { authOptions, discardLocalAuth, setOneTime, workspaceOf } from './auth-session.js';

const {url, key} = document.body.dataset;
const mail = document.querySelector('#mail-form');
const code = document.querySelector('#code-form');
const note = document.querySelector('#login-note');

export function readCode(text) {
  const value = text.trim();
  try { return new URL(value).searchParams.get('token') ?? ''; } catch { return value; }
}
async function run(form, work) {
  const button = form.querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  try { await work(); }
  catch (error) { note.textContent = error.shown ?? '연결하지 못했어요. 다시 눌러 주세요.'; }
  finally { button.disabled = false; }
}
const stop = shown => { throw Object.assign(new Error(shown), {shown}); };

mail.addEventListener('submit', event => {
  event.preventDefault();
  void run(mail, async () => {
    note.textContent = '보내는 중…';
    // 코드는 이 화면에 직접 넣으므로, 링크를 연 브라우저에 묶이는 pkce를 쓰지 않는다.
    const {auth} = createClient(url, key, {auth:{storageKey:'data-notes-mail-request', flowType:'implicit',
      persistSession:false, detectSessionInUrl:false, autoRefreshToken:false}});
    const {error} = await auth.signInWithOtp({email:mail.elements.email.value.trim(), options:{shouldCreateUser:false}});
    if (error) stop(error.status === 429 ? '메일을 너무 자주 보냈어요. 잠시 뒤 다시 눌러 주세요.' : '메일을 보내지 못했어요. 주소를 확인해 주세요.');
    code.hidden = false;
    code.elements.code.focus();
    note.textContent = '메일을 보냈어요.';
  });
});
code.addEventListener('submit', event => {
  event.preventDefault();
  void run(code, async () => {
    note.textContent = '확인하는 중…';
    const {auth} = createClient(url, key, {auth:authOptions(true)});
    const {data, error} = await auth.verifyOtp({token_hash:readCode(code.elements.code.value), type:'email'});
    if (error || !data.session) stop('코드가 맞지 않거나 이미 썼어요. 코드를 다시 받아 주세요.');
    const {user} = data.session;
    // 주인은 패스키와 Google로 들어온다. 이 입구는 작업공간을 읽도록 이어 둔 AI 계정만 쓴다.
    if (user.app_metadata?.blog_admin === true || !workspaceOf(user)) {
      try { await auth.signOut({scope:'local'}); } finally { discardLocalAuth(true); }
      stop('AI 계정만 들어올 수 있어요.');
    }
    setOneTime(true);
    location.replace('/workspace/');
  });
});
