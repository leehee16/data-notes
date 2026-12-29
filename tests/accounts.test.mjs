import assert from 'node:assert/strict';
import test from 'node:test';
import {accessRows, addProblem, kindName, menuRows, passwordProblem, toolRows} from '../admin/features/accounts/accounts-logic.js';
import {editorRights} from '../admin/features/editor/rights.js';

const features = [{key:'clipboard', label:'클립보드'}, {key:'editor', label:'글 관리'}, {key:'home', label:'홈 관리'}];
test('계정 관리: 권한은 메뉴 순서대로, 화면의 말로', () => {
  const access = [{area:'editor', owner:'호진', access:'write'}, {area:'clipboard', owner:'호진', access:'read'}, {area:'gone', owner:'호진', access:'read'}];
  assert.deepEqual(accessRows(access, features), [['클립보드', '호진', '보기'], ['글 관리', '호진', '쓰기']]);
  assert.deepEqual(accessRows([], features), []);
  assert.equal(kindName('agent'), '에이전트');
  assert.equal(kindName('person'), '사람');
});
test('비밀번호를 못 정한 까닭', () => {
  assert.equal(passwordProblem({error:'weak', least:8}), '8자 이상으로 적어 주세요.');
  assert.match(passwordProblem({error:'weak', least:null}), /더 길고/);
  assert.match(passwordProblem({error:'auth'}), /다시 로그인/);
  assert.match(passwordProblem({}), /다시 눌러/);
});

const client = answer => ({schema:() => ({rpc:async name => { assert.equal(name, 'login_writer'); return answer; }})});
test('글 관리에서 할 수 있는 것: 관리는 모두, 쓰기는 제 글만, 보기는 없음', async () => {
  const hojin = await editorRights(null, 'manage');
  assert.deepEqual([hojin.manage, hojin.create, hojin.edits('claude')], [true, true, true]);
  const claude = await editorRights(client({data:'claude', error:null}), 'write');
  assert.deepEqual([claude.manage, claude.create, claude.edits('claude'), claude.edits('hojin'), claude.edits(undefined)], [false, true, true, false, false]);
  const reader = await editorRights(null, 'read');
  assert.deepEqual([reader.manage, reader.create, reader.edits('claude')], [false, false, false]);
  await assert.rejects(editorRights(client({data:null, error:null}), 'write'));
});
test('계정 관리: 에이전트에게는 사람만 쓰는 메뉴를 빼고, 줄 수 있는 단계까지만', () => {
  const areas = [{key:'clipboard', available_to:'person', top_access:'read'}, {key:'editor', available_to:'everyone', top_access:'write'}, {key:'home', available_to:'everyone', top_access:'read'}];
  const rows = menuRows([{area:'editor', access:'write'}], areas, features);
  assert.deepEqual(rows.map(row => [row.area, row.value, row.choices.map(([value]) => value).join(',')]), [['editor', 'write', ',read,write'], ['home', '', ',read']]);
});
test('계정 관리: 도구마다 필요한 권한과 이 계정에 켜졌는지', () => {
  const rows = toolRows([{name:'list_posts', title:'글 목록', area:'editor', needs:'read'}, {name:'create_post', title:'새 글', area:'editor', needs:'write'}],
    [{account:'claude', tool:'list_posts'}, {account:'muse', tool:'create_post'}], 'claude', features);
  assert.deepEqual(rows.map(row => [row.title, row.needs, row.on]), [['글 목록', '글 관리 보기', true], ['새 글', '글 관리 쓰기', false]]);
  assert.match(addProblem({error:'exists'}), /이미 있는/);
  assert.match(addProblem({}), /다시 눌러/);
});
