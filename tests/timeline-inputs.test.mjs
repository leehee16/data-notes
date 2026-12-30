import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fromDrafts, fromInbox, fromManualOrders, fromThings, fromTracker, fromClipboard, mergeEvents} from '../admin/features/timeline/timeline-events.js';
import {inputReader, matchesInput} from '../admin/features/timeline/timeline-inputs.js';

const at = '2026-12-29T15:00:00Z';
test('같은 글의 작성, 공개, 읽음 처리는 다른 일이다', () => {
  const row = {id:'a', writer:'claude', writers:{name:'클로드'}, created_at:at,
    publications:{published_at:'2026-12-30T01:00:00Z'}, viewed_at:'2026-12-30T03:00:00Z'};
  const events = mergeEvents(fromDrafts([row]), fromDrafts([row], 'published'), fromInbox([row]), fromInbox([row]));
  assert.deepEqual(events.map(e => [e.actor, e.kind, e.at]), [
    ['other', 'draft', at], ['other', 'published', row.publications.published_at], ['mine', 'post_view', row.viewed_at],
  ]);
  assert.equal(events[0].origin, '클로드');
  assert.equal(events[0].mode, 'unknown');
  assert.equal(fromDrafts([{...row, writer:'hojin'}])[0].actor, 'mine');
  assert.equal(fromDrafts([{...row, writer:null}])[0].actor, 'unknown');
  assert.equal(fromDrafts([{...row, is_planned:true}]).length, 0);
});

test('같은 주제의 직접·자동 기록을 모두 내 활동으로 보고 기록일에 연결한다', () => {
  const row = {tracker_id:'g', category_id:'a&b', record_date:'2026-12-29'};
  const rows = fromTracker([{...row,id:1,source_id:null},
    {...row,id:2,source_id:'s',occurred_at:at,occurred_at_estimated:true}, {...row,id:3}]);
  assert.deepEqual(rows.map(e => e.mode), ['manual','auto','unknown']);
  assert.equal(rows[1].day, '2026-12-30');
  assert.equal(rows[1].estimated, true);
  assert.equal(rows[0].href, rows[1].href);
  assert.equal(rows[1].href, '/trackers/?tracker=g&topic=a%26b&date=2026-12-29');
  assert.deepEqual(rows.filter(e => matchesInput(e, 'mine', 'auto')), [rows[1]]);
  assert.equal(rows.filter(e => matchesInput(e, 'mine', '')).length, 3);
  assert.equal(rows.filter(e => matchesInput(e, 'other', '')).length, 0);
});

test('직접 주문은 입력 시각에 놓고 구매일은 보존한다', () => {
  const [e] = fromManualOrders([{manual_order_id:3, product_name:'책', ordered_on:'2026-12-01', entered_at:at}]);
  assert.equal(e.day, '2026-12-30');
  assert.equal(e.detail, '구매일 2026-12-01');
  assert.equal(e.href, '/purchases/?order=manual-3');
  assert.ok(matchesInput(e, 'mine', 'manual'));
});

test('브라우저 입력과 출처 미상을 구분하고 파일 경로는 드러내지 않는다', () => {
  const item = {created_at:at, file_path:'private'};
  const events = fromClipboard([{...item,id:1,source:'mobile_web'}, {...item,id:2}]);
  assert.deepEqual(events.map(e => [e.mode,e.title]), [['manual','첨부 파일'],['unknown','첨부 파일']]);
});

test('허용한 메뉴만 읽고 공개 글 한 곳이 실패해도 다른 입력은 남는다', async () => {
  const calls = [];
  const client = {schema(schema) {
    assert.equal(schema, 'blog');
    return {from(name) {
      calls.push(name);
      return {
        select(fields) { this.fields = fields; return this; },
        eq() {return this;}, is() {return this;}, order() {return this;}, range() {return this;},
        gte(key) {this.key = key; return this;}, lt() {return this;},
        abortSignal() {
          if (this.key === 'publications.published_at') return {error:new Error('failed')};
          return {data:[{id:1,created_at:at,viewed_at:at}]};
        },
      };
    }};
  }};
  const read = areas => inputReader(client, 'owner', new Set(areas))('2026-12-01','2027-01-01');
  assert.deepEqual(await read([]), {rows:[], errors:[]});
  const result = await read(['editor']);
  assert.deepEqual(calls, ['drafts','drafts']);
  assert.deepEqual(result.errors, ['공개 글']);
  assert.equal(result.rows.length, 1);
  assert.deepEqual((await read(['editor','dashboard'])).rows.map(e => e.kind), ['draft','post_view']);
});

test('물건 기록은 연결된 물건 수와 무관하게 한 건이고 이전 사실의 주체와 정밀도를 유지한다', () => {
  const fact = {fact_id:3, life_event_id:null, date:at, object:{name:'수리'}, fact_link:[{},{}]};
  const [one, old] = fromThings([fact, {...fact, fact_id:4, life_event_id:5, date:'2026-12',
    date_lo:'2026-12-01', date_precision:'month', condition:{by:'other'}}]);
  assert.equal(one.day, '2026-12-30');
  assert.ok(matchesInput(one, 'mine', 'manual'));
  assert.equal(old.precision, 'month');
  assert.ok(matchesInput(old, 'other', 'unknown'));
});
