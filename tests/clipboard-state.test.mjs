import test from 'node:test';
import assert from 'node:assert/strict';
import { insightState, pickableCategories } from '../admin/features/clipboard/clipboard-insight.js';

test('분류 전·AI 정리 중·정리됨 상태를 구분한다', () => {
  assert.equal(insightState(null), 'waiting');
  assert.equal(insightState({status:'unsorted'}), 'unsorted');
  assert.equal(insightState({status:'ai_requested'}), 'ai');
  assert.equal(insightState({status:'processing', ai_requested_at:'2026-12-22T03:00:00Z'}), 'ai');
  assert.equal(insightState({status:'processing'}), 'waiting');
  assert.equal(insightState({status:'failed'}), 'failed');
  assert.equal(insightState({status:'done', source:'manual'}), 'done');
});

test('사람이 고르는 종류에 잡음은 없다', () => {
  assert.ok(!pickableCategories.includes('test'));
  assert.ok(pickableCategories.includes('note'));
});
