// 글 읽음 상태(#311): 안 읽음·읽음·읽은 뒤 수정됨의 셈, 필터, 건수.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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

test('목록의 때는 날짜와 시간, 올해가 아니면 해를 붙인다', () => {
  const now = new Date('2026-12-30T12:00:00Z');
  assert.equal(listWhen('2026-12-30T11:07:00Z', now), '12. 30. 20:07');
  assert.equal(listWhen('2025-12-31T14:59:00Z', now), '2025. 12. 31. 23:59');
  assert.equal(listWhen('2025-12-31T15:00:00Z', now), '1. 1. 00:00');
});
