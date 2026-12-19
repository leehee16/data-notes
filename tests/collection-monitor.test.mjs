import assert from 'node:assert/strict';
import {test} from 'node:test';
import {modelCollectionSources} from '../admin/model-collection-source.js';

const now = Date.parse('2026-01-01T00:00:00Z');
const row = (provider,minutes,window) => ({
  provider, window_minutes:window, remaining_pct:0,
  checked_at:new Date(now-minutes*60000).toISOString(),
});
const state = (rows, loaded=true, busy=false) =>
  modelCollectionSources(rows, loaded, busy, now).map(({state})=>state);

test('one latest timestamp per provider, quota independent', () => {
  const rows = [row('openai',120,300),row('openai',45,10080),row('anthropic',46,300),row('unconfigured',1,1)];
  const sources = modelCollectionSources(rows, true, false, now);
  assert.equal(sources.length,2);
  assert.equal(sources[0].checkedAt,now-45*60000);
  assert.deepEqual(state(rows),['fresh','delayed']);
  assert.deepEqual(state([row('openai',90),row('anthropic',91)]),['delayed','stale']);
});

test('loading, read failure, absent rows and invalid timestamps differ', () => {
  assert.deepEqual(state([],false,true),['loading','loading']);
  assert.deepEqual(state([],false,false),['unknown','unknown']);
  assert.deepEqual(state([]),['missing','missing']);
  assert.deepEqual(state([{provider:'openai',checked_at:'invalid'},row('anthropic',-1)]),['unknown','unknown']);
});
