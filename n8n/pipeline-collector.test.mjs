import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const workflow = JSON.parse(readFileSync(new URL('./pipeline-collector.workflow.json', import.meta.url), 'utf8'));
const code = workflow.nodes.find(n => n.name === 'Build payload').parameters.jsCode;

// Runs the Code node the way n8n does (Run Once for All Items) with the two HTTP nodes' output.
function buildPayload(workflowPages, executionBody) {
  const outputs = {
    'List workflows': workflowPages.map(json => ({ json })),
    'List executions': [{ json: executionBody }],
  };
  const $ = name => ({ all: () => outputs[name], first: () => outputs[name][0] });
  return JSON.parse(JSON.stringify(vm.runInNewContext(`(function(){${code}\n})()`, { $ })[0].json));
}

const wf = (id, active, extra = {}) => ({
  id, active, name: 'Workflow ' + id,
  nodes: [
    { id: 'n1', name: '5분마다', type: 'n8n-nodes-base.scheduleTrigger', position: [0, 0], parameters: { token: 'PRIVATE' } },
    { id: 'n2', name: '사용량 저장', type: 'n8n-nodes-base.postgres', position: [220.4, -40], credentials: { postgres: { id: 'PRIVATE' } } },
    { id: 'n3', name: 'Sticky Note', type: 'n8n-nodes-base.stickyNote', position: [0, 200], parameters: { content: 'PRIVATE' } },
    { id: 'n4', name: 'Model', type: '@n8n/n8n-nodes-langchain.lmChatOpenAi', position: [400, 200], disabled: true },
  ],
  connections: {
    '5분마다': { main: [[{ node: '사용량 저장', type: 'main', index: 0 }, { node: '사용량 저장', type: 'main', index: 0 }]] },
    Model: { ai_languageModel: [[{ node: '사용량 저장', type: 'ai_languageModel', index: 0 }]] },
    Ghost: { main: [[{ node: '사용량 저장' }]] },
  },
  ...extra,
});

test('keeps node names, positions and edge kinds; drops parameters and credentials', () => {
  const p = buildPayload([{ data: [wf('a', true)], nextCursor: null }], { data: [] });
  const row = p.inventory[0];
  assert.deepEqual(row.nodes, [
    { id: 'n1', name: '5분마다', type: 'n8n-nodes-base.scheduleTrigger', x: 0, y: 0, disabled: false },
    { id: 'n2', name: '사용량 저장', type: 'n8n-nodes-base.postgres', x: 220, y: -40, disabled: false },
    { id: 'n4', name: 'Model', type: '@n8n/n8n-nodes-langchain.lmChatOpenAi', x: 400, y: 200, disabled: true },
  ]);
  assert.deepEqual(row.edges, [
    { from: 'n1', to: 'n2', kind: 'main' },
    { from: 'n4', to: 'n2', kind: 'ai_languageModel' },
  ]);
  assert.ok(!JSON.stringify(p).includes('PRIVATE'));
  assert.equal(p.complete, true);
});

test('pages are merged; a cut-off list is marked incomplete; archived workflows are left out', () => {
  const p = buildPayload([
    { data: [wf('a', true)], nextCursor: 'c1' },
    { data: [wf('b', false), wf('old', false, { isArchived: true })], nextCursor: 'c2' },
  ], { data: [] });
  assert.deepEqual(p.inventory.map(w => [w.workflow_id, w.active]), [['a', true], ['b', false]]);
  assert.equal(p.complete, false);
});

test('runs are kept only for listed workflows; a failed execution read still returns the inventory', () => {
  const ok = buildPayload([{ data: [wf('a', true)], nextCursor: null }], { data: [
    { id: '17', workflowId: 'a', status: 'success', mode: 'trigger', startedAt: '2026-12-19T01:00:00.000Z', stoppedAt: '2026-12-19T01:00:03.000Z', data: { password: 'PRIVATE' } },
    { id: '18', workflowId: 'other', status: 'error' },
    { id: '19', workflowId: 'a', status: 'weird', mode: 'odd' },
  ] });
  assert.deepEqual(ok.runs.map(r => [r.execution_id, r.status, r.mode]), [['17', 'success', 'trigger'], ['19', 'unknown', null]]);
  assert.ok(!JSON.stringify(ok).includes('PRIVATE'));
  const failed = buildPayload([{ data: [wf('a', true)], nextCursor: null }], { error: { message: 'timeout' } });
  assert.equal(failed.executionReadOk, false);
  assert.equal(failed.inventory.length, 1);
  assert.deepEqual(failed.runs, []);
});

test('an unreadable workflow list stops the run instead of saving an empty inventory', () => {
  assert.throws(() => buildPayload([{ message: 'Unauthorized' }], { data: [] }), /invalid n8n workflow list/);
});

test('the collector does not keep its own successful runs', () => {
  assert.equal(workflow.settings.saveDataSuccessExecution, 'none');
  assert.equal(workflow.active, false);
});
