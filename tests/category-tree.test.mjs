import test from 'node:test';
import assert from 'node:assert/strict';
import {categoryTree, isCustom, isMaking} from '../admin/features/purchases/category-tree.js';
import {byText, pickedBy} from '../admin/features/purchases/purchases-model.js';

const row = (category, name_ko, parent = null) => ({category, parent, name_ko});
const seen = text => text.replaceAll('\u00a0', ' '); // 붙는 빈칸을 보통 빈칸으로
const names = [{key:'kitchen', name:'주방'}, {key:'computer', name:'컴퓨터·주변기기'}];
const standard = [row('el', '전자기기'), row('hg', '가정/원예 용품'), row('el-7', '전자기기 부대용품', 'el'), row('el-7-12', '입력 장치', 'el-7'), row('el-7-9', '메모리', 'el-7'), row('el-7-12-8', '키보드', 'el-7-12'), row('kitchen', null)];

test('처음 값은 표의 이름과 차례로 보이고 갈래가 없다', () => {
  const tree = categoryTree();
  tree.setNames(names);
  tree.take([row('kitchen', null), row('computer', null)]);
  assert.deepEqual([tree.text('kitchen'), seen(tree.lineText('kitchen')), tree.topOf('kitchen'), tree.fullText('kitchen')], ['주방', '주방', 'kitchen', '주방']);
  assert.deepEqual([tree.near('kitchen'), tree.near(null)], [['computer'], ['kitchen', 'computer']]);
  assert.deepEqual([tree.text('el-7'), tree.text(null), tree.topOf(null)], ['', '', null]);
});

test('표준 분류는 위 갈래까지 이름이 보이고, 직접 고친 이름이 먼저다', () => {
  const tree = categoryTree();
  tree.setNames([...names, {key:'el-7', name:'컴퓨터 용품'}]);
  tree.take(standard);
  assert.deepEqual([tree.text('el-7-12-8'), seen(tree.lineText('el-7-12-8')), tree.topOf('el-7-12-8')], ['키보드', '전자기기 › 컴퓨터 용품 › 입력 장치 › 키보드', 'el']);
  assert.equal(tree.fullText('el-7-9'), '전자기기 컴퓨터 용품 메모리');
  assert.deepEqual([tree.trail('el-7-9'), tree.trail(null), tree.lineText(null)], [['전자기기', '컴퓨터 용품', '메모리'], [], '']);
  assert.deepEqual([tree.near('el-7-12'), tree.near('el'), tree.near(null), tree.near('kitchen')], [['el-7-9'], ['hg'], ['el', 'hg'], ['computer']]);
  assert.deepEqual(['hg', 'el-7-12', 'computer', 'el-7-9', 'kitchen'].sort(tree.order), ['kitchen', 'computer', 'el-7-9', 'el-7-12', 'hg']);
});

test('규칙이 고른 카테고리에는 규칙이라고 붙는다', () => {
  assert.deepEqual([byText('rule'), byText('어떤 에이전트'), byText(null)], ['규칙', '어떤 에이전트', '']);
  assert.equal(pickedBy({category:'el', input_category:null, base_by:'rule'}), '규칙');
});

test('직접 만든 카테고리는 표준 분류의 갈래 아래에 있고, 다른 갈래처럼 보인다', () => {
  const tree = categoryTree();
  tree.take([...standard, row('my-3', '키보드 파우치', 'el-7-12-8')]);
  assert.deepEqual([seen(tree.lineText('my-3')), tree.topOf('my-3'), tree.above('my-3')], ['전자기기 › 전자기기 부대용품 › 입력 장치 › 키보드 › 키보드 파우치', 'el', ['my-3', 'el-7-12-8', 'el-7-12', 'el-7', 'el']]);
  assert.deepEqual([tree.above(null), isCustom('my-3'), isCustom('el-7')], [[], true, false]);
});

test('아래에 다른 카테고리가 있는 층은 고르지 않는다. 창구가 알려 주지 않으면 막지 않는다', () => {
  const tree = categoryTree();
  tree.take([{...row('el', '전자기기'), leaf:false}, {...row('el-1', '리모컨', 'el'), leaf:true}, row('el-2', '충전기', 'el')]);
  assert.deepEqual(['el', 'el-1', 'el-2', '없는 값', null].map(tree.isLeaf), [false, true, true, true, true]);
  tree.take([{...row('el-1', '리모컨', 'el'), leaf:false}, {...row('my-1', '만능 리모컨', 'el-1'), leaf:true}]);
  assert.deepEqual(['el-1', 'my-1'].map(tree.isLeaf), [false, true]);
});

test('같은 갈래 바로 아래의 이름이 겹치는지 본다', () => {
  const tree = categoryTree();
  tree.take([{category:'se', parent:null, name_ko:'서비스'}, {category:'se-4', parent:'se', name_ko:'실내 활동', leaf:true}, {category:'ae', parent:null, name_ko:'영화 표'}]);
  tree.setOwn([{category:'my-1', name:'영화', parent:'se'}, {category:'my-2', name:'공연', parent:'se'}]);
  assert.ok(tree.taken('my-1', '실내활동'));
  assert.ok(tree.taken('my-1', '공연'));
  assert.ok(!tree.taken('my-1', '영화'));
  assert.ok(!tree.taken('my-1', '영화표'));
});

test('갈래 아래의 마지막 층을 직접 만든 빈 것까지 모은다', () => {
  const tree = categoryTree();
  tree.take([{category:'el', parent:null, name_ko:'전자기기', leaf:false}, {category:'el-1', parent:'el', name_ko:'입력 장치', leaf:false}, {category:'el-1-1', parent:'el-1', name_ko:'키보드', leaf:true}, {category:'el-2', parent:'el', name_ko:'모니터', leaf:true}, {category:'fb', parent:null, name_ko:'식품', leaf:true}]);
  tree.setOwn([{category:'my-1', name:'조립 도구', parent:'el-1'}]);
  assert.deepEqual(tree.below('el').sort(), ['el-1-1', 'el-2', 'my-1']);
  assert.deepEqual(tree.below('el-1').sort(), ['el-1-1', 'my-1']);
  assert.deepEqual(tree.trail('my-1'), ['전자기기', '입력 장치', '조립 도구']);
});

test('만드는 중인 카테고리는 이름과 갈래만 보이고 고르는 목록에는 없다', () => {
  const tree = categoryTree();
  tree.take([{category:'el', parent:null, name_ko:'전자기기', leaf:false}, {category:'el-2', parent:'el', name_ko:'모니터', leaf:true}]);
  tree.hold('my-making-1', '조립 도구', 'el');
  assert.deepEqual([tree.text('my-making-1'), tree.trail('my-making-1'), isMaking('my-making-1'), isMaking('my-1')], ['조립 도구', ['전자기기', '조립 도구'], true, false]);
  assert.deepEqual([tree.below('el'), tree.near('el-2')], [['el-2'], []]);
});

test('직접 만든 것과 마지막 층 아래에는 5층까지 만든다. 표준의 위 층 아래는 몇 층이든 된다', () => {
  const tree = categoryTree();
  const chain = ['el', 'el-1', 'el-1-1', 'el-1-1-1', 'el-1-1-1-1', 'el-1-1-1-1-1'];
  tree.take(chain.map((category, i) => ({category, parent:chain[i - 1] ?? null, name_ko:'층' + (i + 1), leaf:i === chain.length - 1})));
  tree.take([{category:'se', parent:null, name_ko:'서비스', leaf:false}]);
  tree.setOwn([{category:'my-1', name:'영화', parent:'se'}, {category:'my-2', name:'극장', parent:'my-1'}, {category:'my-3', name:'상영관', parent:'my-2'}, {category:'my-4', name:'좌석', parent:'my-3'}]);
  assert.deepEqual([tree.isLeaf('my-1'), tree.isLeaf('my-4')], [false, true]); // 아래에 직접 만든 것이 있으면 위 층
  assert.deepEqual(['my-1', 'my-3', 'my-4'].map(tree.canHold), [true, true, false]); // my-4는 5층
  assert.deepEqual(['el-1-1-1-1', 'el-1-1-1-1-1', 'my-9'].map(tree.canHold), [true, false, false]); // 6층의 마지막 층 아래와 모르는 것은 안 됨
  assert.deepEqual(tree.below('se').sort(), ['my-4']);
});
