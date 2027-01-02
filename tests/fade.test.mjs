// 잘린 글과 스크롤의 페이드: 스타일에서 대상을 찾고, 실제로 넘칠 때만 표시한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { findSelectors, hasMoreBelow, markFades } from '../app/design/fade.js';

const rule = (selectorText, values) => ({selectorText, style:{getPropertyValue:name => values[name] ?? ''}});

test('말줄임·여러 줄 자르기·세로 스크롤을 선언한 선택자를 @media와 @import 안에서도 찾는다', () => {
  const found = findSelectors([{cssRules:[
    rule('.a', {'text-overflow':'ellipsis'}),
    {cssRules:[rule('.b', {'-webkit-line-clamp':'2'}), rule('.c', {'overflow-y':'auto'})]},
    {styleSheet:{cssRules:[rule('.d', {overflow:'scroll'})]}},
    rule('.e', {overflow:'hidden', '-webkit-line-clamp':'unset'}),
  ]}]);
  assert.deepEqual(found, {line:['.a'], clamp:['.b'], scroll:['.c', '.d']});
});

test('아래에 더 있을 때만 스크롤을 표시한다', () => {
  const at = (scrollTop, scrollHeight = 300) => hasMoreBelow({scrollTop, clientHeight:100, scrollHeight});
  assert.equal(at(0, 100), false);
  assert.equal(at(0), true);
  assert.equal(at(50), true);
  assert.equal(at(200), false);
});

test('넘친 곳에만 표시하고, 다시 들어맞으면 지운다. 바탕이 있는 상자는 옅게 하지 않는다', () => {
  const {window} = new JSDOM('<i class="line"></i><b class="two"></b><div class="list"></div><div class="boxed"></div><input class="line">');
  const {document} = window;
  window.getComputedStyle = node => ({textOverflow:'ellipsis', overflowX:'hidden', overflowY:'auto', display:'block',
    webkitLineClamp:'2', maskImage:'none', backgroundColor:node.matches('.boxed') ? 'rgb(0, 0, 0)' : 'transparent', borderBottomWidth:'0px'});
  const size = (selector, values) => { for (const [key, value] of Object.entries(values)) Object.defineProperty(document.querySelector(selector), key, {value, configurable:true}); };
  size('i', {scrollWidth:200, clientWidth:100});
  size('b', {scrollHeight:60, clientHeight:40});
  for (const selector of ['.list', '.boxed']) size(selector, {scrollTop:0, scrollHeight:300, clientHeight:100});
  const selectors = {line:['.line'], clamp:['.two'], scroll:['.list', '.boxed']};
  const marked = () => [...document.body.children].map(node => [node.getAttribute('data-clipped'), node.getAttribute('data-clamp'), node.getAttribute('data-fade')]);
  markFades(document, selectors);
  assert.deepEqual(marked(), [['x', null, null], ['y', '2', null], [null, null, 'bottom'], [null, null, null], [null, null, null]]);
  size('i', {scrollWidth:100});
  size('b', {scrollHeight:40});
  size('.list', {scrollTop:200});
  markFades(document, selectors);
  assert.equal(marked().flat().some(Boolean), false);
});
