import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { accessTo } from '../admin/auth-session.js';
import { levels } from '../admin/features/accounts/accounts-logic.js';

const source = (await readFile(new URL('../admin/oauth-consent.js', import.meta.url), 'utf8')).replace(/^import .*;$/gm, '');
const claude = {id:'u1', app_metadata:{access:{editor:{owner:'u0', access:'write'}}}};
const asked = {authorization_id:'a1', client:{name:'Claude'}, redirect_uri:'https://claude.ai/api/mcp/auth_callback'};

async function open({search = '?authorization_id=a1', user = claude, details = {data:asked}, approve = {data:{redirect_url:'https://claude.ai/done'}}} = {}) {
  const made = {}, went = [], options = [], calls = [];
  const element = id => made[id] ??= {id, hidden:true, textContent:'', dataset:{}, buttons:[{}], querySelectorAll() { return this.buttons; }, reset() {}, replaceChildren(node) { this.child = node; }};
  Object.assign(element('login'), {email:{value:' claude@example.com '}, password:{value:'비밀번호'}});
  runInNewContext(source, {URL, URLSearchParams, accessTo, levels, writerName:(name, badge) => ({name, badge}),
    document:{getElementById:element, body:{dataset:{url:'https://p.supabase.co', key:'sb_publishable_x'}}},
    location:{search, assign:to => went.push(to)},
    createClient:(url, key, option) => (options.push(option.auth), {
      auth:{signInWithPassword:async given => (calls.push(given), user ? {data:{user}, error:null} : {data:{user:null}, error:{status:400}}),
        oauth:{getAuthorizationDetails:async id => (calls.push(id), {error:null, ...details}), approveAuthorization:async id => (calls.push('allow ' + id), {error:null, ...approve})}},
      from:() => ({select:() => ({eq:() => ({single:async () => ({data:{name:'Claude', badge:'wave'}, error:null})})})}),
    })});
  return {element, went, options, calls, signIn:() => element('login').onsubmit({preventDefault() {}})};
}

test('로그인하면 계정과 앱을 보이고, 허용하면 앱으로 돌아간다', async () => {
  const page = await open();
  assert.equal(page.element('login').hidden, false);
  await page.signIn();
  assert.equal(page.calls[0].email, 'claude@example.com');
  assert.deepEqual([page.element('login').hidden, page.element('grant').hidden], [true, false]);
  assert.deepEqual([page.element('account').child.name, page.element('app').textContent, page.element('access').textContent], ['Claude', 'Claude (claude.ai)', '쓰기']);
  await page.element('allow').onclick();
  assert.deepEqual(page.went, ['https://claude.ai/done']);
});
test('이 화면의 로그인은 남기지 않고 작업공간 로그인과 섞지 않는다', async () => {
  const {options} = await open();
  assert.equal(options[0].persistSession, false);
  assert.notEqual(options[0].storageKey, 'data-notes-admin');
});
test('다른 계정으로 로그인은 새 로그인부터 시작한다', async () => {
  const page = await open();
  await page.signIn();
  page.element('switch').onclick();
  assert.deepEqual([page.options.length, page.element('login').hidden, page.element('grant').hidden], [2, false, true]);
});
test('전에 허용한 앱은 바로 돌려보낸다', async () => {
  const page = await open({details:{data:{redirect_url:'https://claude.ai/again'}}});
  await page.signIn();
  assert.deepEqual(page.went, ['https://claude.ai/again']);
  assert.equal(page.element('grant').hidden, true);
});
test('이어질 수 없으면 까닭을 알린다', async () => {
  const wrong = await open({user:null});
  await wrong.signIn();
  assert.match(wrong.element('note').textContent, /비밀번호를 확인/);
  assert.equal(wrong.element('login').buttons[0].disabled, false);
  const stranger = await open({user:{id:'u2', app_metadata:{}}});
  await stranger.signIn();
  assert.match(stranger.element('note').textContent, /쓸 수 없어요/);
  assert.equal(stranger.calls.length, 1);
  const late = await open({details:{data:null, error:{status:404}}});
  await late.signIn();
  assert.match(late.element('note').textContent, /앱에서 다시/);
  const direct = await open({search:''});
  assert.equal(direct.element('login').hidden, true);
  assert.match(direct.element('note').textContent, /앱에서 다시/);
});
test('작업일지 권한만 있어도 연결하고, 있는 권한만 보인다', async () => {
  const page = await open({user:{id:'u3', app_metadata:{access:{worklog:{owner:'u0', access:'write'}}}}});
  await page.signIn();
  assert.deepEqual([page.element('grant').hidden, page.element('access-row').hidden, page.element('worklog-row').hidden, page.element('worklog').textContent], [false, true, false, '쓰기']);
  const writer = await open();
  await writer.signIn();
  assert.deepEqual([writer.element('access-row').hidden, writer.element('worklog-row').hidden], [false, true]);
});
