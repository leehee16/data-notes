// 읽기(read) 권한 계정에는 쓰기 버튼을 감춘다 — 트래커·대시보드(#200).
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { canWrite } from '../admin/auth-session.js';
import { featureFolders } from '../scripts/workspace-features.mjs';

// 브라우저 없이 화면 함수를 돌리기 위한 작은 DOM 흉내.
function fakeNode(tag) {
  const node = {
    tag, children: [], className: '', textContent: '', type: '', hidden: false, disabled: false,
    title: '', draggable: false, dataset: {}, attrs: {}, classes: new Set(), style: { setProperty() {} },
    classList: {
      add(...names) { for (const name of names) node.classes.add(name); },
      remove(...names) { for (const name of names) node.classes.delete(name); },
      contains(name) { return node.classes.has(name); },
    },
    setAttribute(name, value) { node.attrs[name] = value; },
    getAttribute(name) { return node.attrs[name]; },
    addEventListener(type, run) { if (type === 'click') node.onclick = run; },
    append(...items) { node.children.push(...items.filter(Boolean)); },
    replaceChildren(...items) { node.children = items.filter(Boolean); },
    remove() {},
    focus() {},
    querySelectorAll(selector) {
      const found = [];
      const walk = item => {
        for (const child of item.children ?? []) {
          if (selector === '[data-layout-focus]' && child.dataset?.layoutFocus) found.push(child);
          else if (selector === 'button' && child.tag === 'button') found.push(child);
          walk(child);
        }
      };
      walk(node);
      return found;
    },
  };
  return node;
}
const el = (tag, text, className) => {
  const node = fakeNode(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null && text !== '') node.textContent = text;
  return node;
};
const dot = color => { const node = el('span', null, 'ui-dot'); if (color) node.style.setProperty('--dot', color); return node; };
const buttonsIn = node => {
  const found = [];
  const walk = item => {
    if (item.tag === 'button') found.push(item);
    for (const child of item.children ?? []) walk(child);
  };
  walk(node);
  return found;
};
const strip = source => source.replaceAll('export ', '').replace(/^import .*;$/gm, '');

const trackerSource = strip(await readFile(new URL('../admin/features/tracker/today-checks.js', import.meta.url), 'utf8'));
const { trackChip, todayChecks } = runInNewContext(trackerSource + '\n({trackChip, todayChecks})',
  { el, colorDot: dot, empty: text => el('p', text, 'ui-empty'), canWrite });

const chain = result => {
  const node = {};
  for (const name of ['select', 'eq', 'is', 'order', 'limit', 'maybeSingle', 'lte', 'gte']) node[name] = () => node;
  node.abortSignal = () => Promise.resolve(result);
  return node;
};

test('권한 단계: read는 보기만, write와 manage는 더하고 고친다', () => {
  assert.deepEqual(['read', 'write', 'manage', null, undefined].map(canWrite), [false, true, true, false, false]);
});

test('트래커 화면은 ctx.access를 mountRecordGarden에 넘긴다', async () => {
  const tracker = (await featureFolders()).find(feature => feature.key === 'tracker');
  let got = null;
  tracker.mount({ mountRecordGarden: (...args) => { got = args; } }, { client: {}, params: new URLSearchParams('tracker=x'), access: 'read' });
  assert.deepEqual([got[1], got[2]], ['x', 'read']);
});

test('오늘 체크 칸: 보기만 하는 계정에는 버튼이 없고 쓰는 계정에는 그대로 있다', () => {
  const readDone = trackChip({ name: '러닝', color: 'green', unit: '' }, [{ amount: 1 }], false);
  assert.equal(buttonsIn(readDone.row).length, 0);
  assert.deepEqual([readDone.done, readDone.minus, readDone.plus], [undefined, undefined, undefined]);
  assert.ok(readDone.row.children.some(child => child.textContent === '했음'));
  const writeDone = trackChip({ name: '러닝', color: 'green', unit: '' }, [{ amount: 1 }], true);
  assert.equal(buttonsIn(writeDone.row).length, 1);
  assert.equal(writeDone.done.attrs['aria-pressed'], 'true');

  const readUnit = trackChip({ name: '배달', color: 'blue', unit: 'ml' }, [{ amount: 500 }], false);
  assert.equal(buttonsIn(readUnit.row).length, 0);
  assert.deepEqual([readUnit.minus, readUnit.plus], [undefined, undefined]);
  assert.ok(readUnit.row.children[0].children[1].children.some(child => child.textContent === '500ml'));
  const writeUnit = trackChip({ name: '배달', color: 'blue', unit: 'ml' }, [{ amount: 500 }], true);
  assert.equal(buttonsIn(writeUnit.row).length, 2);
});

test('대시보드 오늘 체크 카드: 트래커가 read면 단추를 그리지 않는다', async () => {
  const roots = [{ id: 't1', color: 'blue' }];
  const categories = [
    { id: 'c1', name: '러닝', archived_at: null, unit: null, unit_price: null },
    { id: 'c2', name: '배달', archived_at: null, unit: 'ml', unit_price: 500 },
  ];
  const client = {
    schema: () => ({ from: table => chain({ data: { trackers: roots, categories, entries: [] }[table] ?? [], error: null }) }),
  };
  const notice = { bad() {}, busy() {}, clear() {}, ok() {} };
  for (const [access, expected] of [['read', 0], ['write', 3], ['manage', 3]]) {
    const checks = todayChecks({ client, trackerId: 't1', signal: new AbortController().signal, notice, access });
    await checks.load();
    assert.equal(buttonsIn(checks.element).length, expected, access);
  }
});

const layoutSource = strip(await readFile(new URL('../admin/features/dashboard/dashboard-layout.js', import.meta.url), 'utf8'));
async function mountLayout({ access, trackerAccess, trackers = [], items = ['quota'] }) {
  let asked = null;
  const { mountDashboardLayout } = runInNewContext(layoutSource + '\n({mountDashboardLayout})', {
    canWrite,
    todayChecks: options => { asked = options.access; return { element: el('div', null, 'tracker-today'), load: async () => {} }; },
    button: (text, { onClick, className } = {}) => { const node = el('button', text, className); if (onClick) node.onclick = onClick; return node; },
    node: el,
    empty: text => el('p', text, 'ui-empty'),
    iconButton: name => el('button', name),
    pick: choices => { const node = el('select'); node.options = choices.map(() => ({})); return node; },
    createNotice: () => ({ busy() {}, bad() {}, ok() {}, clear() {}, undo() {}, endUndo() {} }),
    MutationObserver: class { observe() {} disconnect() {} },
    location: { href: 'https://hojinlee.com/workspace/' },
    URL,
  });
  const client = {
    from: table => chain({ data: table === 'workspace_dashboard_layouts' ? { layout: { version: 1, items } } : null, error: null }),
    schema: () => ({ from: () => chain({ data: trackers, error: null }) }),
  };
  const panel = mountDashboardLayout({ client, owner: 'me', widgets: [], trackerUrl: '/trackers/', signal: new AbortController().signal, access, trackerAccess });
  await new Promise(resolve => setTimeout(resolve, 0));
  return { panel, asked: () => asked };
}

test('대시보드: dashboard가 read면 편집 버튼이 없고, write·manage면 있다', async () => {
  const read = await mountLayout({ access: 'read', trackerAccess: 'read' });
  assert.equal(buttonsIn(read.panel).some(node => node.textContent === '대시보드 편집'), false);
  for (const access of ['write', 'manage']) {
    const other = await mountLayout({ access, trackerAccess: 'read' });
    assert.equal(buttonsIn(other.panel).some(node => node.textContent === '대시보드 편집'), true, access);
  }
});

test('대시보드: 트래커 카드는 대시보드가 아니라 트래커 권한을 넘긴다', async () => {
  const id = '11111111-1111-1111-1111-111111111111';
  const mock = await mountLayout({ access: 'manage', trackerAccess: 'read', trackers: [{ id, name: '러닝' }], items: ['tracker:' + id] });
  assert.equal(mock.asked(), 'read');
  const owner = await mountLayout({ access: 'manage', trackerAccess: 'manage', trackers: [{ id, name: '러닝' }], items: ['tracker:' + id] });
  assert.equal(owner.asked(), 'manage');
});
