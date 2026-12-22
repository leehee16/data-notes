import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {flowFromRows, nodePos, edgeState} from '../admin/features/collection/collection-flow.js';

// 마이그레이션에 넣은 첫 내용을 그대로 읽어 표 줄처럼 만든다.
const sql = readFileSync(new URL('../_supabase/migrations/20261222023815_pipeline_flow_map.sql', import.meta.url), 'utf8');
const nodeRows = [...sql.matchAll(/\('([a-z-]+)', '([^']+)', '([^']*)', (\d), ([\d.]+)\)/g)]
  .map(m => ({node_id:m[1], name:m[2], detail:m[3], stage:+m[4], row_pos:+m[5]}));
const edgeRows = [...sql.matchAll(/\('([a-z-]+)', '([a-z-]+)', '([^']+)', '([^']+)', array\[([^\]]*)\]/g)]
  .map(m => ({from_node:m[1], to_node:m[2], runner:m[3], name:m[4], monitor_keys:[...m[5].matchAll(/'([^']+)'/g)].map(k => k[1])}));

test('seed arrows join seed boxes, point to a later stage and name what moves them', () => {
  assert.equal(nodeRows.length, 14);
  assert.equal(edgeRows.length, 9);
  const {nodes, edges} = flowFromRows(nodeRows, edgeRows);
  assert.equal(edges.length, edgeRows.length);
  const byId = new Map(nodes.map(n => [n.id, n]));
  for (const e of edges) {
    assert.ok(byId.get(e.to).stage > byId.get(e.from).stage, e.from + ' → ' + e.to);
    assert.ok(e.runner && e.name);
  }
  const places = new Set(nodes.map(n => { const p = nodePos(n); return p.x + ',' + p.y; }));
  assert.equal(places.size, nodes.length);
});

test('arrows to missing boxes are dropped', () => {
  const {edges} = flowFromRows([{node_id:'a', name:'A', stage:0, row_pos:0}], [{from_node:'a', to_node:'b', runner:'n8n', name:'x', monitor_keys:[]}]);
  assert.equal(edges.length, 0);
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
