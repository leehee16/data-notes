import test from 'node:test';
import assert from 'node:assert/strict';
import { homeCards, newest } from '../lib/home-cards.js';
import { shapeOf } from '../app/design/post-shape.js';

const posts = Array.from({length:40}, (_, i) => ({slug:'p' + i}));
test('고정한 글은 오래돼도 나오고 격자에서는 빠진다. 순서는 받은 그대로', () => {
  const {pinned, cards} = homeCards(posts, ['p39', 'p1', '내린 글']);
  assert.deepEqual(pinned.map(post => post.slug), ['p1', 'p39']);
  assert.equal(cards.length, newest);
  assert.deepEqual(cards.slice(0, 3).map(({post}) => post.slug), ['p0', 'p2', 'p3']);
  assert.deepEqual(homeCards([], ['p1']), {pinned:[], cards:[]});
});
test('묶음: 공개한 글이 두 편부터 카드가 되고, 가장 새 글의 자리에 놓이고, 든 글은 격자에서 빠진다', () => {
  const groups = [{id:'a', name:'연재', slugs:['p6', 'p4', '내린 글', 'p2']}, {id:'b', name:'만들기', slugs:['p9', 'p2', 'p1']}, {id:'c', name:'한 편', slugs:['p0']}];
  const {pinned, cards} = homeCards(posts.slice(0, 10), ['p4'], groups);
  assert.deepEqual(pinned.map(post => post.slug), ['p4']);
  assert.deepEqual(cards.map(card => card.post?.slug ?? card.group.id), ['p0', 'b', 'a', 'p3', 'p5', 'p7', 'p8']);
  assert.deepEqual(cards[1].posts.map(post => post.slug), ['p9', 'p2', 'p1'], '한 글이 두 묶음에 들 수 있다');
  assert.deepEqual(cards[2].posts.map(post => post.slug), ['p6', 'p4', 'p2'], '먼저 쓴 글부터');
});

test('그림이 없는 글의 도형: 같은 글은 늘 같고, 글마다 갈리고, 위쪽 절반은 바탕색뿐이다', () => {
  assert.equal(shapeOf('published-a'), shapeOf('published-a'));
  const shapes = new Set(posts.map(post => shapeOf(post.slug)));
  assert.ok(shapes.size > 15, shapes.size + '가지');
  for (const url of shapes) {
    const svg = decodeURIComponent(url.slice(url.indexOf(',') + 1));
    assert.match(svg, /^<svg [^>]*><rect x="0" y="0" width="100" height="100"/);
    for (const [, y, r] of svg.matchAll(/<circle [^>]*cy="([\d.]+)" r="([\d.]+)"/g)) assert.ok(y - r >= 48, svg);
  }
});
