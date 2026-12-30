// 글 맨 밑의 글 전체 코멘트.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// 화면 코드의 ../../design/은 빌드 때 옮겨 놓는 자리라, 시험에서는 app/design을 읽는다.
register('data:text/javascript,' + encodeURIComponent(`export const resolve = (name, context, next) => next(name.replace(/^\\.\\.\\/\\.\\.\\/design\\//, '../../../app/design/'), context);`));

// 브라우저 없이 목록을 그려 보는 작은 DOM 흉내.
function createNode(tag) {
  const node = {
    tag, children:[], parent:null, className:'', attrs:{}, dataset:{}, hidden:false, inert:false, style:{setProperty() {}},
    get textContent() { return node.children.map(child => typeof child === 'string' ? child : child.textContent).join(''); },
    set textContent(value) { node.children = value === '' || value == null ? [] : [String(value)]; },
    classList:{
      add(...names) { node.className = [...new Set([...node.className.split(' '), ...names])].filter(Boolean).join(' '); },
      contains(name) { return node.className.split(' ').includes(name); },
    },
    setAttribute(name, value) { node.attrs[name] = String(value); },
    getAttribute(name) { return node.attrs[name] ?? null; },
    removeAttribute(name) { delete node.attrs[name]; },
    addEventListener() {},
    append(...items) {
      for (const item of items) {
        if (typeof item !== 'object') { node.children.push(String(item)); continue; }
        item.parent = node;
        node.children.push(item);
      }
    },
    replaceChildren(...items) { node.children = []; node.append(...items); },
    replaceWith(other) { const list = node.parent.children; list[list.indexOf(node)] = other; other.parent = node.parent; },
    after(other) { const list = node.parent.children; list.splice(list.indexOf(node) + 1, 0, other); other.parent = node.parent; },
  };
  return node;
}
globalThis.document = {createElement:createNode, createElementNS:(ns, tag) => createNode(tag), addEventListener() {}};

const {wholeSection} = await import('../admin/features/editor/reader-whole.js');

const all = (node, name, found = []) => {
  if (typeof node !== 'object') return found;
  if ((node.className || node.attrs.class || '').split(' ').includes(name)) found.push(node);
  for (const child of node.children) all(child, name, found);
  return found;
};
const one = (node, name) => all(node, name)[0];
test('글 전체 코멘트: 제목 없이 목록과 쓰는 칸, 남길 것도 쓸 권한도 없으면 감춘다', () => {
  const card = (place, comment) => Object.assign(createNode('article'), {textContent:comment.content});
  const show = (comments, {writable = true, failed = false} = {}) =>
    wholeSection({whole:true, comments, failed}, {writable:() => writable, commentCard:card});
  const box = show([{id:'a', content:'긴 것 같아요', created_at:'2026-12-30T11:40:00Z'}, {id:'b', reply_to:'a', content:'줄였어요', created_at:'2026-12-30T11:52:00Z'}]);
  assert.equal(box.children.some(child => child.tag === 'h3'), false);
  assert.equal(one(box, 'note-list').children.length, 1);
  assert.equal(all(box, 'note-compose').length, 1);
  assert.equal(box.hidden, false);
  assert.equal(show([], {writable:false}).hidden, true);
  const failed = show([], {failed:true});
  assert.equal(failed.hidden, false);
  assert.equal(all(failed, 'note-compose').length, 0);
});
