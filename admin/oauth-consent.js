// 계정 연결 허용 화면. 여기서 한 로그인은 이 화면에서만 쓰고 어디에도 남기지 않아서, 이 기기의 작업공간 로그인은 그대로다.
import { createClient } from './vendor/editor-deps.js';
import { accessTo } from './auth-session.js';
import { writerName } from './design/badges.js';
import { levels } from './features/accounts/accounts-logic.js';

const element = id => document.getElementById(id);
const {url, key} = document.body.dataset;
const request = new URLSearchParams(location.search).get('authorization_id');
const login = element('login'), grant = element('grant'), handoff = element('handoff'), note = element('note');
const again = '앱에서 다시 연결해 주세요.';
let client;

function say(message, state = '') {
  note.textContent = message;
  note.dataset.state = state;
}
function show(part) {
  login.hidden = part !== login;
  grant.hidden = part !== grant;
  handoff.hidden = part !== handoff;
  if (part !== handoff) element('callback').value = '';
}
function busy(part, on) {
  for (const button of part.querySelectorAll('button')) button.disabled = on;
}
// 앱이 받는 주소의 사이트. 앱 이름은 앱이 스스로 적은 것이라 주소를 같이 보인다.
function place(address) {
  try {
    const {protocol, host} = new URL(address);
    return host || protocol.replace(':', '');
  } catch { return ''; }
}
// 로컬 콜백은 브라우저와 MCP 클라이언트가 서로 다른 기기에 있을 수 있다.
function finish(address) {
  const target = new URL(address);
  const local = ['http:', 'https:'].includes(target.protocol) &&
    ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) &&
    !target.username && !target.password;
  if (!local) return location.assign(address);
  login.reset();
  element('callback').value = address;
  say('');
  show(handoff);
}
element('copy-callback').onclick = async () => {
  const input = element('callback');
  try {
    await navigator.clipboard.writeText(input.value);
    say('복사했어요.');
  } catch {
    input.focus();
    input.select();
    say('주소를 선택했어요. 직접 복사해 주세요.');
  }
};
element('open-callback').onclick = () => {
  const address = element('callback').value;
  if (address) location.assign(address);
};
function start() {
  client = createClient(url, key, {auth:{storageKey:'data-notes-consent', persistSession:false, detectSessionInUrl:false}});
  login.reset();
  say('');
  show(login);
}

login.onsubmit = async event => {
  event.preventDefault();
  busy(login, true);
  say('로그인 중…', 'loading');
  try {
    const {data:{user}, error} = await client.auth.signInWithPassword({email:login.email.value.trim(), password:login.password.value});
    if (error) return say('로그인하지 못했어요. 이메일과 비밀번호를 확인해 주세요.', 'error');
    // MCP의 도구는 글과 작업일지를 쓴다. 둘 중 하나라도 권한이 있으면 연결한다
    const access = levels[accessTo(user, 'editor')], worklog = levels[accessTo(user, 'worklog')];
    if (!access && !worklog) return say('이 계정은 글과 작업일지를 쓸 수 없어요.', 'error');
    const [asked, account] = await Promise.all([client.auth.oauth.getAuthorizationDetails(request),
      client.from('account').select('name,badge').eq('login_id', user.id).single()]);
    if (asked.error || account.error) throw asked.error ?? account.error;
    // 전에 허용한 앱이면 바로 돌려보낸다
    if (!asked.data.authorization_id) return finish(asked.data.redirect_url);
    const {client:app, redirect_uri} = asked.data;
    element('account').replaceChildren(writerName(account.data.name, account.data.badge));
    element('app').textContent = [app.name, place(redirect_uri) && `(${place(redirect_uri)})`].filter(Boolean).join(' ');
    element('access').textContent = access ?? '';
    element('worklog').textContent = worklog ?? '';
    element('access-row').hidden = !access;
    element('worklog-row').hidden = !worklog;
    say('');
    show(grant);
    login.reset();
  } catch {
    show(null);
    say('연결 요청을 열지 못했어요. ' + again, 'error');
  } finally { busy(login, false); }
};
element('allow').onclick = async () => {
  busy(grant, true);
  say('연결 중…', 'loading');
  try {
    const {data, error} = await client.auth.oauth.approveAuthorization(request, {skipBrowserRedirect:true});
    if (error) throw error;
    finish(data.redirect_url);
  } catch {
    show(null);
    say('연결하지 못했어요. ' + again, 'error');
  }
};
element('switch').onclick = start;

if (request) start();
else say(again);
