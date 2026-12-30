// 대시보드 카드 공통 껍데기(#334): 네 상태, 건수 배지, 동작 자리, 전체 보기 링크와 위젯 분류(2:2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// 브라우저 없이 design/widget.js를 돌리기 위한 작은 DOM 흉내.
function createNode(tag) {
  const listeners = new Map();
  const node = {
    tag, children: [], className: '', type: '', hidden: false, disabled: false, href: '', attrs: {}, dataset: {},
    style: { setProperty() {} },
    get textContent() { return node.children.map(child => typeof child === 'string' ? child : child.textContent).join(''); },
    set textContent(value) { node.children = value === '' || value === null || value === undefined ? [] : [String(value)]; },
    classList: {
      add(...names) {
        const set = new Set(node.className.split(/\s+/).filter(Boolean));
        for (const name of names) set.add(name);
        node.className = [...set].join(' ');
      },
      contains(name) { return node.className.split(/\s+/).includes(name); },
    },
    setAttribute(name, value) { node.attrs[name] = String(value); },
    getAttribute(name) { return node.attrs[name] ?? null; },
    addEventListener(type, run) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(run);
    },
    click() { for (const run of listeners.get('click') ?? []) run({ target:node, preventDefault() {} }); },
    append(...items) {
      for (const item of items) {
        if (item === null || item === undefined || item === false) continue;
        node.children.push(typeof item === 'string' || typeof item === 'number' ? String(item) : item);
      }
    },
    replaceChildren(...items) { node.children = []; node.append(...items); },
    remove() {},
  };
  return node;
}
globalThis.document = {
  createElement: tag => createNode(tag),
  createElementNS: (ns, tag) => createNode(tag),
};

const { WIDGET_KINDS, WIDGET_META, WIDGET_STATES, createWidget } = await import('../app/design/widget.js');

const walk = (node, visit) => {
  if (!node || typeof node === 'string') return;
  visit(node);
  for (const child of node.children) walk(child, visit);
};
const byClass = (root, name) => {
  const found = [];
  walk(root, node => { if (node.className.split(/\s+/).includes(name)) found.push(node); });
  return found;
};

test('위젯 껍데기는 제목·본문·상태·동작 자리를 만들고 처음은 로딩이다', () => {
  const widget = createWidget({ id:'inbox' });
  assert.match(widget.element.className, /\bworkspace-section\b/);
  assert.match(widget.element.className, /\bwidget\b/);
  assert.equal(widget.element.dataset.widgetId, 'inbox');
  assert.equal(widget.element.dataset.state, 'loading');
  assert.equal(widget.header.tag, 'header');
  assert.equal(widget.title.tag, 'h2');
  assert.equal(widget.title.id, 'inbox-title');
  assert.equal(widget.element.getAttribute('aria-labelledby'), 'inbox-title');
  assert.equal(widget.title.textContent, '알림센터');
  assert.equal(widget.state.hidden, false);
  assert.equal(widget.body.hidden, true);
  assert.equal(byClass(widget.state, 'widget-state-text')[0].textContent, '불러오는 중…');
  assert.equal(widget.state.getAttribute('role'), 'status');
});

test('건수 배지는 숫자가 있을 때만 제목 옆에 보인다', () => {
  const widget = createWidget({ id:'inbox', count:3 });
  assert.equal(widget.count.hidden, false);
  assert.equal(widget.count.textContent, '3');
  assert.equal(widget.title.textContent, '알림센터 3');
  widget.setCount(0);
  assert.equal(widget.count.hidden, true);
  assert.equal(widget.title.textContent, '알림센터');
  widget.setCount(12);
  assert.equal(widget.count.hidden, false);
  assert.equal(widget.count.textContent, '12');
  assert.equal(widget.title.textContent, '알림센터 12');
  widget.setTitle('새 알림센터');
  assert.equal(widget.title.textContent, '새 알림센터 12');
});

test('오른쪽 동작 자리와 전체 보기 링크를 둔다', () => {
  const action = createNode('button');
  action.textContent = '모두 읽음';
  const widget = createWidget({ id:'inbox', actions:[action], moreHref:'/notifications/' });
  assert.equal(widget.actions.children.includes(action), true);
  const more = byClass(widget.actions, 'widget-more')[0];
  assert.equal(more.tag, 'a');
  assert.equal(more.href, '/notifications/');
  assert.equal(more.textContent, '전체 보기');
  assert.match(more.className, /\bbutton\b/);

  const custom = createWidget({ id:'search', title:'통합 검색', moreHref:'/all/', moreLabel:'더 보기' });
  assert.equal(byClass(custom.actions, 'widget-more')[0].textContent, '더 보기');
  assert.equal(byClass(custom.actions, 'widget-more')[0].href, '/all/');
  const bare = createWidget({ id:'quota', title:'Claude 사용량' });
  assert.equal(byClass(bare.actions, 'widget-more').length, 0);
  assert.equal(bare.actions.children.length, 0);
});

test('네 상태를 오갈 수 있고 오류에는 재시도 버튼이 붙는다', () => {
  const widget = createWidget({ id:'demo', title:'데모', state:'ready' });
  assert.equal(widget.element.dataset.state, 'ready');
  assert.equal(widget.status, 'ready');
  assert.equal(widget.state.hidden, true);
  assert.equal(widget.body.hidden, false);

  widget.setState('loading');
  assert.equal(widget.element.dataset.state, 'loading');
  assert.equal(widget.status, 'loading');
  assert.equal(widget.state.hidden, false);
  assert.equal(widget.body.hidden, true);
  assert.equal(byClass(widget.state, 'widget-state-text')[0].textContent, '불러오는 중…');

  widget.setState('empty', { message:'내용이 없어요.' });
  assert.equal(widget.state.hidden, false);
  assert.equal(widget.body.hidden, true);
  assert.equal(byClass(widget.state, 'widget-state-text')[0].textContent, '내용이 없어요.');

  widget.setState('ready');
  assert.equal(widget.state.hidden, true);
  assert.equal(widget.body.hidden, false);

  let retried = 0;
  widget.setState('error', { message:'불러오지 못했어요.', retry:() => { retried += 1; } });
  assert.equal(widget.element.dataset.state, 'error');
  assert.equal(widget.state.hidden, false);
  assert.equal(widget.body.hidden, true);
  assert.equal(byClass(widget.state, 'widget-state-text')[0].textContent, '불러오지 못했어요.');
  const retry = byClass(widget.state, 'widget-retry')[0];
  assert.equal(retry.hidden, false);
  retry.click();
  assert.equal(retried, 1);

  // 새 값을 읽다 실패해도 보이던 본문은 남긴다
  widget.setState('error', { message:'새 값만 못 읽었어요.', retry:() => {}, keepBody:true });
  assert.equal(widget.state.hidden, false);
  assert.equal(widget.body.hidden, false);

  widget.setState('error', { message:'재시도 없음' });
  assert.equal(byClass(widget.state, 'widget-retry')[0].hidden, true);

  widget.setState('ready');
  assert.equal(byClass(widget.state, 'widget-retry')[0].hidden, true);
  assert.throws(() => widget.setState('nope'), /알 수 없는 위젯 상태/);
});

test('대시보드 위젯 분류는 2:2이고 계약 필드를 모두 갖는다', () => {
  assert.deepEqual(WIDGET_STATES, ['loading', 'empty', 'ready', 'error']);
  assert.deepEqual(WIDGET_KINDS, ['sub-widget', 'mini-widget']);
  assert.deepEqual(Object.keys(WIDGET_META), ['inbox', 'search', 'quota', 'location']);
  for (const [key, meta] of Object.entries(WIDGET_META)) {
    assert.equal(meta.id, key);
    assert.ok(meta.label);
    assert.ok(WIDGET_KINDS.includes(meta.kind));
    assert.ok('ownerDomain' in meta);
    assert.ok('moreHref' in meta);
    if (meta.moreHref !== null) assert.match(meta.moreHref, /^\//);
  }
  assert.deepEqual(
    Object.values(WIDGET_META).map(({ id, kind, ownerDomain, moreHref }) => [id, kind, ownerDomain, moreHref]),
    [
      ['inbox', 'sub-widget', '알림센터', '/notifications/'],
      ['search', 'sub-widget', '작업공간 전체', null],
      ['quota', 'mini-widget', null, null],
      ['location', 'mini-widget', null, null],
    ],
  );
  assert.equal(Object.values(WIDGET_META).filter(meta => meta.kind === 'sub-widget').length, 2);
  assert.equal(Object.values(WIDGET_META).filter(meta => meta.kind === 'mini-widget').length, 2);
});

test('위젯 껍데기 CSS는 토큰만 쓰고 공통 부품이 불러오며, 네 카드가 껍데기를 쓴다', async () => {
  const css = await readFile('app/design/widget.css', 'utf8');
  for (const className of ['.widget-head', '.widget-title', '.widget-count', '.widget-actions', '.widget-body', '.widget-state', '.widget-retry']) {
    assert.ok(css.includes(className), className);
  }
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i);
  assert.match(await readFile('app/design/parts.css', 'utf8'), /@import '\.\/widget\.css';/);
  for (const file of ['notifications/view.js', 'dashboard/search-card.js', 'dashboard/quota-card.js', 'dashboard/location-card.js']) {
    const source = await readFile('admin/features/' + file, 'utf8');
    assert.match(source, /createWidget/, file);
    assert.doesNotMatch(source, /workspace-section-head|inbox-head|el\(['"]section['"], null, ['"]workspace-section/);
  }
});
