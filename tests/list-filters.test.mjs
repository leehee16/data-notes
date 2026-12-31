import test from 'node:test';
import assert from 'node:assert/strict';
import { listFiltersFrom, listFiltersUrl, hasListFilters, matchesWriter, matchesTags, tagChoices, writerChoices, rowTags } from '../admin/features/editor/list-filters.js';
import { isPicked } from '../admin/features/editor/find-logic.js';

const posts = [
  {id:'a', writer:'w1', writers:{name:'pickle', badge:'pickle'}, category:'SQL', topics:['SQL', 'db', 'db', '분석']},
  {id:'b', writer:'w2', writers:{name:'pickle', badge:'dot'}, category:'통계', topics:['SQL', '분석']},
  {id:'c', writer:'w1', writers:{name:'pickle', badge:'pickle'}, category:'SQL', topics:['db']},
];
test('URL에 한글·특수문자·다중 태그·보기·정렬·탭을 저장하고 같은 상태로 복원한다', () => {
  const state = {tab:'trash', status:'updated', writer:'pickle', tags:['SQL', '데이터 & AI', 'SQL'], category:'개발', query:'  Git + SQL  ', show:'', sort:'title', layout:'compact'};
  const address = listFiltersUrl('https://hojinlee.com/editor/?keep=1#top', state);
  const url = new URL(address, 'https://hojinlee.com');
  assert.equal(url.searchParams.get('keep'), '1'); assert.equal(url.hash, '#top');
  assert.deepEqual(listFiltersFrom(url.search), {...state, query:'Git + SQL', tags:['SQL', '데이터 & AI']});
});
test('알 수 없는 상태·정렬·보기는 안전한 기본값, 존재하지 않는 작성자/태그는 제거하지 않는다', () => {
  const state = listFiltersFrom('?status=oops&sort=oops&layout=oops&tab=oops&writer=gone&tag=zero&tag=zero');
  assert.equal(state.status, 'all'); assert.equal(state.sort, 'updated'); assert.equal(state.layout, 'list'); assert.equal(state.tab, 'active');
  assert.equal(state.writer, 'gone'); assert.deepEqual(state.tags, ['zero']);
  assert.equal(listFiltersUrl('/editor/?q=abc&tag=SQL&status=read', listFiltersFrom('')), '/editor/');
});
test('건수는 실제 검색/필터가 있을 때만 표시하며 보기·정렬 변경은 필터로 세지 않는다', () => {
  assert.equal(hasListFilters(listFiltersFrom('')), false);
  assert.equal(hasListFilters(listFiltersFrom('?layout=compact&sort=title')), false);
  for (const query of ['?q=x','?writer=w1','?tag=SQL','?category=SQL','?status=updated','?show=private']) assert.equal(hasListFilters(listFiltersFrom(query)), true, query);
});
test('태그 글 수는 글별 중복을 빼고 빈도순, 최대 10개, 검색·더 보기로 모두 탐색한다', () => {
  const data = [...posts, {topics:Array.from({length:100}, (_, i) => 'tag' + String(i).padStart(3, '0'))}];
  const top = tagChoices(data);
  assert.equal(top.items.length, 10); assert.equal(top.total, 103); assert.equal(top.hasMore, true);
  assert.equal(top.items.find(row => row.value === 'db').count, 2);
  assert.equal(tagChoices(data, {expanded:true}).items.length, 103);
  assert.deepEqual(tagChoices(data, {query:'TAG099'}).items, [{value:'tag099', count:1}]);
  assert.deepEqual(tagChoices([], {selected:['SQL']}).items, [{value:'SQL', count:0}]);
  assert.equal(tagChoices(data, {selected:['tag099']}).items.some(row => row.value === 'tag099'), true);
});
test('동명이인 작성자는 ID로 구분하고 기존 이름 URL도 읽는다', () => {
  assert.equal(matchesWriter(posts[0], 'w1'), true); assert.equal(matchesWriter(posts[1], 'w1'), false);
  assert.equal(matchesWriter(posts[0], 'pickle'), true); assert.equal(matchesWriter(posts[0], 'gone'), false);
  assert.deepEqual(writerChoices(posts).map(row => [row.value, row.count]), [['w1',2], ['w2',1]]);
  assert.equal(isPicked(posts[0], {writer:'w1', tags:['SQL','db']}), true);
  assert.equal(isPicked(posts[1], {writer:'w1'}), false);
});
test('다중 태그는 AND 조건이며 없는 태그를 선택하면 0건이다', () => {
  assert.equal(matchesTags(posts[0], ['SQL','db']), true);
  assert.equal(matchesTags(posts[1], ['SQL','db']), false);
  assert.equal(matchesTags(posts[0], ['gone']), false);
  assert.equal(matchesTags(posts[0], []), true);
});
test('행의 태그는 카테고리 동일명과 중복을 빼고 최대 3개+추가 수만 보여 준다', () => {
  const post = {category:'ＳＱＬ', topics:['sql','a','a','b','c','d','e']};
  assert.deepEqual(rowTags(post), {shown:['a','b','c'], extra:2, hidden:['d','e']});
  assert.deepEqual(rowTags({}), {shown:[], extra:0, hidden:[]});
});
