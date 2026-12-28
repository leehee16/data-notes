import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

// 방문 기록만 흉내 낸 브라우저. 이동은 실제처럼 조금 뒤에 끝난다.
const entries = [{state:null, url:'http://x/list'}];
let now = 0;
const heard = [], listeners = [];
globalThis.location = {get href() { return entries[now].url; }};
globalThis.history = {
  get state() { return entries[now].state; },
  pushState(state, _, url) { entries.splice(now + 1); entries.push({state, url:new URL(url, location.href).href}); now++; },
  replaceState(state, _, url = location.href) { entries[now] = {state, url:new URL(url, location.href).href}; },
  go(by) { setTimeout(() => {
    if (!entries[now + by]) return;
    now += by;
    let stopped = false;
    const event = {stopImmediatePropagation() { stopped = true; }};
    for (const run of listeners) { run(event); if (stopped) return; }
    heard.push(location.href);
  }, 5); },
};
globalThis.window = {addEventListener:(_, run) => listeners.push(run)};
globalThis.document = new EventTarget();
globalThis.scrollY = 0;
globalThis.scrollTo = ({top}) => { globalThis.scrollY = top; };
const back = await import('../admin/back.js');
const { announcePopup } = await import('../app/design/ui.js');

const later = () => new Promise(resolve => setTimeout(resolve, 40));
const swipe = () => { history.go(-1); return later(); };
function box({asks = false} = {}) {
  const one = {isOpen:true, asked:0, close() { one.isOpen = false; announcePopup(one); }, requestClose() { if (asks) one.asked++; else one.close(); }};
  announcePopup(one);
  return one;
}

test('팝업은 뒤로 가면 닫히고, 버튼으로 닫아도 기록이 남지 않는다', async () => {
  const one = box();
  await later();
  assert.equal(now, 1);
  await swipe();
  assert.deepEqual([one.isOpen, now], [false, 0]);
  const two = box();
  await later();
  two.close();
  await back.settled();
  assert.equal(now, 0);
  assert.deepEqual(heard, [], '주소가 그대로면 화면은 모른다');
});

test('하나를 닫으면서 다른 것을 열면 기록은 하나다', async () => {
  const one = box();
  await later();
  one.close();
  const two = box();
  await later();
  assert.deepEqual([now, entries.length], [1, 2]);
  await swipe();
  assert.deepEqual([two.isOpen, now], [false, 0]);
});

test('쓰던 것이 있어 닫히지 않으면 있던 자리로 돌아온다', async () => {
  const one = box({asks:true});
  await later();
  await swipe();
  assert.deepEqual([one.isOpen, one.asked, now], [true, 1, 1]);
  one.close();
  await back.settled();
  assert.equal(now, 0);
});

test('글을 닫으면 목록의 보던 자리로 돌아오고, 되돌려도 그 자리를 잃지 않는다', async () => {
  scrollY = 600;
  back.openStep('/list?read=1');
  scrollY = 40;
  await swipe();
  back.takeSeat();
  assert.deepEqual([location.href, scrollY], ['http://x/list', 600]);
  back.openStep('/list?read=1');
  scrollY = 40;
  history.go(-1);
  await later();
  back.undoBack();
  await back.settled();
  assert.deepEqual([location.href, scrollY], ['http://x/list?read=1', 40]);
  back.closeStep('/list');
  await back.settled();
  assert.deepEqual([location.href, scrollY, now], ['http://x/list', 600, 0]);
});

test('글 링크로 간 글에서 뒤로 가면 보던 글이고, 닫으면 한 번에 목록이다', async () => {
  scrollY = 600;
  back.openStep('/list?read=1');
  scrollY = 300;
  back.openNext('/list?read=2');
  scrollY = 10;
  await swipe();
  back.takeSeat();
  assert.deepEqual([location.href, scrollY], ['http://x/list?read=1', 300]);
  back.openNext('/list?read=2');
  back.openNext('/list?read=3');
  back.closeStep('/list');
  await back.settled();
  assert.deepEqual([location.href, scrollY, now], ['http://x/list', 600, 0]);
});

test('주소로 바로 연 글을 닫으면 그 자리가 목록이 된다', async () => {
  history.replaceState(null, '', '/list?read=2');
  back.closeStep('/list');
  await back.settled();
  assert.deepEqual([location.href, now], ['http://x/list', 0]);
});

test('방문 기록은 admin/back.js에서만 만든다', async () => {
  for (const name of await readdir('admin', {recursive:true})) {
    if (!name.endsWith('.js') || name === 'back.js' || name.startsWith('vendor')) continue;
    assert.doesNotMatch(await readFile('admin/' + name, 'utf8'), /pushState\(/, name);
  }
});
