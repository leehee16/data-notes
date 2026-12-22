import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dbMonitorRow} from '../admin/features/collection/db-monitor.js';

const now = Date.parse('2026-01-01T00:00:00Z');
const ago = m => new Date(now - m * 60000).toISOString();
const st = r => dbMonitorRow(r, 'hojin-dw', now).state;

test('cron job states from the last run', () => {
  assert.equal(st({kind:'job', active:true, status:'succeeded', ok:true, last_at:ago(5), every_minutes:10}), 'fresh');
  assert.equal(st({kind:'job', active:true, status:'succeeded', ok:true, last_at:ago(25), every_minutes:10}), 'delayed');
  assert.equal(st({kind:'job', active:true, status:'succeeded', ok:true, last_at:ago(40), every_minutes:10}), 'stale');
  assert.equal(st({kind:'job', active:true, status:'failed', ok:false, last_at:ago(1), every_minutes:10}), 'failed');
  assert.equal(st({kind:'job', active:true, status:'succeeded', ok:false, last_at:ago(1), every_minutes:1}), 'failed');
  assert.equal(st({kind:'job', active:true, status:'running', ok:false, last_at:ago(1), every_minutes:1}), 'running');
  assert.equal(st({kind:'job', active:false, status:'succeeded', ok:true, last_at:ago(1)}), 'inactive');
  assert.equal(st({kind:'job', active:true, status:null, ok:null, last_at:null, every_minutes:10}), 'missing');
});

test('table freshness', () => {
  assert.equal(st({kind:'table', active:true, ok:true, last_at:ago(600), every_minutes:720}), 'fresh');
  assert.equal(st({kind:'table', active:true, ok:true, last_at:ago(3000)}), 'recorded');
  assert.equal(st({kind:'table', active:true, ok:true, last_at:null}), 'missing');
  const row = dbMonitorRow({key:'k', kind:'job', name:'n', active:true, status:'failed', ok:false, detail:'boom', last_at:ago(1)}, 'hojin-apps', now);
  assert.equal(row.source, 'hojin-apps');
  assert.equal(row.detail, 'boom');
  assert.equal(row.pipeline, null);
});
