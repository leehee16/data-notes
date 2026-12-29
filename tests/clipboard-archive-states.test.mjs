// 목록을 읽은 뒤 줄마다 보관했는지(row.archived)를 150개씩 물어본다.
// 지금 동작을 그대로 적은 검사: 한 묶음이 실패하면 거기서 멈추고, 못 물어본 줄은 보관 안 함으로 보인다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { markArchived } from '../admin/features/clipboard/clipboard-reads.js';

const signal = new AbortController().signal;
const list = count => Array.from({length:count}, (_, i) => ({id:'n' + i}));
// 물어본 것을 모두 보관했다고 답한다. failAt번째 묶음만 실패한다.
function fakeClient(failAt) {
  const calls = [];
  return {calls, schema:() => ({rpc:(name, args) => ({abortSignal:async given => {
    calls.push({name, count:args.source_ids.length, first:args.source_ids[0], archive_ids:args.archive_ids, signal:given});
    return calls.length === failAt ? {data:null, error:new Error('fail')} : {data:args.source_ids.map(id => ({clipboard_item_id:id})), error:null};
  }})})};
}
const archivedCount = rows => rows.filter(row => row.archived === true).length;

test('150개씩 나눠 묻고 답을 합친다', async () => {
  const client = fakeClient(), rows = list(400);
  await markArchived(client, rows, signal);
  assert.deepEqual(client.calls, [[150, 'n0'], [150, 'n150'], [100, 'n300']]
    .map(([count, first]) => ({name:'archive_states', count, first, archive_ids:[], signal})));
  assert.equal(archivedCount(rows), 400);
});

test('둘째 묶음이 실패하면 셋째는 묻지 않고, 나머지는 보관 안 함', async () => {
  const client = fakeClient(2), rows = list(400);
  await markArchived(client, rows, signal);
  assert.equal(client.calls.length, 2);
  assert.ok(rows.slice(0, 150).every(row => row.archived === true));
  assert.ok(rows.slice(150).every(row => row.archived === false));
});

test('첫 묶음이 실패하면 모두 보관 안 함이고, 오류를 던지지 않는다', async () => {
  const client = fakeClient(1), rows = list(400).map(row => ({...row, archived:true}));
  await markArchived(client, rows, signal);
  assert.equal(client.calls.length, 1);
  assert.ok(rows.every(row => row.archived === false));
});

test('항목이 없으면 묻지 않는다', async () => {
  const client = fakeClient();
  await markArchived(client, [], signal);
  assert.equal(client.calls.length, 0);
});
