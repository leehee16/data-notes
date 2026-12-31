// 글 읽음 상태(#311): 안 읽음·읽음·읽은 뒤 수정됨의 셈, 필터, 건수.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadReads } from '../admin/features/editor/draft-reads.js';
import { listWhen } from '../app/design/card-day.js';
import { readState, matchesRead, filterByRead, readCounts, readChipLabels, readRowFor, readModes } from '../admin/features/editor/read-logic.js';

const reads = new Map([
  ['a', {draft_id:'a', read_revision:3, read_at:'2026-12-30T10:00:00Z'}],
  ['b', {draft_id:'b', read_revision:1, read_at:'2026-12-30T10:00:00Z'}],
]);
const drafts = [
  {id:'a', revision:3, title:'읽은 글'},
  {id:'b', revision:2, title:'읽은 뒤 고친 글'},
  {id:'c', revision:1, title:'안 읽은 글'},
];

test('읽음 상태: 줄이 없으면 안 읽음, 있으면 읽음, 읽은 리비전보다 새로우면 읽은 뒤 수정됨', () => {
  assert.deepEqual(readState(drafts[2], null), {kind:'unread', label:'안 읽음', edited:false, note:''});
  assert.deepEqual(readState(drafts[0], reads.get('a')), {kind:'read', label:'읽음', edited:false, note:''});
  assert.deepEqual(readState(drafts[1], reads.get('b')), {kind:'read-edited', label:'읽음', edited:true, note:'읽은 뒤 수정됨'});
  // 읽은 리비전이 지금보다 크면(있을 수 없지만) 수정된 것이 아니다
  assert.equal(readState({id:'a', revision:2}, reads.get('a')).kind, 'read');
  // 리비전이 빠진 자료도 읽음으로 본다
  assert.equal(readState({id:'a'}, reads.get('a')).kind, 'read');
});

test('읽음 필터: 전체 / 안 읽음 / 읽은 뒤 수정됨 / 읽음은 배타적이다', () => {
  assert.deepEqual(filterByRead(drafts, reads, 'all').map(draft => draft.id), ['a', 'b', 'c']);
  assert.deepEqual(filterByRead(drafts, reads, 'unread').map(draft => draft.id), ['c']);
  assert.deepEqual(filterByRead(drafts, reads, 'updated').map(draft => draft.id), ['b']);
  assert.deepEqual(filterByRead(drafts, reads, 'read').map(draft => draft.id), ['a']);
  assert.equal(matchesRead(drafts[1], reads.get('b'), 'unread'), false);
  assert.equal(matchesRead(drafts[1], reads.get('b'), 'read'), false);
  assert.equal(matchesRead(drafts[0], reads.get('a'), 'updated'), false);
  assert.equal(matchesRead(drafts[2], null, 'unknown'), true);
});

test('읽음 수와 칩 글자: 안 읽음·수정됨·읽음 수를 더하면 전체다', () => {
  const counts = readCounts(drafts, reads);
  assert.deepEqual(counts, {all:3, unread:1, updated:1, read:1});
  assert.equal(counts.unread + counts.updated + counts.read, counts.all);
  assert.deepEqual(readChipLabels(counts), {all:'전체', unread:'안 읽음 (1)', updated:'읽은 뒤 수정됨 (1)', read:'읽음 (1)'});
  assert.deepEqual(readChipLabels(readCounts([], reads)), {all:'전체', unread:'안 읽음 (0)', updated:'읽은 뒤 수정됨 (0)', read:'읽음 (0)'});
  assert.deepEqual(readModes, [['all', '전체'], ['unread', '안 읽음'], ['updated', '읽은 뒤 수정됨'], ['read', '읽음']]);
});

test('읽음으로 표시할 줄: 지금 글 리비전과 시각을 적는다', () => {
  assert.deepEqual(readRowFor({id:'c', revision:5}, '2026-12-30T10:00:00.000Z'),
    {draft_id:'c', read_revision:5, read_at:'2026-12-30T10:00:00.000Z'});
  assert.equal(readRowFor({id:'c', revision:5}).draft_id, 'c');
});

test('마이그레이션: 계정마다 한 줄, RLS로 자기 줄만, 글을 읽을 수 있는 계정만', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261230101000_draft_reads.sql', import.meta.url), 'utf8');
  assert.match(sql, /create table blog\.draft_reads/);
  assert.match(sql, /draft_id uuid not null references blog\.drafts\(id\) on delete cascade/);
  assert.match(sql, /user_id uuid not null default auth\.uid\(\) references auth\.users\(id\) on delete cascade/);
  assert.match(sql, /read_at timestamptz not null default now\(\)/);
  assert.match(sql, /read_revision integer not null/);
  assert.match(sql, /primary key \(draft_id, user_id\)/);
  assert.match(sql, /alter table blog\.draft_reads enable row level security/);
  assert.match(sql, /user_id = \(select auth\.uid\(\)\)/);
  assert.match(sql, /exists \(select 1 from blog\.drafts d where d\.id = draft_reads\.draft_id\)/);
  assert.doesNotMatch(sql, /grant[^;]*\bto\s+[^;]*\banon\b/);
  // 수신함 확인 상태(blog.inbox_views)를 읽거나 옮기지 않는다
  assert.doesNotMatch(sql, /(from|into|update|table)\s+blog\.inbox_views/i);
});

test('글 읽기 화면은 위와 맨 밑에 읽음 표시와 공개 버튼을 둔다', async () => {
  const reader = await readFile(new URL('../admin/features/editor/reader.js', import.meta.url), 'utf8');
  assert.match(reader, /top\.append\([^;]*readButtons\[0\]/);
  assert.match(reader, /bottom\.append\(readButtons\[1\]\)/);
  assert.match(reader, /bottom\.append\(publishButton\(\)\)/);
});

test('목록의 때는 해·월·일 두 자리 고정 포맷이라 연도와 상관없이 폭이 같다', () => {
  assert.equal(listWhen('2026-12-30T11:07:00Z'), '2026.12.30 20:07');
  assert.equal(listWhen('2025-12-31T14:59:00Z'), '2025.12.31 23:59');
  assert.equal(listWhen('2025-12-31T15:00:00Z'), '2026.01.01 00:00');
  assert.equal(listWhen('2027-01-01T00:00:00Z'), '2027.01.01 09:00');
});

// 실제 쿼리 모양을 기록하되 DB에는 접근하지 않는 Supabase 대역.
function readsClient(rows, page = () => undefined) {
  const calls = [];
  const client = {schema(name) {
    assert.equal(name, 'blog');
    return {from(name) {
      assert.equal(name, 'draft_reads');
      const call = {after:null, signal:undefined};
      calls.push(call);
      const query = {
        select(fields) { call.fields = fields; return this; },
        order(field, options) { call.order = [field, options]; return this; },
        limit(size) { call.size = size; return this; },
        gt(field, after) { assert.equal(field, 'draft_id'); call.after = after; return this; },
        abortSignal(signal) { call.signal = signal; return this; },
        then(resolve, reject) {
          return Promise.resolve().then(() => {
            const result = page(call, calls.length - 1);
            if (result !== undefined) return result;
            const ordered = [...rows].sort((a, b) => a.draft_id.localeCompare(b.draft_id));
            return {data:ordered.filter(row => !call.after || row.draft_id > call.after).slice(0, call.size ?? 1000), error:null};
          }).then(resolve, reject);
        },
      };
      return query;
    }};
  }};
  return {client, calls};
}
const readRows = count => Array.from({length:count}, (_, i) => ({
  draft_id:'post-' + String(i).padStart(5, '0'), read_revision:2, read_at:'2026-12-30T10:00:00Z',
}));

test('읽음 줄은 안정적인 ID 순서와 명시적 크기로 1000건 이후까지 누적 조회한다', async () => {
  const rows = readRows(1127), controller = new AbortController();
  const {client, calls} = readsClient([...rows].reverse());
  const found = await loadReads(client, controller.signal);
  assert.equal(found.ok, true);
  assert.deepEqual([...found.reads.values()], rows);
  assert.equal(calls.length, 8);
  for (const [i, call] of calls.entries()) {
    assert.equal(call.fields, 'draft_id,read_at,read_revision');
    assert.deepEqual(call.order, ['draft_id', {ascending:true}]);
    assert.equal(call.size, 150);
    assert.equal(call.after, i ? rows[i * 150 - 1].draft_id : null);
    assert.equal(call.signal, controller.signal, '모든 페이지에 같은 취소 신호를 전달한다');
  }
  assert.equal(matchesRead({id:rows[1100].draft_id, revision:2}, found.reads.get(rows[1100].draft_id), 'unread'), false);
});

test('읽음 줄이 없으면 성공한 빈 Map이며 취소 신호 없이도 조회한다', async () => {
  const {client, calls} = readsClient([]);
  assert.deepEqual(await loadReads(client), {ok:true, reads:new Map()});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].signal, undefined);
});

test('읽음 건수가 페이지 크기의 배수면 빈 끝 페이지까지 확인한다', async () => {
  const rows = readRows(300), {client, calls} = readsClient(rows);
  const found = await loadReads(client);
  assert.equal(found.ok, true);
  assert.equal(found.reads.size, 300);
  assert.deepEqual(calls.map(call => call.after), [null, rows[149].draft_id, rows[299].draft_id]);
});

for (const [name, failure] of [
  ['오류 응답', () => ({data:null, error:{message:'failed'}})],
  ['데이터 누락', () => ({data:null, error:null})],
  ['요청 예외', () => { throw new Error('network failed'); }],
]) {
  test(`읽음 조회 중간 페이지 실패(${name})는 일부 줄을 성공으로 돌려주지 않는다`, async () => {
    const {client, calls} = readsClient(readRows(301), (_, page) => page === 1 ? failure() : undefined);
    assert.deepEqual(await loadReads(client), {ok:false, reads:new Map()});
    assert.equal(calls.length, 2, '실패한 뒤 다음 페이지를 조회하지 않는다');
  });
}

test('이미 취소된 읽음 조회는 요청하지 않는다', async () => {
  const controller = new AbortController();
  controller.abort();
  const {client, calls} = readsClient(readRows(1));
  assert.deepEqual(await loadReads(client, controller.signal), {ok:false, reads:new Map()});
  assert.equal(calls.length, 0);
});

test('조회 중 취소되면 응답이 성공이어도 누적 결과를 버리고 다음 페이지를 요청하지 않는다', async () => {
  const controller = new AbortController();
  const {client, calls} = readsClient(readRows(451), (_, page) => {
    if (page === 1) controller.abort();
  });
  assert.deepEqual(await loadReads(client, controller.signal), {ok:false, reads:new Map()});
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.signal === controller.signal));
});

test('페이지 요청의 abort 예외도 실패 결과로 돌아온다', async () => {
  const controller = new AbortController();
  let started;
  const waiting = new Promise(resolve => { started = resolve; });
  const {client, calls} = readsClient(readRows(301), (call, page) => {
    if (page !== 1) return;
    started();
    return new Promise((resolve, reject) => {
      call.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), {once:true});
    });
  });
  const pending = loadReads(client, controller.signal);
  await waiting;
  controller.abort();
  assert.deepEqual(await pending, {ok:false, reads:new Map()});
  assert.equal(calls.length, 2);
});
