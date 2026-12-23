import test from 'node:test';
import assert from 'node:assert/strict';
import {claudeWindow, modelLimits, usageSources} from '../admin/features/collection/quota-logic.js';

const row = (extra = {}) => ({provider:'anthropic', window_minutes:10080, remaining_pct:95.9, severity:'normal', locked_reason:null, ...extra});

test('한도 창은 Claude 행만 보고, 새 열이 비어 있어도 그대로 그린다', () => {
  const rows = [{provider:'openai', window_minutes:10080, remaining_pct:5}, row({severity:undefined, locked_reason:undefined})];
  const week = claudeWindow(rows, 10080);
  assert.equal(week.remaining, 95.9);
  assert.equal(week.warn, false);
  assert.equal(week.locked, null);
  assert.deepEqual(claudeWindow(rows, 300), {row:null, remaining:null, locked:null, warn:false});
  assert.deepEqual(usageSources(rows[1]), []);
  assert.deepEqual(modelLimits(rows[1]), []);
  assert.deepEqual(usageSources(null), []);
});

test('적게 남았거나 상태가 normal이 아니거나 막히면 주의로 표시한다', () => {
  assert.equal(claudeWindow([row({remaining_pct:20})], 10080).warn, true);
  assert.equal(claudeWindow([row({severity:'warning'})], 10080).warn, true);
  const locked = claudeWindow([row({locked_reason:'weekly_limit'})], 10080);
  assert.equal(locked.warn, true);
  assert.equal(locked.locked, 'weekly_limit');
});

test('출처는 쓴 양 중의 비율로, 0%는 빼고 많이 쓴 순서로 나온다', () => {
  const sources = usageSources(row({usage_breakdown:{
    chat:{name:'Chats', pct_of_limit:0, pct_of_usage:0},
    claude_code:{name:'Claude Code', pct_of_limit:0, pct_of_usage:5},
    claude_duet:{name:'Claude Duet', pct_of_limit:5, pct_of_usage:95},
    fresh:{name:'New app', pct_of_limit:0, pct_of_usage:1},
    broken:null,
  }}));
  assert.deepEqual(sources.map(s => [s.name, s.share]), [['Claude Duet',95],['Claude Code',5],['New app',1]]);
});

test('모델별 한도는 남은 %로 나오고, 값이 깨진 항목은 뺀다', () => {
  assert.deepEqual(modelLimits(row({scoped_limits:[
    {key:'fable', name:'Fable', severity:'normal', used_pct:0, remaining_pct:100, allowance_pct_of_window:50},
    {key:'low', name:'Low', severity:'normal', remaining_pct:12},
    {key:'bad', name:'Bad'}, null,
  ]})), [{name:'Fable', remaining:100, warn:false}, {name:'Low', remaining:12, warn:true}]);
});
