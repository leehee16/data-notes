import assert from 'node:assert/strict';
import {test} from 'node:test';
import {flowNodes, flowEdges, layoutFlow, flowNodeState} from '../admin/features/collection/collection-flow.js';

test('every edge joins known nodes and points to a later column', () => {
  const ids = new Set(flowNodes.map(n => n.id));
  const {pos} = layoutFlow();
  for (const [from, to] of flowEdges) {
    assert.ok(ids.has(from) && ids.has(to), from + ' → ' + to);
    assert.ok(pos.get(to).x > pos.get(from).x, from + ' → ' + to);
  }
});

test('no two boxes share a place', () => {
  const {pos} = layoutFlow();
  const seen = new Set([...pos.values()].map(p => p.x + ',' + p.y));
  assert.equal(seen.size, flowNodes.length);
});

test('node state comes from the monitor row with the same key', () => {
  const rows = new Map([['dw-job:mail-to-orders', {state:'failed'}]]);
  assert.deepEqual(flowNodeState({kind:'job', key:'dw-job:mail-to-orders'}, rows), {state:'failed', label:'최근 실행 실패'});
  assert.equal(flowNodeState({kind:'job', key:'dw-job:none'}, rows).state, 'unknown');
  assert.equal(flowNodeState({kind:'job', key:'dw-job:none'}, rows, true).state, 'loading');
  assert.equal(flowNodeState({kind:'job'}, rows).label, '관제 없음');
  assert.equal(flowNodeState({kind:'source'}, rows).label, '바깥 원천');
});
