import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export const resolve = (name, context, next) => next(name.replace(/^\\.\\.\\/\\.\\.\\/design\\//, '../../../app/design/'), context);`));

function node(tag) {
  const events = new Map();
  const n = {tag, children:[], parentElement:null, className:'', attrs:{}, dataset:{}, hidden:false, value:'',
    get textContent() { return n.children.map(c => typeof c === 'object' ? c.textContent : c).join(''); },
    set textContent(v) { n.replaceChildren(v == null ? '' : String(v)); },
    setAttribute(k,v) { n.attrs[k]=String(v); },
    append(...children) { for (const child of children) { if (typeof child === 'object') child.parentElement=n; n.children.push(child); } },
    replaceChildren(...children) { for(const child of n.children) if(typeof child==='object') child.parentElement=null; n.children=[]; n.append(...children); },
    addEventListener(k,fn) { events.set(k,fn); }, click() { events.get('click')?.(); }, input() { events.get('input')?.(); },
    contains(child) { return child===n || n.children.some(c=>typeof c==='object' && c.contains(child)); },
    focus() { document.activeElement=n; },
  }; return n;
}
globalThis.document = {createElement:node, createElementNS:(_,tag)=>node(tag), activeElement:null, addEventListener() {}};
const {createListFilterView} = await import('../admin/features/editor/list-filter-view.js');
const events = [];
function make() { return createListFilterView({onTag:v=>events.push(['tag',v]), onWriter:v=>events.push(['writer',v]), onStatus:v=>events.push(['status',v]), onRemove:v=>events.push(['remove',v]), onClear:()=>events.push(['clear'])}); }
const data = {tagPosts:Array.from({length:20}, (_,i)=>({topics:['tag'+i]})), tags:[], writers:[{value:'p',name:'pickle',badge:'pickle',count:3}], writer:'', status:'updated', counts:{unread:2,updated:1,read:3}};

test('상위 10개·태그 검색·더 보기·선택 이벤트를 렌더링한다', () => {
  const view=make(); view.set(data);
  const [search,list,,more]=view.tags.children;
  assert.equal(list.children.length,10); assert.equal(more.hidden,false);
  list.children[0].click(); assert.equal(events.at(-1)[0],'tag');
  more.click(); assert.equal(list.children.length,20); assert.equal(more.attrs['aria-expanded'],'true');
  search.value='TAG19'; search.input(); assert.equal(list.children.length,1); assert.equal(list.children[0].dataset.value,'tag19');
  const before=list.children[0]; view.set({...data,tags:['tag19']});
  assert.equal(list.children[0],before); assert.equal(before.attrs['aria-pressed'],'true');
});
test('작성자는 같은 배지와 이름, 상태는 muted 개수 및 배타적인 선택을 사용한다', () => {
  const view=make(); view.set(data);
  const writer=view.writers.children[1]; assert.match(writer.textContent,/pickle.*3/); assert.match(writer.children[0].innerHTML,/writer-badge/);
  writer.click(); assert.deepEqual(events.at(-1),['writer','p']);
  const updated=view.states.children.find(n=>n.dataset.value==='updated');
  assert.equal(updated.attrs['aria-pressed'],'true'); assert.equal(updated.children[1].className,'draft-filter-count');
  updated.click(); assert.deepEqual(events.at(-1),['status','updated']);
});
test('활성 칩의 개별 해제와 Clear all은 동일한 상태를 바꾼다', () => {
  const view=make(); view.setActive([{key:'writer',label:'writer:pickle',writer:{badge:'pickle'}},{key:'tag:SQL',label:'#SQL',tag:true}]);
  assert.equal(view.active.hidden,false); assert.equal(view.active.children.length,3);
  view.active.children[1].click(); assert.deepEqual(events.at(-1),['remove','tag:SQL']);
  view.active.children[2].click(); assert.deepEqual(events.at(-1),['clear']);
  view.setActive([]); assert.equal(view.active.hidden,true);
});
