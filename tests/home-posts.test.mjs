import test from 'node:test';
import assert from 'node:assert/strict';
import { homeCards, newest } from '../lib/home-cards.js';
import { firstPicture } from '../lib/card-picture.js';

const posts = Array.from({length:40}, (_, i) => ({slug:'p' + i}));
test('고정한 글은 오래돼도 나오고 격자에서는 빠진다. 순서는 받은 그대로', () => {
  const {pinned, cards} = homeCards(posts, ['p39', 'p1', '내린 글']);
  assert.deepEqual(pinned.map(post => post.slug), ['p1', 'p39']);
  assert.equal(cards.length, newest);
  assert.deepEqual(cards.slice(0, 3).map(({post}) => post.slug), ['p0', 'p2', 'p3']);
  assert.deepEqual(homeCards([], ['p1']), {pinned:[], cards:[]});
});
test('묶음: 공개한 글이 두 편부터 카드가 되고, 가장 새 글의 자리에 놓이고, 든 글은 격자에서 빠진다', () => {
  const groups = [{id:'a', type:'series', name:'연재', slugs:['p6', 'p4', '내린 글', 'p2']}, {id:'b', type:'project', name:'만들기', slugs:['p9', 'p1']}, {id:'c', type:'series', name:'한 편', slugs:['p0']}];
  const {pinned, cards} = homeCards(posts.slice(0, 10), ['p4'], groups);
  assert.deepEqual(pinned.map(post => post.slug), ['p4']);
  assert.deepEqual(cards.map(card => card.post?.slug ?? card.group.id), ['p0', 'b', 'a', 'p3', 'p5', 'p7', 'p8']);
  assert.deepEqual(cards[1].posts.map(post => post.slug), ['p1', 'p9'], '프로젝트는 최신순');
  assert.deepEqual(cards[2].posts.map(post => post.slug), ['p6', 'p4', 'p2'], '시리즈는 쓴 차례대로');
});

const chart = rows => firstPicture([{type:'fence', info:'chart 제목', content:rows + '\n'}]);
const inside = value => value >= 0 && value <= 100;
test('막대: 줄마다 한 묶음, 음수는 0에서 왼쪽으로', () => {
  const {kind, groups} = chart('| 이름 | 값 |\n| 가 | 30 |\n| **나** | -10 |');
  assert.equal(kind, 'bars');
  assert.deepEqual(groups.map(([bar]) => [bar.from, bar.size]), [[25, 75], [0, 25]]);
  assert.equal(groups[1][0].color, 'var(--accent)');
});
test('선: 빈 값에서 끊고, 이웃이 없는 값은 점으로 남긴다', () => {
  const {kind, lines} = chart('| 달 | 가 |\n| 2026-01 | 1 |\n| 2026-02 | null |\n| 2026-03 | 3 |\n| 2026-04 | 2 |');
  assert.equal(kind, 'line');
  assert.equal(lines[0].d.match(/M/g).length, 2);
  assert.equal(lines[0].dots.length, 2);
  for (const value of lines[0].d.match(/[\d.]+/g).map(Number)) assert.ok(inside(value));
});
test('선: 로그 가로축은 열 배마다 같은 거리, 값이 모두 같아도 그린다', () => {
  const {lines} = chart('x: log\n| 비율 | 가 |\n| 1% | 5 |\n| 0.1% | 5 |\n| 10% | 5 |');
  assert.deepEqual(lines[0].d.match(/[ML]([\d.]+)/g).map(at => Number(at.slice(1))), [2, 50, 98]);
});
test('숫자가 없는 그래프는 넘어가고, 사진은 앞선 것이 이긴다', () => {
  assert.equal(chart('| 가 | 나 |\n| 글 | 글 |'), null);
  const photo = {type:'inline', children:[{type:'image', attrGet:() => '/a.png'}]};
  assert.deepEqual(firstPicture([photo, {type:'fence', info:'chart', content:'| 가 | 나 |\n| 글 | 1 |\n'}]), {kind:'image', src:'/a.png'});
  assert.equal(firstPicture([{type:'fence', info:'chart', content:'| 가 | 나 |\n| 글 | 1 |\n'}], {blocks:false}), null);
});
