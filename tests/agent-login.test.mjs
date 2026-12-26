import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {featureFolders} from '../scripts/workspace-features.mjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const session = await read('admin/auth-session.js'), src = await read('admin/agent-login.js');

test('보는 작업공간: 주인은 자신, AI 계정은 이어 둔 주인, 나머지는 없음', () => {
  const {workspaceOf} = runInNewContext(session.replaceAll('export ', '') + '\n({workspaceOf})', {});
  assert.equal(workspaceOf({id:'me', app_metadata:{blog_admin:true}}), 'me');
  assert.equal(workspaceOf({id:'ai', app_metadata:{reads_workspace:'me'}}), 'me');
  assert.equal(workspaceOf({id:'x', app_metadata:{}}), null);
  // 본인이 고칠 수 있는 user_metadata로는 들어오지 못한다.
  assert.equal(workspaceOf({id:'x', app_metadata:{}, user_metadata:{reads_workspace:'me', blog_admin:true}}), null);
  assert.equal(workspaceOf(null), null);
});

test('메뉴 권한: 주인은 모두 쓰고, 에이전트는 적힌 메뉴만', () => {
  const {accessTo} = runInNewContext(session.replaceAll('export ', '') + '\n({accessTo})', {});
  const agent = {id:'ai', app_metadata:{reads_workspace:'me', areas:{editor:'write', clipboard:'read'}}};
  assert.equal(accessTo({id:'me', app_metadata:{blog_admin:true}}, 'agents'), 'write');
  assert.equal(accessTo(agent, 'editor'), 'write');
  assert.equal(accessTo(agent, 'clipboard'), 'read');
  assert.equal(accessTo(agent, 'agents'), null);
  assert.equal(accessTo({id:'x'}, 'editor'), null);
});

function run({user, status = 200}) {
  const calls = [], dest = [], modes = [], note = {textContent:''}, button = {disabled:false};
  const form = {listeners:{}, elements:{code:{value:''}}, querySelector:() => button, addEventListener(name, call) { this.listeners[name] = call; }};
  const auth = {verifyOtp:async args => { calls.push(args); return {data:{session:{user}}}; }, signOut:async () => { calls.push('out'); }};
  const {workspaceOf} = runInNewContext(session.replaceAll('export ', '') + '\n({workspaceOf})', {});
  runInNewContext(src.replace(/^import .*;$/gm, ''), {document:{body:{dataset:{url:'u', key:'k'}}, querySelector:s => s === '#code-form' ? form : note},
    AbortSignal, workspaceOf, createClient:() => ({auth}), authOptions:once => ({once}), discardLocalAuth:() => calls.push('discard'),
    fetch:async (url, {body}) => { calls.push(url, JSON.parse(body).code); return {status, ok:status === 200, json:async () => ({token_hash:'hash'})}; },
    setOneTime:value => modes.push(value), location:{replace:x => dest.push(x)}});
  return {note, button, calls, dest, modes, submit:async value => { form.elements.code.value = value; await form.listeners.submit({preventDefault() {}}); }};
}
test('코드를 로그인으로 바꿔 이 탭에서만 들어간다', async () => {
  const page = run({user:{id:'ai', app_metadata:{reads_workspace:'me'}}});
  await page.submit(' ABC123 ');
  assert.deepEqual(page.calls.slice(0, 2), ['u/functions/v1/agent-login', 'abc123']);
  assert.equal(page.calls[2].token_hash, 'hash');
  assert.deepEqual(page.modes, [true]);
  assert.deepEqual(page.dest, ['/workspace/']);
});
test('틀린 코드, 주인 계정, 모르는 계정은 들어가지 않는다', async () => {
  for (const options of [{status:401}, {status:503}, {user:{id:'me', app_metadata:{blog_admin:true}}}, {user:{id:'x', app_metadata:{}}}]) {
    const page = run(options);
    await page.submit('abc');
    assert.deepEqual(page.dest, []);
    assert.deepEqual(page.modes, []);
    assert.equal(page.calls.includes('out'), Boolean(options.user));
    assert.equal(page.button.disabled, false);
    assert.match(page.note.textContent, /요\.$/);
  }
});
test('에이전트에게 줄 수 있는 메뉴는 모두 있는 화면이고, 에이전트 화면 자신은 빠진다', async () => {
  const sql = await read('_supabase/migrations/20261226144632_agent_permissions_and_codes.sql');
  const areas = [...sql.match(/check \(area in \(([^)]*)\)/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]);
  const keys = (await featureFolders()).map(feature => feature.key);
  assert.deepEqual(areas.filter(area => !keys.includes(area)), []);
  assert.deepEqual(keys.filter(key => !areas.includes(key)), ['agents']);
});
