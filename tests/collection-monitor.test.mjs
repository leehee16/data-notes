import assert from 'node:assert/strict';
import {test} from 'node:test';
import {modelCollectionSources} from '../admin/features/collection/model-collection-source.js';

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

import {pipelineCollectionSources, orderCollectionRows} from '../admin/features/collection/collection-sources.js';

const ago = minutes => new Date(now - minutes * 60000).toISOString();
const job = (source_id, workflow_id, extra = {}) => ({source_id, workflow_id, name:workflow_id, active:true, expected_every_minutes:null, ...extra});
const runs = entries => new Map(entries.map(([source, workflow, run]) => [source + '\u0000' + workflow, run]));

test('pipeline jobs from every source share one status model', () => {
  const rows = pipelineCollectionSources({
    inventory:[
      job('home-systemd','ha-export',{expected_every_minutes:1440}),
      job('home-systemd','late',{expected_every_minutes:1440}),
      job('home-n8n','quota'),
      job('home-n8n','broken'),
      job('home-n8n','never'),
      job('home-n8n','off',{active:false}),
    ],
    latest:runs([
      ['home-systemd','ha-export',{status:'success',started_at:ago(61),stopped_at:ago(60)}],
      ['home-systemd','late',{status:'success',started_at:ago(3000),stopped_at:ago(3000)}],
      ['home-n8n','quota',{status:'success',started_at:ago(20),stopped_at:ago(20)}],
      ['home-n8n','broken',{status:'error',started_at:ago(5),stopped_at:ago(5)}],
    ]),
    syncSources:[{source_id:'home-n8n',last_seen_at:ago(4)},{source_id:'home-systemd',last_seen_at:ago(60)}],
  }, now);
  assert.deepEqual(rows.map(r => [r.name, r.source, r.state]), [
    ['ha-export','홈서버','fresh'], ['late','홈서버','delayed'], ['quota','n8n','ok'],
    ['broken','n8n','failed'], ['never','n8n','missing'], ['off','n8n','inactive'],
  ]);
  assert.equal(rows[0].checkedAt, now - 60 * 60000);
});

test('a silent n8n collector marks its jobs as delayed, and problems sort first', () => {
  const rows = pipelineCollectionSources({
    inventory:[job('home-n8n','quota')],
    latest:runs([['home-n8n','quota',{status:'success',started_at:ago(1),stopped_at:ago(1)}]]),
    syncSources:[{source_id:'home-n8n',last_seen_at:ago(12)}],
  }, now);
  assert.equal(rows[0].state, 'delayed');
  const order = orderCollectionRows([
    {name:'b', state:'fresh'}, {name:'a', state:'ok'}, {name:'c', state:'failed'}, {name:'d', state:'stale'},
  ]).map(r => r.name);
  assert.deepEqual(order, ['c','d','b','a']);
});

test('a canceled or waiting latest run is not shown as healthy, and the last success stays (#65)', () => {
  const inventory = [job('home-systemd','five',{expected_every_minutes:5})];
  const success = {status:'success', started_at:ago(5), stopped_at:ago(5)};
  for (const status of ['canceled', 'waiting']) {
    const [row] = pipelineCollectionSources({inventory, latest:runs([['home-systemd','five',{status, started_at:ago(1), stopped_at:ago(1)}]]),
      lastSuccess:runs([['home-systemd','five',success]])}, now);
    assert.equal(row.state, status);
    assert.equal(row.successAt, now - 5 * 60000);
    assert.equal(row.run.status, status);
  }
  // 마지막 성공이 오래됐으면 새로 취소돼도 지연이 풀리지 않는다.
  const [late] = pipelineCollectionSources({inventory, latest:runs([['home-systemd','five',{status:'canceled', started_at:ago(1), stopped_at:ago(1)}]]),
    lastSuccess:runs([['home-systemd','five',{status:'success', started_at:ago(60), stopped_at:ago(60)}]])}, now);
  assert.equal(late.state, 'stale');
  // 최근 실행이 실패해도 이전 성공 시각은 남는다.
  const [failed] = pipelineCollectionSources({inventory, latest:runs([['home-systemd','five',{status:'error', started_at:ago(1), stopped_at:ago(1)}]]),
    lastSuccess:runs([['home-systemd','five',success]])}, now);
  assert.equal(failed.state, 'failed');
  assert.equal(failed.successAt, now - 5 * 60000);
});

import {orderByLatest, stateText} from '../admin/features/collection/collection-sources.js';

test('rows show how long ago, with a word only for problems, newest first', () => {
  const at = minutes => now - minutes * 60000;
  assert.equal(stateText({state:'fresh', checkedAt:at(0)}, now), '방금');
  assert.equal(stateText({state:'ok', checkedAt:at(3)}, now), '3분 전');
  assert.equal(stateText({state:'stale', checkedAt:at(5), successAt:at(180)}, now), '지연 · 3시간 전');
  assert.equal(stateText({state:'failed', checkedAt:at(5), successAt:at(3000)}, now), '실패 · 5분 전');
  assert.equal(stateText({state:'missing', checkedAt:null}, now), '기록 없음');
  const order = orderByLatest([
    {name:'old', state:'stale', checkedAt:at(3000)}, {name:'none', state:'missing', checkedAt:null},
    {name:'new', state:'fresh', checkedAt:at(1)}, {name:'mid', state:'failed', checkedAt:at(30)},
  ]).map(r => r.name);
  assert.deepEqual(order, ['new','mid','old','none']);
});

import {filterRows, sortRows} from '../admin/features/collection/collection-sources.js';

test('the collection page sorts and filters rows', () => {
  const rows = [
    {name:'b', source:'n8n', state:'fresh', checkedAt:now - 60000},
    {name:'a', source:'hojin-dw', state:'failed', checkedAt:now - 120000},
    {name:'c', source:'hojin-dw', state:'missing', checkedAt:null},
  ];
  const names = list => list.map(r => r.name);
  assert.deepEqual(names(sortRows(rows, 'problem')), ['a','c','b']);
  assert.deepEqual(names(sortRows(rows, 'latest')), ['b','a','c']);
  assert.deepEqual(names(sortRows(rows, 'oldest')), ['a','b','c']);
  assert.deepEqual(names(sortRows(rows, 'name')), ['a','b','c']);
  assert.deepEqual(names(filterRows(rows, {source:'hojin-dw'})), ['a','c']);
  assert.deepEqual(names(filterRows(rows, {state:'ok'})), ['b']);
  assert.deepEqual(names(filterRows(rows, {source:'hojin-dw', state:'problem'})), ['a','c']);
});
