import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allEntries, byDay, dayHeading, dayName, factRows, filterEntries, groupDays, hasStory, isFutureDay, kindName,
  pageDays, periodStart, tagNamesByTask, taskDays, usedTags, writerSeqs,
} from '../admin/features/worklog/worklog-logic.js';

const task = (over = {}) => ({
  id:'t1', number:243, writer:'pickle', title:'로고 움직임', recorded_at:'2026-12-29T02:00:00+00:00',
  epic:{name:'작업 공간'}, tags:['디자인'], log_entry:[], request:[], fact:[], ...over,
});
const line = (owner, log_date, result, extra = {}) => ({log_date, result, task:owner, ...extra});

test('날짜별 줄은 날마다 묶고, 같은 날은 늦게 적은 일이 먼저', () => {
  const item = (id, log_date, recorded_at) => ({log_date, task:{id, recorded_at}});
  const entries = [item(1, '2026-12-29', '2026-12-29T01:00:00+00:00'), item(2, '2026-12-29', '2026-12-29T02:00:00+00:00'), item(1, '2026-12-28', '2026-12-29T01:00:00+00:00')];
  assert.deepEqual(byDay(entries).map(([day, lines]) => [day, lines.map(entry => entry.task.id)]), [['2026-12-29', [2, 1]], ['2026-12-28', [1]]]);
  assert.deepEqual(taskDays({log_entry:[{log_date:'2026-12-29'}, {log_date:'2026-12-28'}]}).map(day => day.log_date), ['2026-12-28', '2026-12-29']);
  assert.equal(dayName('2026-12-09', new Date('2026-12-29T00:00:00')), '12월 9일');
  assert.equal(dayName('2025-12-31', new Date('2026-12-29T00:00:00')), '2025년 12월 31일');
});
test('바로잡힌 팩트는 남겨 두고 표시만 한다', () => {
  const rows = factRows([{id:2, kind:'corrected', corrects_id:1}, {id:1, kind:'answered', corrects_id:null}]);
  assert.deepEqual(rows.map(row => [row.id, row.replaced, kindName(row.kind)]), [[1, true, '답변'], [2, false, '정정']]);
});
test('요구사항, 팩트, 배울 것이 있는 일만 글 표시', () => {
  assert.equal(hasStory({request:[], fact:[], log_entry:[{lesson:null, better_ask:null}]}), false);
  assert.equal(hasStory({request:[], fact:[{id:1}]}), true);
  assert.equal(hasStory({request:[], fact:[], log_entry:[{lesson:null}, {lesson:'확인한다'}]}), true);
});
test('미래 날짜 기록만 예약으로 본다 (한국 날짜 기준)', () => {
  const now = new Date('2026-12-29T15:30:00Z'); // 한국 12월 30일 00:30
  assert.equal(isFutureDay('2026-12-30', now), false);
  assert.equal(isFutureDay('2026-12-31', now), true);
  assert.equal(isFutureDay('2026-12-29', now), false);
});

test('검색: 제목·그날 결과·요구사항·팩트 대상·에픽·태그·번호, 띄어쓰기 무시', () => {
  const now = new Date('2026-12-30T03:00:00Z');
  const entries = [
    line(task({request:[{quote:'고개를 돌리게'}], fact:[{subject:'PR 번호'}]}), '2026-12-29', '로고를 올렸다'),
    line(task({id:'t2', number:7, writer:'muse', title:'ＡＢＣ 색 고르기', epic:{name:'모양'}, tags:['색']}), '2026-12-28', '팔레트를 정했다'),
  ];
  const found = query => filterEntries(entries, {query}, now).map(entry => entry.log_date);
  assert.deepEqual(found('로고'), ['2026-12-29']);
  assert.deepEqual(found('올렸'), ['2026-12-29']);
  assert.deepEqual(found('고개를돌리게'), ['2026-12-29']);
  assert.deepEqual(found('PR번호'), ['2026-12-29']);
  assert.deepEqual(found('작업공간'), ['2026-12-29']);
  assert.deepEqual(found('디자인'), ['2026-12-29']);
  assert.deepEqual(found('#디자인'), ['2026-12-29']);
  assert.deepEqual(found('#243'), ['2026-12-29']);
  assert.deepEqual(found('243'), ['2026-12-29']);
  assert.deepEqual(found('#24'), []);
  assert.deepEqual(found('abc'), ['2026-12-28']);
  assert.deepEqual(found('로고 색'), []);
  assert.deepEqual(found('#'), ['2026-12-29', '2026-12-28']);
});
test('검색: 결과 낱말이 한 날에만 있으면 그날 줄만 남는다', () => {
  const owner = task({id:'t3', number:8, title:'이어지는 일', log_entry:[
    {log_date:'2026-12-29', result:'첫날 결과'},
    {log_date:'2026-12-28', result:'둘째날 결과'},
  ]});
  const entries = allEntries([owner]);
  assert.deepEqual(entries.map(entry => [entry.log_date, entry.result, entry.task.id]), [['2026-12-29', '첫날 결과', 't3'], ['2026-12-28', '둘째날 결과', 't3']]);
  assert.deepEqual(filterEntries(entries, {query:'첫날'}, new Date('2026-12-30T03:00:00Z')).map(entry => entry.log_date), ['2026-12-29']);
});

test('필터: 작성자·에픽·태그·글·기간', () => {
  const now = new Date('2026-12-30T03:00:00Z'); // 한국 12월 30일 낮
  const entries = [
    line(task({id:'a', writer:'pickle', epic:{name:'작업 공간'}, tags:['디자인', 'UI'], request:[{quote:'요청'}]}), '2026-12-30', '오늘'),
    line(task({id:'b', writer:'muse', epic:{name:'모양'}, tags:['색']}), '2026-12-24', '7일째'),
    line(task({id:'c', writer:'pickle', epic:null, tags:[], log_entry:[{lesson:'배운 것'}]}), '2026-12-23', '따로 적은 결과'),
    line(task({id:'d', writer:'dot', epic:null, tags:[]}), '2026-12-01', '30일째'),
    line(task({id:'e', writer:'dot', epic:null, tags:[]}), '2026-11-30', '31일째'),
    line(task({id:'f', writer:'dot', epic:null, tags:[]}), '2026-12-31', '예약'),
  ];
  const dates = (filters) => filterEntries(entries, filters, now).map(entry => entry.task.id);
  assert.deepEqual(dates({writer:'pickle'}), ['a', 'c']);
  assert.deepEqual(dates({epic:'작업공간'}), ['a']);
  assert.deepEqual(dates({tag:'ui'}), ['a']);
  assert.deepEqual(dates({hasStory:true}), ['a', 'c']);
  assert.deepEqual(dates({period:'7'}), ['a', 'b']);
  assert.deepEqual(dates({period:'30'}), ['a', 'b', 'c', 'd']);
  assert.deepEqual(dates({period:'all'}), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.deepEqual(dates({writer:'pickle', query:'따로', period:'all'}), ['c']);
  assert.equal(periodStart('7', now), '2026-12-24');
  assert.equal(periodStart('30', now), '2026-12-01');
  assert.equal(periodStart('all', now), null);
});

test('날짜 묶음은 늦은 날부터, 헤더에 그날 건수를 적는다', () => {
  const entries = [
    line(task({id:'a', recorded_at:'2026-12-29T01:00:00+00:00'}), '2026-12-29', '하나'),
    line(task({id:'b', recorded_at:'2026-12-29T02:00:00+00:00'}), '2026-12-29', '둘'),
    line(task({id:'c', recorded_at:'2026-12-28T02:00:00+00:00'}), '2026-12-28', '셋'),
  ];
  const groups = groupDays(entries);
  assert.deepEqual(groups.map(group => [group.day, group.count, group.lines.map(entry => entry.task.id)]), [['2026-12-29', 2, ['b', 'a']], ['2026-12-28', 1, ['c']]]);
  assert.equal(dayHeading('2026-12-29', 2, new Date('2026-12-30T03:00:00Z')), '12월 29일 · 2건');
});

test('쪽 나눔은 하루를 쪼개지 않고 날짜 경계에서 끊는다', () => {
  const group = (day, count) => ({day, lines:new Array(count).fill({}), count});
  assert.deepEqual(pageDays([group('d1', 20), group('d2', 12), group('d3', 5)], 30).map(page => page.map(one => one.day)), [['d1'], ['d2', 'd3']]);
  assert.deepEqual(pageDays([group('d1', 30), group('d2', 1)], 30).map(page => page.map(one => one.day)), [['d1'], ['d2']]);
  assert.deepEqual(pageDays([group('d1', 40), group('d2', 5)], 30).map(page => page.map(one => one.day)), [['d1'], ['d2']]);
  assert.deepEqual(pageDays([], 30), []);
});

test('태그 연결과 자주 쓰는 태그 순서', () => {
  const map = tagNamesByTask([{task_id:'t1', tag_id:'x'}, {task_id:'t1', tag_id:'y'}, {task_id:'t2', tag_id:'x'}],
    [{id:'x', name:'UI'}, {id:'y', name:'디자인'}]);
  assert.deepEqual(map.get('t1'), ['UI', '디자인']);
  assert.equal(map.get('t2')[0], 'UI');
  assert.deepEqual(usedTags([{tags:['UI', '디자인']}, {tags:['UI']}, {tags:['색']}]), ['UI', '디자인', '색']);
});

test('작성자별 순번은 첫 날짜가 이른 일부터, 같은 날이면 번호가 작은 일부터', () => {
  const made = (id, number, writer, ...days) => task({id, number, writer, log_entry:days.map(log_date => ({log_date}))});
  const seqs = writerSeqs([
    made('late', 1, 'claude', '2026-12-29'),
    made('long', 9, 'claude', '2026-12-30', '2026-12-20'),
    made('same-b', 5, 'claude', '2026-12-28'),
    made('same-a', 3, 'claude', '2026-12-28'),
    made('other', 2, 'muse', '2026-12-25'),
    made('empty', 4, 'muse'),
  ]);
  assert.deepEqual(['long', 'same-a', 'same-b', 'late', 'other', 'empty'].map(id => seqs.get(id)), [1, 2, 3, 4, 1, 2]);
});
