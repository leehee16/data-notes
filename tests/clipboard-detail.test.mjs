// 클립보드 상세 창: 읽기 상태로 열리고, '편집'을 눌러야 고칠 수 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { JSDOM } from 'jsdom';

// 화면 파일은 빌드한 자리의 ../../design/ 을 부른다
registerHooks({resolve:(name, from, next) => next(name.replace(/^\.\.\/\.\.\/design\//, '../../../app/design/'), from)});
const { createItemDetail } = await import('../admin/features/clipboard/item-detail.js');

const {window} = new JSDOM('<body></body>');
Object.assign(globalThis, {window, document:window.document, Event:window.Event, CustomEvent:window.CustomEvent});
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };

const row = {id:'a', content:'첫 줄\n둘째 줄', created_at:'2027-01-02T00:00:00Z'};
function open(view = 'all', extra = {}) {
  const saved = [];
  const detail = createItemDetail({
    writes:{save:async (...args) => { saved.push(args); return {data:true}; }}, moves:{queue() {}},
    notice:{ok() {}, bad() {}, busy() {}, clear() {}}, getView:() => view, getCategories:() => [], refresh() {}, isDisposed:() => false,
  });
  detail.open({...row, ...extra});
  const names = () => [...detail.element.querySelectorAll('.ui-popup-foot > button')].map(node => node.getAttribute('aria-label') ?? node.textContent);
  const press = name => [...detail.element.querySelectorAll('.ui-popup-foot > button')].find(node => node.textContent === name).click();
  return {detail, saved, names, press, content:detail.element.querySelector('textarea')};
}

test('읽기 상태로 열린다. 복사가 주 버튼이고 Enter로 저장되지 않는다', () => {
  const {detail, saved, names, content} = open();
  assert.deepEqual(names(), ['휴지통으로', '보관', '편집', '복사']);
  assert.equal(content.readOnly, true);
  assert.equal(detail.element.querySelector('.clipboard-copy-main').textContent, '복사');
  detail.element.querySelector('form').dispatchEvent(new window.Event('submit', {cancelable:true}));
  assert.equal(saved.length, 0);
});

test('편집을 누르면 고칠 수 있고, 고치지 않고 취소하면 읽기로 돌아간다', async () => {
  const {names, press, content} = open();
  press('편집');
  assert.deepEqual(names(), ['취소', '저장']);
  assert.equal(content.readOnly, false);
  press('취소');
  await Promise.resolve();
  assert.deepEqual(names(), ['휴지통으로', '보관', '편집', '복사']);
  assert.equal(content.readOnly, true);
});

test('편집해서 저장하면 고친 내용을 보낸다', () => {
  const {detail, saved, press, content} = open();
  press('편집');
  content.value = '첫 줄';
  detail.element.querySelector('form').dispatchEvent(new window.Event('submit', {cancelable:true}));
  assert.equal(saved[0][1].content, '첫 줄');
});

test('휴지통과 보관본에는 편집이 없다', () => {
  assert.deepEqual(open('trash', {deleted_at:'2027-01-02T00:00:00Z'}).names(), ['복사', '되살리기']);
  assert.deepEqual(open('archive').names(), ['휴지통으로', '복사']);
});
