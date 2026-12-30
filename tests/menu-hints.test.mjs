import test from 'node:test';
import assert from 'node:assert/strict';
import { createMenuHints } from '../admin/menu-hints.js';

function fakeLink() {
  const attrs = new Map();
  return {
    attrs,
    toggleAttribute(name, on) { on ? attrs.set(name, '') : attrs.delete(name); },
    setAttribute(name, value) { attrs.set(name, value); },
    removeAttribute(name) { attrs.delete(name); },
  };
}

test('미읽음 점은 메뉴 항목에 붙고, 알림이 비면 이름표와 함께 사라진다', () => {
  const links = {dashboard: fakeLink()};
  const hints = createMenuHints(view => links[view], view => '대시보드');
  hints.set('dashboard', '수신함에 읽지 않은 항목이 있어요');
  assert.equal(links.dashboard.attrs.has('data-unread'), true);
  assert.equal(links.dashboard.attrs.get('aria-label'), '대시보드, 수신함에 읽지 않은 항목이 있어요');
  hints.set('dashboard', '');
  assert.equal(links.dashboard.attrs.has('data-unread'), false);
  assert.equal(links.dashboard.attrs.has('aria-label'), false);
});

test('화면을 연 뒤에 바뀐 알림도 반영하고, 읽는 동안 바뀌었으면 늦게 온 답은 버린다', () => {
  const links = {dashboard: fakeLink()};
  const hints = createMenuHints(view => links[view], view => '대시보드');
  const version = hints.version('dashboard');
  // 읽음 처리로 먼저 비었다
  hints.set('dashboard', '');
  assert.equal(hints.apply('dashboard', version, '수신함에 읽지 않은 항목이 있어요'), false);
  assert.equal(links.dashboard.attrs.has('data-unread'), false);
  // 그 뒤 새로 읽어 온 답은 붙는다
  const next = hints.version('dashboard');
  assert.equal(hints.apply('dashboard', next, '수신함에 읽지 않은 항목이 있어요'), true);
  assert.equal(links.dashboard.attrs.has('data-unread'), true);
});

test('메뉴에 없는 화면의 알림은 조용히 지나간다', () => {
  const hints = createMenuHints(() => null, view => view);
  assert.doesNotThrow(() => hints.set('dashboard', '읽지 않은 항목'));
});
