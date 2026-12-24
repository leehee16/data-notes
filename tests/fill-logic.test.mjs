import test from 'node:test';
import assert from 'node:assert/strict';
import { byCheck, emptyChoice, facts, filterGroups, nextAnswer, request, valueText } from '../admin/features/fill/fill-logic.js';

// 자료는 모두 지어낸 것. 화면은 어떤 칸, 답, 점검이 와도 그대로 그린다.
const columns = [
  {name:'c1', label:'무게', type:'numeric'}, {name:'c2', label:'칠한 날', type:'timestamp with time zone', when:true},
  {name:'c3', label:'냄새', type:'text', by:'c3_who'}, {name:'c4', label:'자리', type:'text', ask:'자리'},
];

test('칸은 온 순서대로, 빈 칸은 비었다고, 답을 고르는 칸은 빼고 보인다', () => {
  assert.deepEqual(facts(columns, {c1:0, c2:null, c3:'풀', c3_who:'규칙', c4:'위'}).map(f => [f.label, f.text, f.blank, f.by]), [['무게', '0', false, undefined], ['냄새', '풀', false, '규칙']]);
  assert.equal(facts(columns, {c1:null, c2:'2031-05-05T00:00:00Z', c3:null}).length, 3);
  assert.equal(valueText(1234.5), '1,234.5'); assert.equal(valueText(null), '—'); assert.equal(valueText(false), '아니요');
  assert.match(valueText('2031-05-05T15:30:00Z', 'timestamp with time zone'), /5\. 6\. .*00:30/);
});

test('직접 고른 답을 다시 누르면 비우고, 남이 정한 답은 직접 정한 것이 된다', () => {
  assert.equal(nextAnswer({value:'위', by:'직접'}, '위'), null);
  assert.equal(nextAnswer({value:'위', by:'규칙'}, '위'), '위');
  assert.equal(nextAnswer({value:'위', by:'직접'}, '아래'), '아래');
  assert.equal(nextAnswer({value:null, by:null}, '아래'), '아래');
});

test('필터는 온 것으로만 만들고, 없는 것은 숨긴다', () => {
  const facets = {
    asked:[{kind:'자리', by:null, count:3}, {kind:'자리', by:'로봇', count:1}], blank:[{column:'c1', label:'무게', count:0}, {column:'c3', label:'냄새', count:2}],
    checks:[{check:'처음 보는 점검', count:5}], values:[{table:'t', column:'c4', label:'자리', options:[{value:'위', count:7}, {value:'아래', count:0}]}],
  };
  let next = null;
  const groups = filterGroups(facets, emptyChoice(), choice => { next = choice; });
  assert.deepEqual(groups.map(g => [g.label, g.options.map(o => o.label)]), [['검토', ['자리 · 답할 것 3', '자리 · 로봇 1']], ['빈 칸', ['냄새 2']], ['걸린 점검', ['처음 보는 점검 5']], ['자리', ['위 7']]]);
  groups[0].onPick(groups[0].options[1].value);
  assert.deepEqual(request(next), {ask:{kind:'자리', by:'로봇'}});
  const again = filterGroups(facets, next, choice => { next = choice; });
  assert.ok(again[0].options[1].pressed && again[0].active);
  again[3].onPick('위');
  assert.deepEqual(request(next), {ask:{kind:'자리', by:'로봇'}, values:[{table:'t', column:'c4', value:'위'}]});
  filterGroups(facets, next, choice => { next = choice; })[0].onPick(groups[0].options[1].value);
  assert.deepEqual(request(next), {values:[{table:'t', column:'c4', value:'위'}]});
  assert.deepEqual(filterGroups({asked:[], blank:[], checks:[], values:[]}, emptyChoice(), () => {}), []);
});

test('점검은 이름마다 묶고 온 순서를 지킨다', () => {
  assert.deepEqual(byCheck([{check:'나', object:1}, {check:'가', object:2}, {check:'나', object:3}]).map(([check, found]) => [check, found.map(p => p.object)]), [['나', [1, 3]], ['가', [2]]]);
  assert.deepEqual(byCheck([]), []);
});
