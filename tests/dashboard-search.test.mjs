import test from 'node:test';
import assert from 'node:assert/strict';
import { postHits, productHits, taskHits } from '../admin/features/dashboard/search-logic.js';
import { searchWords } from '../admin/search.js';

test('통합 검색의 글: 제목·카테고리·태그·본문, 늦게 고친 것부터', () => {
  const drafts = [
    {id:'a', title:'커피 필터', category:'소비', topics:[], updated_at:'2026-12-01'},
    {id:'b', title:'표 설계', category:'개발', topics:['커피'], updated_at:'2026-12-03'},
    {id:'c', title:'본문만', category:'개발', topics:[], updated_at:'2026-12-02'},
  ];
  assert.deepEqual(postHits(drafts, searchWords('커피'), new Map([['커피', new Set(['c'])]])).map(post => post.id), ['b', 'c', 'a']);
  assert.deepEqual(postHits(drafts, searchWords('커피필터'), new Map()).map(post => post.id), ['a']);
});

test('통합 검색의 테스크: #번호, 이름, 결과, 요청, 팩트, 에픽, 태그. 낱말이 모두 있어야 한다', () => {
  const tasks = [
    {id:'t1', number:243, key:'logo', title:'로고 움직임', epic:{name:'작업 공간'}, log_entry:[{result:'PR을 올렸다'}], request:[{quote:'고개를 돌리게'}], fact:[{subject:'PR', value:'머지'}]},
    {id:'t2', number:7, key:'x', title:'다른 일', epic:null, log_entry:[], request:[], fact:[]},
  ];
  const tags = new Map([['t2', ['데이터 모델링']]]);
  const found = typed => taskHits(tasks, searchWords(typed), tags).map(task => task.number);
  assert.deepEqual(found('#243'), [243]);
  assert.deepEqual(found('#24'), []);
  assert.deepEqual(found('작업공간 고개'), [243]);
  assert.deepEqual(found('데이터모델링'), [7]);
  assert.deepEqual(found('로고 없는말'), []);
});

test('통합 검색의 프로덕트: 프로덕트마다 한 번, 산 줄이 모두 빠졌으면 excluded', () => {
  const coffee = {id:'p1', name:'모모스커피 부산 블렌드', category:'', lines:[], things:[]}, cup = {id:'p2', name:'커피 컵', category:'', lines:[], things:[]};
  const lines = [{product:coffee, name:'원두 200g', recognized:true, things:[]}, {product:coffee, name:'원두 500g', recognized:true, things:[]}, {product:cup, name:'커피 컵', recognized:false, things:[]}];
  coffee.lines = lines.slice(0, 2); cup.lines = lines.slice(2);
  const sources = {data:{lines, productById:new Map([['p1', coffee], ['p2', cup]])}, details:null, records:new Map(), tags:[], categoryText:() => ''};
  assert.deepEqual(productHits(sources, '커피').map(hit => [hit.product.id, hit.excluded]), [['p1', false], ['p2', true]]);
  assert.deepEqual(productHits(sources, '원두500g').map(hit => hit.product.id), ['p1']);
});
