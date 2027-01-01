// 쿼리 편집기: 실행과 칼럼 값은 고른 프로젝트의 run-query로 간다. 쿼리에 아는 테이블이 있으면 그 프로젝트가 골라진다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {JSDOM} from 'jsdom';
register('data:text/javascript,' + encodeURIComponent(`export const resolve = (name, context, next) => next(name.replace(/^\\.\\.\\/\\.\\.\\/design\\//, '../../../app/design/'), context);`));
const dom = new JSDOM('<!doctype html><body data-url="https://apps.example"></body>', {url:'https://hojinlee.com/schema/'});
for (const key of ['window', 'document', 'location', 'history', 'CustomEvent', 'HTMLElement']) globalThis[key] = dom.window[key];
globalThis.matchMedia = () => ({matches:false});
dom.window.HTMLElement.prototype.showModal = function () { this.open = true; };
dom.window.HTMLElement.prototype.close = function () { this.open = false; this.dispatchEvent(new dom.window.Event('close')); };
const {createFinder} = await import('../admin/features/schema/finder.js');
const {readFlow} = await import('../admin/features/schema/flow-logic.js');
const wait = () => new Promise(resolve => setTimeout(resolve, 20));

const DW = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/run-query', APPS = 'https://apps.example/functions/v1/run-query';
const project = (key, id) => {
  const tables = [{id, schema:id.split('.')[0], name:id.split('.')[1], view:false, note:'', key:['id'], columns:[{name:'id', type:'text', note:''}]}];
  return {key, tables, links:[], flow:readFlow(tables, [])};
};

test('실행할 프로젝트를 고르고, 쿼리의 테이블이 있으면 따라간다', async t => {
  const asked = [], before = globalThis.fetch;
  globalThis.fetch = async (url, options) => { asked.push([url, JSON.parse(options.body).sql]); return new Response(JSON.stringify({columns:['x'], rows:[], fetched_at:'2027-01-01T00:00:00Z'})); };
  const said = [], say = text => said.push(text);
  const client = {auth:{getSession:async () => ({data:{session:{access_token:'t'}}})}};
  const finder = createFinder({client, notice:{info:say, bad:say, ok:say, busy() {}, clear() {}, undo() {}, endUndo() {}}, openTable() {}, onChange() {}});
  t.after(() => { globalThis.fetch = before; finder.dispose(); finder.element.remove(); });
  document.body.append(finder.element);
  finder.set([project('hojin-dw', 'silver.orders'), project('hojin-apps', 'work.task')]);

  const input = finder.element.querySelector('textarea');
  const chip = key => finder.element.querySelector(`.schema-find-actions [data-value="${key}"]`);
  const picked = () => finder.element.querySelector('.schema-find-actions [aria-pressed="true"]').dataset.value;
  const write = sql => { input.value = sql; input.setSelectionRange(sql.length, sql.length); input.dispatchEvent(new dom.window.Event('input', {bubbles:true})); };
  const run = async () => { [...finder.element.querySelectorAll('.schema-find-actions button')].find(node => node.textContent === '실행').click(); await wait(); return asked.at(-1); };

  assert.equal(picked(), 'hojin-dw');
  write('select 1');
  assert.deepEqual(await run(), [DW, 'select 1']);
  chip('hojin-apps').click(); // 아는 테이블이 없으면 고른 곳에서 실행한다
  assert.deepEqual(await run(), [APPS, 'select 1']);
  write('select * from silver.orders');
  assert.equal(picked(), 'hojin-dw');
  assert.deepEqual(await run(), [DW, 'select * from silver.orders']);
  chip('hojin-apps').click();
  assert.equal(picked(), 'hojin-dw');
  assert.equal(said.at(-1), '이 쿼리의 테이블은 hojin-dw에 있어요.');
  write('select * from work.task');
  assert.equal(picked(), 'hojin-apps');
  assert.deepEqual(await run(), [APPS, 'select * from work.task']);

  finder.element.querySelector('.schema-find-row[data-project="hojin-apps"] .schema-find-open').click(); // 칼럼의 실제 값
  await wait();
  assert.equal(asked.at(-1)[0], APPS);
  assert.match(asked.at(-1)[1], /from work\.task/);
});
