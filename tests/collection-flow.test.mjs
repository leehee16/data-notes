import assert from 'node:assert/strict';
import {test} from 'node:test';
import {flowNodes, flowEdges, flowStages, nodePos, edgeState} from '../admin/collection-flow.js';

test('every arrow joins known boxes and points to a later stage', () => {
  const byId = new Map(flowNodes.map(n => [n.id, n]));
  for (const edge of flowEdges) {
    const a = byId.get(edge.from), b = byId.get(edge.to);
    assert.ok(a && b, edge.from + ' → ' + edge.to);
    assert.ok(b.stage > a.stage, edge.from + ' → ' + edge.to);
  }
  for (const node of flowNodes) assert.ok(node.stage < flowStages.length);
});

test('no two boxes share a place', () => {
  const seen = new Set(flowNodes.map(n => { const p = nodePos(n); return p.x + ',' + p.y; }));
  assert.equal(seen.size, flowNodes.length);
});

test('arrow state is the worst of its monitor rows', () => {
  const rows = new Map([['a', {state:'fresh'}], ['b', {state:'failed'}], ['c', {state:'delayed'}], ['d', {state:'ok'}]]);
  assert.deepEqual(edgeState({keys:['a']}, rows), {state:'fresh', tone:'good', label:'정상'});
  assert.equal(edgeState({keys:['a', 'b']}, rows).tone, 'bad');
  assert.equal(edgeState({keys:['d', 'c']}, rows).tone, 'warn');
  assert.equal(edgeState({keys:['x']}, rows).state, 'unknown');
  assert.equal(edgeState({keys:['x']}, rows, true).state, 'loading');
  assert.deepEqual(edgeState({keys:[]}, rows), {state:'none', tone:'none', label:'관제 없음'});
});
