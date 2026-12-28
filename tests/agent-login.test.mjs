import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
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

test('메뉴 권한: 주인은 모두 쓰고, 에이전트는 적힌 메뉴만', () => {
  const {accessTo} = runInNewContext(session.replaceAll('export ', '') + '\n({accessTo})', {});
  const agent = {id:'ai', app_metadata:{reads_workspace:'me', areas:{editor:'write', clipboard:'read'}}};
  assert.equal(accessTo({id:'me', app_metadata:{blog_admin:true}}, 'home'), 'write');
  assert.equal(accessTo(agent, 'editor'), 'write');
  assert.equal(accessTo(agent, 'clipboard'), 'read');
  assert.equal(accessTo(agent, 'home'), null);
  assert.equal(accessTo({id:'x'}, 'editor'), null);
});

// 주인만 보는 화면. agent_permissions.area에 없고, 표의 읽기 정책도 주인 것만 있다.
const ownerOnly = ['visitors'];

test('에이전트에게 줄 수 있는 메뉴는 주인만 보는 화면을 뺀 작업공간의 화면과 같다', async () => {
  const sql = await read('_supabase/migrations/20261226144632_agent_permissions_and_codes.sql');
  const areas = [...sql.match(/check \(area in \(([^)]*)\)/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]);
  const keys = (await featureFolders()).map(feature => feature.key);
  assert.deepEqual(areas.filter(area => !keys.includes(area)), []);
  assert.deepEqual(keys.filter(key => !areas.includes(key)), ownerOnly);
});
