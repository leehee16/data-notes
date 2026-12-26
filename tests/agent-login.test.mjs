import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const session = await read('admin/auth-session.js'), src = await read('admin/mail-login.js');

test('보는 작업공간: 주인은 자신, AI 계정은 이어 둔 주인, 나머지는 없음', () => {
  const {workspaceOf} = runInNewContext(session.replaceAll('export ', '') + '\n({workspaceOf})', {});
  assert.equal(workspaceOf({id:'me', app_metadata:{blog_admin:true}}), 'me');
  assert.equal(workspaceOf({id:'ai', app_metadata:{reads_workspace:'me'}}), 'me');
  assert.equal(workspaceOf({id:'x', app_metadata:{}}), null);
  // 본인이 고칠 수 있는 user_metadata로는 들어오지 못한다.
  assert.equal(workspaceOf({id:'x', app_metadata:{}, user_metadata:{reads_workspace:'me', blog_admin:true}}), null);
  assert.equal(workspaceOf(null), null);
});

function run(user) {
  const form = field => ({listeners:{}, elements:{[field]:{value:'', focus() {}}}, hidden:false, button:{disabled:false},
    querySelector() { return this.button; }, addEventListener(name, call) { this.listeners[name] = call; }});
  const mail = form('email'), code = form('code'), note = {textContent:''}, calls = [], dest = [], modes = [];
  const auth = {signInWithOtp:async args => { calls.push(args); return {error:null}; },
    verifyOtp:async args => { calls.push(args); return user ? {data:{session:{user}}} : {data:{}, error:{}}; }, signOut:async () => { calls.push('out'); }};
  const {workspaceOf} = runInNewContext(session.replaceAll('export ', '') + '\n({workspaceOf})', {});
  runInNewContext(src.replace(/^import .*;$/gm, '').replace('export ', ''), {document:{body:{dataset:{url:'u', key:'k'}},
    querySelector:s => ({'#mail-form':mail, '#code-form':code, '#login-note':note})[s]}, URL, workspaceOf, createClient:() => ({auth}),
    authOptions:once => ({once}), discardLocalAuth:() => calls.push('discard'), setOneTime:value => modes.push(value), location:{replace:x => dest.push(x)}});
  const submit = async (which, value) => { Object.values(which.elements)[0].value = value; which.listeners.submit({preventDefault() {}}); await new Promise(r => setTimeout(r)); };
  return {mail, code, note, calls, dest, modes, submit};
}
test('메일은 있는 계정에만 보내고, 링크를 통째로 넣어도 코드를 읽는다', async () => {
  const page = run({id:'ai', app_metadata:{reads_workspace:'me'}});
  await page.submit(page.mail, ' a@b.c ');
  assert.equal(page.calls[0].email, 'a@b.c');
  assert.equal(page.calls[0].options.shouldCreateUser, false);
  await page.submit(page.code, 'https://p.supabase.co/auth/v1/verify?token=abc123&type=magiclink&redirect_to=x');
  assert.equal(page.calls[1].token_hash, 'abc123');
  assert.deepEqual(page.modes, [true]);
  assert.deepEqual(page.dest, ['/workspace/']);
});
test('주인 계정과 모르는 계정, 틀린 코드는 들어가지 않는다', async () => {
  for (const user of [{id:'me', app_metadata:{blog_admin:true}}, {id:'x', app_metadata:{}}, null]) {
    const page = run(user);
    await page.submit(page.code, 'abc');
    assert.deepEqual(page.dest, []);
    assert.deepEqual(page.modes, []);
    assert.equal(page.calls.includes('out'), Boolean(user));
    assert.equal(page.code.button.disabled, false);
  }
});
test('AI 계정의 권한은 읽기와 제 글·코멘트뿐이다', async () => {
  const sql = await read('_supabase/migrations/20261226143503_agent_login.sql');
  const policies = [...sql.matchAll(/create policy (\w+) on ([\w.]+) for (\w+)/g)];
  assert.deepEqual(policies.filter(([, , , command]) => command !== 'select').map(([, , table, command]) => table + ' ' + command),
    ['public.blog_drafts insert', 'public.blog_drafts update']);
  assert.doesNotMatch(sql, /drop policy|alter policy|for all/);
});
