// 대시보드 카드의 페이드: 실제로 넘칠 때만 표시한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { markFades, scrollEdges } from '../admin/features/dashboard/fade.js';

test('스크롤은 더 있는 쪽 가장자리만 표시한다', () => {
  const at = (scrollTop, scrollHeight = 300) => scrollEdges({scrollTop, clientHeight:100, scrollHeight});
  assert.equal(at(0, 100), '');
  assert.equal(at(0), 'bottom');
  assert.equal(at(50), 'top bottom');
  assert.equal(at(200), 'top');
});

test('넘친 글에만 표시하고, 다시 들어맞으면 지운다', () => {
  const {document} = new JSDOM('<div class="workspace-tile"><span class="vault-widget-title"></span><span class="notif-text"><b></b></span></div>').window;
  const line = document.querySelector('.vault-widget-title'), block = document.querySelector('b');
  const size = (node, values) => { for (const [key, value] of Object.entries(values)) Object.defineProperty(node, key, {value, configurable:true}); };
  size(line, {scrollWidth:200, clientWidth:100});
  size(block, {scrollHeight:60, clientHeight:40});
  markFades(document.body);
  assert.equal(line.getAttribute('data-clipped'), 'x');
  assert.equal(block.getAttribute('data-clipped'), 'y');
  size(line, {scrollWidth:100});
  size(block, {scrollHeight:40});
  markFades(document.body);
  assert.equal(line.hasAttribute('data-clipped'), false);
  assert.equal(block.hasAttribute('data-clipped'), false);
});
