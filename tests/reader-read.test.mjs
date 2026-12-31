// 실제 reader.js를 실행한다. DOM·본문/코멘트 UI만 대역으로 두고 읽음 로직과 저장 함수는 그대로 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

function createNode(tag) {
  const listeners = new Map();
  const node = {
    tag, children:[], className:'', dataset:{}, attrs:{}, style:{}, hidden:false, disabled:false,
    get textContent() { return this.children.map(child => typeof child === 'string' ? child : child.textContent).join(''); },
    set textContent(value) { this.children = value === '' || value == null ? [] : [String(value)]; },
    append(...children) { this.children.push(...children.map(child => typeof child === 'object' ? child : String(child))); },
    replaceChildren(...children) { this.children = []; this.append(...children); },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    removeAttribute(name) { delete this.attrs[name]; },
    addEventListener(name, run) { if (!listeners.has(name)) listeners.set(name, []); listeners.get(name).push(run); },
    // disabled일 때도 강제로 핸들러를 호출해 코드의 동일 ID 중복 방지까지 확인한다.
    press() { for (const run of listeners.get('click') ?? []) run({target:this}); },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return {top:0, bottom:10}; },
    focus() {}, scrollIntoView() {},
  };
  node.classList = {add(...names) { node.className = [node.className, ...names].filter(Boolean).join(' '); }};
  return node;
}
globalThis.document = {createElement:createNode};
globalThis.getComputedStyle = () => ({display:'none'});

// reader의 직접 의존성에만 대역을 연결하므로 실제 읽음 모듈과 다른 테스트에는 영향을 주지 않는다.
const readerUrl = new URL('../admin/features/editor/reader.js', import.meta.url);
const doubles = {
  el: `(tag, text, className) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }`,
  button: `(text, {onClick} = {}) => {
    const node = document.createElement('button'); node.textContent = text;
    if (onClick) node.addEventListener('click', onClick);
    return node;
  }`,
  createNotice: `() => globalThis.readerReadNotice`,
  createMarkdown: `() => ({parse() {}, render:() => ''})`,
  mountSelect: `() => ({picker:document.createElement('div'), hidePicker() {}, dispose() {}})`,
  createEntityPanel: `() => ({close() {}, open() {}})`,
  mountRoad: `() => ({element:document.createElement('nav'), refresh() {}, dispose() {}})`,
  mountCompose: `() => ({now:null, sheet:null, drop() {}, closeSheet() {}})`,
  publicStatus: `() => []`,
  changedPosts: `async () => new Set()`,
  settled: `async () => {}`,
  readLinks: `async () => ({linked:new Map(), backlinks:[]})`,
  entityIdsIn: `() => []`,
  wholeSection: `() => document.createElement('section')`,
  cardDay: `() => 'date'`,
  readBadge: `(post, row) => {
    const node = document.createElement('span'); node.textContent = row ? '읽음' : '안 읽음'; return node;
  }`,
};
const mocked = new Map();
const source = readFileSync(readerUrl, 'utf8');
for (const [, names, path] of source.matchAll(/^import \{ ([^}]+) \} from '([^']+)';/gm)) {
  if (path === './read-logic.js' || path === './draft-reads.js') continue;
  const body = names.split(',').map(name => name.trim()).map(name => `export const ${name} = ${doubles[name] ?? '() => {}'};`).join('\n');
  mocked.set(path, 'data:text/javascript,' + encodeURIComponent(body));
}
registerHooks({resolve(name, context, next) {
  if (context.parentURL === readerUrl.href && mocked.has(name)) return {url:mocked.get(name), shortCircuit:true};
  return next(name, context);
}});
const {mountReader} = await import(readerUrl.href);

const later = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return {promise, resolve, reject};
}
function nodesWith(root, className) {
  if (typeof root !== 'object') return [];
  const found = root.className.split(' ').includes(className) ? [root] : [];
  return [...found, ...root.children.flatMap(child => nodesWith(child, className))];
}
function setup(t, saved = new Map()) {
  const writes = [], messages = [];
  globalThis.readerReadNotice = {
    busy() {}, clear() {},
    ok(message) { messages.push(['ok', message]); },
    bad(message) { messages.push(['bad', message]); },
  };
  const drafts = new Map(['a', 'b'].map(id => [id, {id, title:id.toUpperCase(), body:'', revision:2, writer:'writer', created_at:'2026-12-30T10:00:00Z'}]));
  const write = (kind, id, row, options) => {
    const pending = deferred();
    writes.push({kind, id, row, options, ...pending});
    return pending.promise;
  };
  const client = {schema(name) {
    assert.equal(name, 'blog');
    return {from(table) {
      let id;
      return {
        select() { return this; }, order() { return this; }, is() { return this; },
        eq(name, value) { if (name === 'id' || name === 'draft_id') id = value; return this; },
        maybeSingle() { return this; },
        upsert(row, options) { assert.equal(table, 'draft_reads'); return write('save', row.draft_id, row, options); },
        delete() { assert.equal(table, 'draft_reads'); return {eq(name, value) { assert.equal(name, 'draft_id'); return write('clear', value); }}; },
        then(resolve, reject) {
          const data = table === 'drafts' ? drafts.get(id) : table === 'draft_reads' ? saved.get(id) ?? null : [];
          return Promise.resolve({data, error:null}).then(resolve, reject);
        },
      };
    }};
  }};
  const reader = mountReader(client, 'owner', {
    rights:{create:false, manage:false, edits:() => false}, queries:{open() {}}, catalog:{read:async () => {}, map:new Map()},
    onShow:() => true, onBack:async () => {}, onEdit:async () => false, onPublic() {},
  });
  t.after(() => reader.dispose());
  const buttons = nodesWith(reader.element, 'reader-read-toggle');
  assert.equal(buttons.length, 2);
  return {reader, writes, messages, buttons, saved,
    state:() => nodesWith(reader.element, 'reader-read-state')[0]?.dataset.state,
    disabled:() => buttons.map(node => node.disabled),
  };
}

test('읽음 저장은 같은 글의 위·아래 버튼을 잠그고 중복 요청 없이 성공 뒤 다시 활성화한다', async t => {
  const view = setup(t);
  assert.equal(await view.reader.open('a'), true);
  assert.deepEqual(view.disabled(), [false, false]);
  view.buttons[0].press();
  assert.equal(view.state(), 'read');
  assert.deepEqual(view.disabled(), [true, true]);
  view.buttons[1].press();
  view.buttons[0].press();
  assert.equal(view.writes.length, 1);
  assert.deepEqual(view.writes[0].row, {draft_id:'a', read_revision:2, read_at:view.writes[0].row.read_at});
  assert.deepEqual(view.writes[0].options, {onConflict:'draft_id,user_id'});
  view.writes[0].resolve({error:null});
  await later();
  assert.deepEqual(view.disabled(), [false, false]);
  assert.deepEqual(view.messages, [['ok', '읽음으로 표시했어요.']]);
});

test('A 읽음 저장 중에도 B 버튼이 작동하며 A 실패가 B 상태·잠금·알림을 바꾸지 않는다', async t => {
  const view = setup(t);
  await view.reader.open('a');
  view.buttons[0].press();
  await view.reader.open('b');
  assert.equal(view.state(), 'unread');
  assert.deepEqual(view.disabled(), [false, false]);
  view.buttons[1].press();
  assert.deepEqual(view.writes.map(write => write.id), ['a', 'b']);
  assert.deepEqual(view.disabled(), [true, true]);
  view.writes[0].resolve({error:{message:'A failed'}});
  await later();
  assert.equal(view.state(), 'read');
  assert.deepEqual(view.disabled(), [true, true], 'A 해제로 B 잠금은 풀리지 않는다');
  assert.deepEqual(view.messages, []);
  view.writes[1].resolve({error:null});
  await later();
  assert.equal(view.state(), 'read');
  assert.deepEqual(view.disabled(), [false, false]);
  assert.deepEqual(view.messages, [['ok', '읽음으로 표시했어요.']]);
});

test('A 읽음 저장의 늦은 성공은 현재 B의 안 읽음 상태나 알림을 덮지 않는다', async t => {
  const view = setup(t);
  await view.reader.open('a');
  view.buttons[0].press();
  await view.reader.open('b');
  view.writes[0].resolve({error:null});
  await later();
  assert.equal(view.state(), 'unread');
  assert.deepEqual(view.disabled(), [false, false]);
  assert.deepEqual(view.messages, []);
  assert.ok(view.buttons.every(button => button.textContent === '읽음으로 표시'));
});

test('A를 다시 열어도 동일 ID 중복 저장을 막고 이전 실패가 새로 읽은 A 상태를 되돌리지 않는다', async t => {
  const view = setup(t);
  await view.reader.open('a');
  view.buttons[0].press();
  await view.reader.open('b');
  view.saved.set('a', {draft_id:'a', read_revision:2, read_at:'2026-12-30T11:00:00Z'});
  await view.reader.open('a');
  assert.equal(view.state(), 'read');
  assert.deepEqual(view.disabled(), [true, true]);
  view.buttons[1].press();
  assert.equal(view.writes.length, 1);
  view.writes[0].resolve({error:{message:'old request failed'}});
  await later();
  assert.equal(view.state(), 'read');
  assert.deepEqual(view.disabled(), [false, false]);
  assert.deepEqual(view.messages, []);
});

test('현재 글 저장 실패는 낙관적 읽음을 되돌리고 버튼을 풀어 재시도할 수 있다', async t => {
  const view = setup(t);
  await view.reader.open('a');
  view.buttons[0].press();
  view.writes[0].reject(new Error('network failed'));
  await later();
  assert.equal(view.state(), 'unread');
  assert.deepEqual(view.disabled(), [false, false]);
  assert.equal(view.messages[0][0], 'bad');
  view.buttons[1].press();
  assert.equal(view.writes.length, 2);
  view.writes[1].resolve({error:null});
  await later();
  assert.equal(view.state(), 'read');
});

test('안 읽음으로 바꾸는 삭제도 같은 글만 잠그고 실패하면 읽은 뒤 수정됨을 복구한다', async t => {
  const saved = new Map([['a', {draft_id:'a', read_revision:1, read_at:'2026-12-30T10:00:00Z'}]]);
  const view = setup(t, saved);
  await view.reader.open('a');
  assert.equal(view.state(), 'read-edited');
  view.buttons[1].press();
  assert.equal(view.state(), 'unread');
  assert.equal(view.writes[0].kind, 'clear');
  assert.deepEqual(view.disabled(), [true, true]);
  view.buttons[0].press();
  assert.equal(view.writes.length, 1);
  view.writes[0].resolve({error:{message:'delete failed'}});
  await later();
  assert.equal(view.state(), 'read-edited');
  assert.deepEqual(view.disabled(), [false, false]);
  view.buttons[0].press();
  view.writes[1].resolve({error:null});
  await later();
  assert.equal(view.state(), 'unread');
  assert.equal(view.messages.at(-1)[1], '안 읽음으로 표시했어요.');
});

test('읽음 저장 중 닫거나 폐기한 화면에 늦은 실패·성공이 상태나 알림을 남기지 않는다', async t => {
  const view = setup(t);
  await view.reader.open('a');
  view.buttons[0].press();
  view.reader.close();
  view.writes[0].resolve({error:{message:'closed request failed'}});
  await later();
  assert.equal(view.reader.element.hidden, true);
  assert.deepEqual(view.messages, []);
  await view.reader.open('b');
  view.buttons[0].press();
  view.reader.dispose();
  view.writes[1].resolve({error:null});
  await later();
  assert.equal(view.reader.element.hidden, true);
  assert.deepEqual(view.messages, []);
});
