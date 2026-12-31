// 글 관리의 주소·뒤로 가기(post-steps.js)와 사이드바 '글' 링크.
// 사이드바 '글'을 누르면 글을 보거나 고치는 중에도 글 목록으로 돌아간다(#251).
import test from 'node:test';
import assert from 'node:assert/strict';

// 방문 기록과 클릭만 흉내 낸 브라우저. 이동은 실제처럼 조금 뒤에 끝난다.
const entries = [{state:null, url:'https://hojinlee.com/editor/'}];
let now = 0;
const pops = [], clicks = [];
globalThis.location = {get href() { return entries[now].url; }};
globalThis.history = {
  scrollRestoration: 'manual',
  get state() { return entries[now].state; },
  pushState(state, _, url) { entries.splice(now + 1); entries.push({state, url:new URL(url, location.href).href}); now++; },
  replaceState(state, _, url = location.href) { entries[now] = {state, url:new URL(url, location.href).href}; },
  go(by) { setTimeout(() => {
    if (!entries[now + by]) return;
    now += by;
    let stopped = false;
    const event = {stopImmediatePropagation() { stopped = true; }};
    for (const run of [...pops]) { run(event); if (stopped) return; }
  }, 5); },
};
globalThis.window = {
  addEventListener: (type, run) => { if (type === 'popstate') pops.push(run); },
  removeEventListener: (type, run) => { const at = pops.indexOf(run); if (at >= 0) pops.splice(at, 1); },
};
globalThis.document = {
  addEventListener: (type, run) => { if (type === 'click') clicks.push(run); },
  removeEventListener: (type, run) => { const at = clicks.indexOf(run); if (at >= 0) clicks.splice(at, 1); },
};
globalThis.scrollY = 0;
globalThis.scrollTo = ({top}) => { globalThis.scrollY = top; };
const { postSteps } = await import('../admin/features/editor/post-steps.js');

const later = () => new Promise(resolve => setTimeout(resolve, 40));
const LIST = 'https://hojinlee.com/editor/';

let active = null;

// 화면 코드(draft-editor.js)가 넘기는 것과 같은 함수를 흉내 낸다. leave(mode): '목록으로'를 누른 것.
// confirm이 false면 묻는 창에서 취소한 것과 같다.
function setup({unsaved = false, confirm = true, open} = {}) {
  active?.dispose();
  entries.splice(0, entries.length, {state:null, url:LIST});
  now = 0;
  let dirty = unsaved, allowed = confirm;
  const calls = {opened:[], shown:0, left:[], hidden:false};
  const steps = postSteps({isConnected:true}, {
    open: async want => { calls.opened.push(want); return open ? open(want) : true; },
    showList: () => { calls.shown++; calls.hidden = false; },
    unsaved: () => dirty,
    leave: async mode => { calls.left.push(mode); if (allowed) await steps.exit(); },
  });
  active = steps;
  return {steps, calls, setDirty: value => { dirty = value; }, allow: () => { allowed = true; }};
}

// 화면 안의 링크를 누른 것. 누를 수 없는 누름(새 창·가운데/오른쪽·보조 키)은 옵션으로.
function click(href, {button = 0, ctrlKey = false, target = '', link = true} = {}) {
  const anchor = {href, target, hasAttribute: () => false};
  const event = {
    button, ctrlKey, metaKey:false, shiftKey:false, altKey:false, defaultPrevented:false,
    target: link ? {closest: selector => selector === 'a[href]' ? anchor : null} : {closest: () => null},
    preventDefault() { this.defaultPrevented = true; },
  };
  for (const run of [...clicks]) { run(event); if (event.defaultPrevented) break; }
  return event;
}

test('글을 보는 중에 사이드바 글을 누르면 글 목록으로 돌아간다', async () => {
  const {steps, calls} = setup();
  assert.equal(steps.enter('read', '7'), true);
  assert.equal(location.href, LIST + '?read=7');
  assert.equal(entries.length, 2);

  const event = click(LIST);
  assert.equal(event.defaultPrevented, true, '작업공간이 삼키기 전에 이 화면이 받는다');
  await later();
  assert.deepEqual(calls.left, ['read']);
  assert.equal(calls.shown, 1);
  assert.equal(location.href, LIST);
  assert.equal(now, 0, '목록의 원래 기록으로 돌아온다');
  assert.equal(entries.length, 2, '기록을 새로 쌓지 않는다');
});

test('글을 고치는 중에 사이드바 글을 누르면 목록으로와 같이 묻고, 허락하면 목록으로 간다', async () => {
  const {steps, calls, allow} = setup({confirm:false});
  steps.enter('edit', '7');

  click(LIST);
  await later();
  assert.deepEqual(calls.left, ['edit'], '쓰던 것을 묻는다');
  assert.equal(location.href, LIST + '?edit=7', '닫지 않으면 그대로 둔다');
  assert.equal(calls.shown, 0);

  allow();
  const second = click(LIST);
  assert.equal(second.defaultPrevented, true);
  await later();
  assert.equal(location.href, LIST);
  assert.equal(now, 0);
  assert.equal(calls.shown, 1);
});

test('이미 글 목록이면 사이드바 글이 막지 않는다', async () => {
  const {calls} = setup();
  const event = click(LIST);
  assert.equal(event.defaultPrevented, false);
  await later();
  assert.deepEqual([calls.left.length, calls.shown, now], [0, 0, 0]);
});

test('다른 화면·다른 글·새 글 링크와 새 창으로 여는 누름은 가로채지 않는다', async () => {
  const {steps, calls} = setup();
  steps.enter('read', '7');
  for (const href of ['https://hojinlee.com/workspace/', LIST + '?read=8', 'https://hojinlee.com/editor/new/', 'https://other.example/editor/']) {
    const event = click(href);
    assert.equal(event.defaultPrevented, false, href);
  }
  assert.equal(click(LIST, {ctrlKey:true}).defaultPrevented, false);
  assert.equal(click(LIST, {button:1}).defaultPrevented, false);
  assert.equal(click(LIST, {target:'_blank'}).defaultPrevented, false);
  assert.equal(click(LIST, {link:false}).defaultPrevented, false);
  await later();
  assert.deepEqual(calls.left, []);
  assert.equal(location.href, LIST + '?read=7');
});

test('다른 기능 화면에서 사이드바 글로 돌아오면 보던 글이 아니라 목록에서 시작한다', async () => {
  const {steps, calls} = setup();
  steps.enter('read', '7');
  // 다른 화면으로 떠났다가(작업공간은 글 화면을 간직한다) 메뉴의 '글'로 돌아온다
  history.pushState(null, '', '/workspace/');
  history.pushState(null, '', LIST);
  steps.show();
  assert.equal(calls.shown, 1);
  assert.equal(location.href, LIST);
  assert.equal(entries.length, 4, '글을 다시 열지 않는다');
  assert.deepEqual(calls.opened, []);
  // 목록으로 맞춰졌으니 다시 눌러도 받지 않는다
  assert.equal(click(LIST).defaultPrevented, false);
});

test('다른 화면에서 돌아와도 쓰던 것이 있으면 보던 글을 그대로 둔다', async () => {
  const {steps, calls} = setup({unsaved:true});
  steps.enter('edit', '7');
  history.pushState(null, '', '/workspace/');
  history.pushState(null, '', LIST);
  steps.show();
  assert.equal(calls.shown, 0);
  assert.equal(location.href, LIST + '?edit=7');
});

test('다른 화면에서 글 하나를 골라 오면(대시보드 수신함) 그 글을 연다', async () => {
  const {steps, calls} = setup();
  history.pushState(null, '', LIST + '?read=9');
  steps.show();
  await later();
  assert.deepEqual(calls.opened, [{mode:'read', id:'9'}]);
  assert.equal(location.href, LIST + '?read=9');
});

test('첫 글 로딩 중 떠났다가 목록 재진입하면 숨김을 복구하고 늦은 실패 응답은 무시한다', async () => {
  let finish;
  const {steps, calls} = setup({open:() => new Promise(resolve => { finish = resolve; })});
  history.replaceState(null, '', LIST + '?read=7');
  calls.hidden = steps.start(); // 실제 화면도 최초 글 주소면 목록을 숨긴다
  assert.equal(calls.hidden, true);
  assert.deepEqual(calls.opened, [{mode:'read', id:'7'}]);

  history.pushState(null, '', '/workspace/');
  history.pushState(null, '', LIST);
  steps.show();
  assert.equal(calls.hidden, false);
  assert.equal(calls.shown, 1);
  finish(false);
  await later();
  assert.equal(location.href, LIST);
  assert.equal(calls.shown, 1, '취소된 글 조회가 목록을 다시 닫거나 기록을 바꾸지 않는다');
});

test('첫 글 로딩을 취소한 후 같은 글을 다시 열 수 있고 이전 응답이 새 요청을 지우지 않는다', async () => {
  const pending = [];
  const {steps, calls} = setup({open:() => new Promise(resolve => { pending.push(resolve); })});
  history.replaceState(null, '', LIST + '?read=7');
  assert.equal(steps.start(), true);
  history.pushState(null, '', '/workspace/');
  history.pushState(null, '', LIST);
  steps.show();
  history.pushState(null, '', LIST + '?read=7');
  steps.show();
  assert.equal(pending.length, 2, '같은 ID여도 취소한 요청을 재사용하지 않는다');
  pending[0](false);
  await later();
  assert.equal(location.href, LIST + '?read=7');
  assert.equal(calls.shown, 1);
  pending[1](true);
  await later();
  assert.equal(steps.enter('read', '7'), true);
  assert.equal(location.href, LIST + '?read=7');
});

test('묶음 페이지에서 연 글은 목록으로를 누르면 묶음 페이지로 돌아간다', async () => {
  const {steps, calls} = setup();
  steps.enter('group', 'g1');
  assert.equal(location.href, LIST + '?group=g1');
  steps.enter('read', '7');
  steps.enter('edit', '7'); // 읽기와 편집 사이를 오가도 묶음 위다
  steps.enter('read', '7');
  assert.equal(entries.length, 3, '묶음 페이지 위에 글 하나가 쌓인다');

  await steps.exit();
  await later();
  assert.equal(location.href, LIST + '?group=g1');
  assert.deepEqual(calls.opened, [{mode:'group', id:'g1'}]);
  assert.equal(calls.shown, 0, '글 목록을 거치지 않는다');

  steps.enter('group', 'g1');
  await steps.exit();
  await later();
  assert.equal(location.href, LIST);
  assert.equal(calls.shown, 1);
});

test('묶음 페이지에서 연 글에서도 사이드바 글은 글 목록으로 간다', async () => {
  const {steps, calls} = setup();
  steps.enter('group', 'g1');
  steps.enter('read', '7');
  click(LIST);
  await later();
  assert.equal(location.href, LIST);
  assert.equal(now, 0);
  assert.equal(calls.shown, 1);
  assert.deepEqual(calls.opened, []);
});

test('묶음에서 연 글에서 뒤로 가면 묶음 페이지다', async () => {
  const {steps, calls} = setup();
  steps.enter('group', 'g1');
  steps.enter('read', '7');
  history.go(-1);
  await later();
  assert.equal(location.href, LIST + '?group=g1');
  assert.deepEqual(calls.opened, [{mode:'group', id:'g1'}]);
  assert.equal(calls.shown, 0);
});

test('화면을 치우면 사이드바 클릭을 더 받지 않는다', async () => {
  const {steps, calls} = setup();
  steps.enter('read', '7');
  steps.dispose();
  active = null;
  assert.equal(click(LIST).defaultPrevented, false);
  await later();
  assert.deepEqual(calls.left, []);
});
