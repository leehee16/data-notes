// 글 목록의 줄: 읽음 점 → 카테고리 → 코멘트 수 → 제목(✓) → 쓴 사람과 때.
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

const {draftTiles} = await import('../admin/features/editor/draft-tiles.js');

const all = (node, name, found = []) => {
  if (typeof node !== 'object') return found;
  if ((node.className || node.attrs.class || '').split(' ').includes(name)) found.push(node);
  for (const child of node.children) all(child, name, found);
  return found;
};
const one = (node, name) => all(node, name)[0];
const row = {id:'p1', title:'제목', category:'통계', categories:{name:'통계'}, topics:['표본'], revision:2, created_at:'2026-12-30T11:07:00Z', writer:'claude', writers:{name:'Claude'}, publications:null};
const tiles = ({read = null, notes = 0} = {}) => draftTiles({rights:{manage:true, edits:() => true}, isPicking:() => false, readOf:() => read, notesOf:() => notes});

test('리스트의 줄: 안 읽은 점, 카테고리 칸, 코멘트 수, 제목, 때. 공개하지 않은 글에는 공개 표시가 없다', () => {
  const li = tiles({notes:3}).lineElement(row);
  assert.deepEqual(li.children.slice(0, 4).map(node => node.className.split(' ')[0]), ['draft-dot', 'draft-line-category', 'draft-notes', 'draft-line-main']);
  assert.equal(one(li, 'draft-dot').attrs['aria-label'], '제목 안 읽음 — 읽음으로 표시');
  assert.equal(one(li, 'draft-line-category').textContent, '통계');
  assert.equal(one(li, 'draft-notes').attrs['aria-label'], '코멘트 3개');
  assert.equal(one(li, 'draft-line-tags').textContent, '표본');
  assert.match(one(li, 'draft-line-by').textContent, /Claude.*20:07$/);
  assert.equal(one(li, 'draft-published').children.length, 0);
  assert.doesNotMatch(li.textContent, /나만 보기/);
});

test('공개한 글은 제목 뒤에 ✓, 읽은 뒤 고친 글은 그 말을 덧붙이고, 코멘트가 없으면 자리만 둔다', () => {
  const li = tiles({read:{read_revision:1}}).lineElement({...row, publications:{comments_public:false}, changed:true});
  const check = one(li, 'draft-published-check');
  assert.equal(check.href, '/notes/published-p1/');
  assert.equal(check.attrs['aria-label'], '제목 글만 공개, 공개된 글 열기');
  assert.equal(one(li, 'draft-row-changed').textContent, '바뀜');
  assert.equal(one(li, 'draft-read-note').textContent, '읽은 뒤 수정됨');
  assert.equal(one(li, 'draft-notes').textContent, '');
});

test('두 번째 줄은 태그 3개와 +N만 두고 카테고리와 같은 이름은 생략한다', () => {
  const li = tiles().lineElement({...row, topics:['통계','표본','SQL','모델','추정','검증','SQL']});
  const secondary = one(li, 'draft-line-secondary');
  assert.equal(one(li, 'draft-line-main').textContent, '제목');
  assert.deepEqual(all(secondary, 'draft-line-tag').map(node => node.textContent), ['표본','SQL','모델']);
  assert.equal(one(secondary, 'draft-line-tag-extra').textContent, '+2');
  assert.equal(one(secondary, 'draft-line-tag-extra').attrs['aria-label'], '다른 태그: 추정, 검증');
  assert.equal(one(li, 'draft-line-title').title, '제목');
});
test('태그 없는 글은 빈 두 번째 줄을 만들지 않고 긴 카테고리 이름을 보존한다', () => {
  const li = tiles().lineElement({...row, category:'아주 긴 데이터베이스 카테고리', topics:[]});
  assert.equal(one(li, 'draft-line-category').textContent, '아주 긴 데이터베이스 카테고리');
  assert.equal(one(li, 'draft-line-secondary').hidden, true);
});
