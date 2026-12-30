import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile, readdir} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {featureFolders} from '../scripts/workspace-features.mjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const session = await read('admin/auth-session.js');

test('보는 작업공간: 주인은 자신, AI 계정은 이어 둔 주인, 나머지는 없음', () => {
  const {workspaceOf} = runInNewContext(session.replaceAll('export ', '') + '\n({workspaceOf})', {});
  assert.equal(workspaceOf({id:'me', app_metadata:{blog_admin:true}}), 'me');
  assert.equal(workspaceOf({id:'ai', app_metadata:{reads_workspace:'me'}}), 'me');
  assert.equal(workspaceOf({id:'x', app_metadata:{}}), null);
  // 본인이 고칠 수 있는 user_metadata로는 들어오지 못한다.
  assert.equal(workspaceOf({id:'x', app_metadata:{}, user_metadata:{reads_workspace:'me', blog_admin:true}}), null);
  assert.equal(workspaceOf(null), null);
});

test('메뉴 권한: 주인은 모두 관리하고, 에이전트는 적힌 메뉴만', () => {
  const {accessTo} = runInNewContext(session.replaceAll('export ', '') + '\n({accessTo})', {});
  const agent = {id:'ai', app_metadata:{reads_workspace:'me', areas:{editor:'write', clipboard:'read'}}};
  assert.equal(accessTo({id:'me', app_metadata:{blog_admin:true}}, 'home'), 'manage');
  assert.equal(accessTo(agent, 'editor'), 'write');
  assert.equal(accessTo(agent, 'clipboard'), 'read');
  assert.equal(accessTo(agent, 'home'), null);
  assert.equal(accessTo({id:'x'}, 'editor'), null);
  // 새 토큰은 access에 누구의 자료를 어디까지 다루는지가 실려 온다.
  const fresh = {id:'ai', app_metadata:{reads_workspace:'me', access:{editor:{owner:'me', access:'write'}, clipboard:{owner:'me', access:'read'}}}};
  assert.equal(accessTo(fresh, 'editor'), 'write');
  assert.equal(accessTo(fresh, 'clipboard'), 'read');
  assert.equal(accessTo(fresh, 'accounts'), null);
});

test('계정에게 줄 수 있는 메뉴는 작업공간의 화면과 같다', async () => {
  const folder = new URL('../supabase/migrations/', import.meta.url);
  const sql = (await Promise.all((await readdir(folder)).sort().map(name => readFile(new URL(name, folder), 'utf8')))).join('\n');
  const areas = [...sql.matchAll(/insert into public\.account_area \(key, available_to, top_access\) values([^;]*);/g)].flatMap(m => [...m[1].matchAll(/\('(\w+)'/g)].map(row => row[1]));
  const features = await featureFolders();
  const keys = features.map(feature => feature.accessArea ?? feature.key);
  assert.equal(features.find(feature => feature.key === 'notifications')?.accessArea, 'dashboard');
  assert.deepEqual(areas.filter(area => !keys.includes(area)), []);
  assert.deepEqual(keys.filter(key => !areas.includes(key)), []);
});

test('보기를 위해 더한 정책은 읽기만 연다', async () => {
  const folder = new URL('../supabase/migrations/', import.meta.url);
  const name = (await readdir(folder)).find(file => file.endsWith('_read_all_screens.sql'));
  const sql = await readFile(new URL(name, folder), 'utf8');
  const policies = [...sql.matchAll(/create policy [^\n]*?(?:on [\w.%]+ )for (\w+)/g)].map(m => m[1]);
  assert.ok(policies.length >= 8);
  assert.deepEqual([...new Set(policies)], ['select']);
});
