// 헤더 말풍선(#371): 글자 수 기반 유지 시간, hover·focus 일시정지, 닫기 버튼.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// 브라우저 없이 design/notice.js를 돌리기 위한 작은 DOM 흉내.
function createNode(tag) {
  const listeners = new Map();
  const node = {
    tag, children: [], className: '', type: '', hidden: false, attrs: {}, dataset: {}, parentElement: null,
    offsetWidth: 0, offsetHeight: 0,
    textContent: '',
    classList: {
      contains(name) { return node.className.split(/\s+/).includes(name); },
    },
    setAttribute(name, value) { node.attrs[name] = String(value); },
    getAttribute(name) { return node.attrs[name] ?? null; },
    toggleAttribute(name, force) {
      if (force) node.attrs[name] = '';
      else delete node.attrs[name];
    },
    addEventListener(type, run) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(run);
    },
    dispatch(type, event = {}) { for (const run of listeners.get(type) ?? []) run({ target:node, ...event }); },
    click() { node.dispatch('click'); },
    blur() {},
    contains(other) {
      if (other === node) return true;
      return node.children.some(child => typeof child !== 'string' && child.contains(other));
    },
    append(...items) {
      for (const item of items) {
        if (item === null || item === undefined || item === false) continue;
        if (typeof item !== 'string') item.parentElement = node;
        node.children.push(item);
      }
    },
  };
  return node;
}

const body = createNode('body');
globalThis.document = {
  body,
  createElement: tag => createNode(tag),
  createElementNS: (ns, tag) => createNode(tag),
  querySelector: () => null,
  querySelectorAll: () => [],
};

const { showMs, createNotice, clearNotice } = await import('../app/design/notice.js');

const walk = (node, visit) => {
  if (!node || typeof node === 'string') return;
  visit(node);
  for (const child of node.children) walk(child, visit);
};
const byClass = name => {
  const found = [];
  walk(body, node => { if (node.className.split(/\s+/).includes(name)) found.push(node); });
  return found.at(-1) ?? null;
};
const bubbleNode = () => byClass('notice-bubble');
const closeNode = () => byClass('notice-close');

const owner = { isConnected: true };

function withTimers(run) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try { run(); } finally { clearNotice(); mock.timers.reset(); }
}

test('showMs: 글자 수에 비례해 4.5초~8초 사이로 계산한다', () => {
  assert.equal(showMs(''), 4500);
  assert.equal(showMs('짧음'), 4500);
  assert.equal(showMs('가'.repeat(20)), 4500); // 2500 + 1600 = 4100 → 하한
  assert.equal(showMs('가'.repeat(40)), 5700); // 2500 + 3200
  assert.equal(showMs('가'.repeat(100)), 8000); // 상한
  for (const length of [0, 5, 25, 50, 200]) {
    const ms = showMs('가'.repeat(length));
    assert.ok(ms >= 4500 && ms <= 8000, `${length}자: ${ms}`);
  }
});

test('ok 안내는 글자 수에 따른 시간이 지나면 사라지고, 닫기 버튼이 보인다', () => {
  withTimers(() => {
    const notice = createNotice(owner);
    const text = '저장했어요. '.repeat(10); // 80자 → 8000ms 상한
    notice.ok(text);
    const bubble = bubbleNode(), close = closeNode();
    assert.equal(bubble.hidden, false);
    assert.equal(bubble.dataset.tone, 'ok');
    assert.equal(close.hidden, false);
    assert.equal(close.getAttribute('aria-label'), '안내 닫기');
    assert.equal(close.className, 'notice-close');

    mock.timers.tick(showMs(text) - 1);
    assert.equal(bubble.hidden, false);
    mock.timers.tick(1);
    assert.equal(bubble.hidden, true);
  });
});

test('info 안내는 짧은 글자도 4.5초는 머문다', () => {
  withTimers(() => {
    const notice = createNotice(owner);
    notice.info('불러오는 중이에요.');
    const bubble = bubbleNode();
    mock.timers.tick(2999);
    assert.equal(bubble.hidden, false);
    mock.timers.tick(4500 - 2999);
    assert.equal(bubble.hidden, true);
  });
});

test('pointerenter 중에는 사라지지 않고 pointerleave 뒤 남은 시간만큼 더 보인다', () => {
  withTimers(() => {
    const notice = createNotice(owner);
    const text = '가'.repeat(40); // 5700ms
    notice.ok(text);
    const bubble = bubbleNode();
    mock.timers.tick(1000);
    bubble.dispatch('pointerenter');
    mock.timers.tick(60000);
    assert.equal(bubble.hidden, false);
    bubble.dispatch('pointerleave');
    mock.timers.tick(5700 - 1000 - 1);
    assert.equal(bubble.hidden, false);
    mock.timers.tick(1);
    assert.equal(bubble.hidden, true);
  });
});

test('focusin 중에는 사라지지 않고 focusout 뒤 남은 시간으로 다시 시작한다', () => {
  withTimers(() => {
    const notice = createNotice(owner);
    notice.ok('가'.repeat(20)); // 4500ms
    const bubble = bubbleNode();
    mock.timers.tick(1500);
    bubble.dispatch('focusin');
    mock.timers.tick(60000);
    assert.equal(bubble.hidden, false);
    bubble.dispatch('focusout', {relatedTarget:null});
    mock.timers.tick(4500 - 1500 - 1);
    assert.equal(bubble.hidden, false);
    mock.timers.tick(1);
    assert.equal(bubble.hidden, true);
  });
});

test('닫기 버튼을 누르면 안내가 즉시 닫히고 타이머도 멈춘다', () => {
  withTimers(() => {
    const notice = createNotice(owner);
    notice.info('잠깐 뜨는 안내');
    const bubble = bubbleNode(), close = closeNode();
    close.click();
    assert.equal(bubble.hidden, true);
    // 뒤늦게 타이머가 돌아 다른 안내를 지우지 않는다.
    notice.bad('실패했어요.');
    mock.timers.tick(60000);
    assert.equal(bubble.hidden, false);
    assert.equal(bubble.dataset.tone, 'bad');
  });
});

test('bad는 자동으로 사라지지 않고 닫기 버튼으로만 닫힌다', () => {
  withTimers(() => {
    const notice = createNotice(owner);
    notice.bad('저장하지 못했어요.');
    const bubble = bubbleNode(), close = closeNode();
    assert.equal(close.hidden, false);
    mock.timers.tick(120000);
    assert.equal(bubble.hidden, false);
    close.click();
    assert.equal(bubble.hidden, true);
  });
});

test('undo와 busy에는 닫기 버튼을 두지 않는다(undo는 되돌리기 버튼으로, busy는 진행 표시)', () => {
  withTimers(() => {
    const notice = createNotice(owner);
    const undoButton = () => byClass('notice-undo');
    notice.undo('지웠어요.', () => {});
    assert.equal(bubbleNode().dataset.tone, 'undo');
    assert.equal(closeNode().hidden, true);
    assert.equal(undoButton().hidden, false);
    mock.timers.tick(60000);
    assert.equal(bubbleNode().hidden, false);

    notice.endUndo();
    notice.busy('처리 중이에요.');
    assert.equal(bubbleNode().dataset.tone, 'busy');
    assert.equal(closeNode().hidden, true);
    mock.timers.tick(60000);
    assert.equal(bubbleNode().hidden, false);
  });
});

test('undo가 떠 있으면 닫기는 undo도 함께 닫는다', () => {
  withTimers(() => {
    const notice = createNotice(owner);
    notice.undo('지웠어요.', () => {});
    assert.equal(bubbleNode().hidden, false);
    closeNode().click();
    assert.equal(bubbleNode().hidden, true);
  });
});

test('parts.css에 .notice-close 스타일이 있다(터치 영역·cursor·color 상속)', async () => {
  const css = await readFile('app/design/parts.css', 'utf8');
  const rule = css.match(/\.notice-close\s*\{[^}]*\}/)?.[0] ?? '';
  assert.match(rule, /min-height:\s*var\(--control-height\)|height:\s*var\(--control-height\)/);
  assert.match(rule, /cursor:\s*pointer/);
  assert.match(rule, /color:\s*inherit/);
});
