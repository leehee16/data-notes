import test from 'node:test';
import assert from 'node:assert/strict';
import { autosave } from '../admin/features/editor/autosave.js';

const rest = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

test('손을 멈추고 2초 뒤에 한 번, 계속 쓰면 20초마다 저장한다', async t => {
  t.mock.timers.enable({apis:['setTimeout', 'Date'], now:1000});
  let count = 0;
  const saver = autosave(() => { count++; });
  saver.changed();
  t.mock.timers.tick(1500);
  saver.changed();
  t.mock.timers.tick(1500);
  await rest();
  assert.equal(count, 0);
  t.mock.timers.tick(500);
  await rest();
  assert.equal(count, 1);
  for (let i = 0; i < 25; i++) { saver.changed(); t.mock.timers.tick(1000); await rest(); }
  assert.equal(count, 2);
});

test('저장하는 동안 고친 것은 끝난 뒤에 저장하고, 두 번 겹쳐 돌지 않는다', async t => {
  t.mock.timers.enable({apis:['setTimeout', 'Date'], now:1000});
  let count = 0, finish;
  const saver = autosave(() => { count++; return new Promise(resolve => { finish = resolve; }); });
  const first = saver.now();
  await rest();
  saver.changed();
  assert.equal(saver.now(), first);
  t.mock.timers.tick(5000);
  await rest();
  assert.equal(count, 1);
  finish();
  await first;
  t.mock.timers.tick(2000);
  await rest();
  assert.equal(count, 2);
});

test('멈추면 기다리던 저장을 하지 않는다', async t => {
  t.mock.timers.enable({apis:['setTimeout', 'Date'], now:1000});
  let count = 0;
  const saver = autosave(() => { count++; });
  saver.changed();
  saver.stop();
  t.mock.timers.tick(30000);
  await rest();
  assert.equal(count, 0);
});
