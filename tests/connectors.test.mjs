import assert from 'node:assert/strict';
import {test} from 'node:test';
import {connectorView, sortViews, kstDay, ageText, everyText} from '../admin/features/collection/connectors-logic.js';

const today = '2026-01-20';
const row = extra => ({name:'출처', method:'manual', ...extra});

test('직접 적은 날짜는 주기를 넘기면 주기 지남', () => {
  assert.equal(connectorView(row({last_data_on:'2026-01-13', every_days:7}), null, today).state, 'fresh');
  assert.equal(connectorView(row({last_data_on:'2026-01-12', every_days:7}), null, today).state, 'late');
  assert.equal(connectorView(row({last_data_on:'2026-01-12'}), null, today).state, 'recorded');
  assert.equal(connectorView(row({every_days:7}), null, today).state, 'nodate');
});

test('DB 출처는 한국 날짜로 읽고, 못 읽으면 확인 못함', () => {
  const view = connectorView(row({data_key:'naver_mail', last_data_on:'2020-01-01', every_days:1}), {naver_mail:'2026-01-19T16:00:00Z'}, today);
  assert.equal(view.date, '2026-01-20');
  assert.equal(view.age, 0);
  assert.equal(view.state, 'fresh');
  assert.equal(connectorView(row({data_key:'naver_mail'}), null, today).state, 'unknown');
  assert.equal(connectorView(row({data_key:'naver_mail'}), {naver_mail:null}, today).state, 'nodate');
  assert.equal(kstDay('2025-12-31T15:00:00Z'), '2026-01-01');
});

test('정렬과 표시 글', () => {
  const views = ['2026-01-05', null, '2026-01-10'].map((date, i) => ({date, row:{name:String(i)}}));
  assert.deepEqual(sortViews(views, 'old').map(v => v.date), [null, '2026-01-05', '2026-01-10']);
  assert.deepEqual(sortViews(views, 'new').map(v => v.date), ['2026-01-10', '2026-01-05', null]);
  assert.equal(ageText(0), '오늘');
  assert.equal(ageText(3), '3일 전');
  assert.equal(everyText(1), '매일');
  assert.equal(everyText(null), '—');
});
