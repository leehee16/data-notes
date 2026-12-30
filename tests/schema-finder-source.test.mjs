import test from 'node:test';
import assert from 'node:assert/strict';
import { finderSource } from '../admin/features/schema/finder-source.js';

const structure = name => ({tables:[{id:name + '.t', schema:name}], links:[], flow:null});

test('고른 프로젝트를 읽지 못했으면 다른 프로젝트의 구조를 대신 넘기지 않는다', () => {
  const projects = [{key:'hojin-dw'}, {key:'hojin-apps'}];
  const ready = new Map([['hojin-apps', structure('hojin-apps')]]);
  assert.equal(finderSource(projects, ready, 'hojin-dw'), null, 'hojin-apps만 읽었으면 hojin-dw를 고른 화면에 넘길 것이 없다');
  assert.deepEqual(finderSource(projects, ready, 'hojin-apps').map(project => project.key), ['hojin-apps']);
  assert.equal(finderSource(projects, new Map(), 'hojin-dw'), null);
});

test('고른 프로젝트를 읽었으면 읽은 프로젝트의 구조를 함께 넘긴다', () => {
  const projects = [{key:'hojin-dw'}, {key:'hojin-apps'}];
  const ready = new Map([['hojin-dw', structure('hojin-dw')]]);
  assert.deepEqual(finderSource(projects, ready, 'hojin-dw').map(project => project.key), ['hojin-dw']);
  ready.set('hojin-apps', structure('hojin-apps'));
  assert.deepEqual(finderSource(projects, ready, 'hojin-dw').map(project => project.key), ['hojin-dw', 'hojin-apps']);
  assert.deepEqual(finderSource(projects, ready, 'hojin-apps').find(project => project.key === 'hojin-apps').tables, ready.get('hojin-apps').tables);
});
