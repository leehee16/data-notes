import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { JSDOM } from 'jsdom';
import { listFixture } from './helpers/list-fixture.mjs';
register('data:text/javascript,' + encodeURIComponent(`export const resolve = (name, context, next) => next(name.replace(/^\\.\\.\\/\\.\\.\\/design\\//, '../../../app/design/'), context);`));
const dom = new JSDOM('<!doctype html><body></body>', {url:'https://hojinlee.com/editor/'});
for(const key of ['window','document','location','history','CustomEvent','HTMLElement']) globalThis[key]=dom.window[key];
globalThis.scrollY=0; globalThis.scrollTo=()=>{};
globalThis.HTMLElement.prototype.showModal=function(){this.open=true;};
globalThis.HTMLElement.prototype.close=function(){this.open=false;this.dispatchEvent(new window.Event('close'));};
const {mountDraftManager}=await import('../admin/features/editor/draft-manager.js');
const {pageHead}=await import('../app/design/ui.js');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function mount(options) {
  const fixture=listFixture(options), head=pageHead('글');
  const manager=mountDraftManager(fixture.client,'owner',()=>{},head,{rights:{manage:true,create:true,edits:()=>true},categories:fixture.categories,
    catalog:{read:async()=>true,ready:Promise.resolve()},readDraft(){},showImages(){},openPublic(){},openGroup(){},leaveGroup(){}});
  document.body.append(head.element,manager.element);
  return {...fixture,manager};
}
const click=node=>node.dispatchEvent(new window.MouseEvent('click',{bubbles:true}));

test('실제 목록은 탭→툴바→조건→행, 기본 건수 없음, 복합 필터와 Clear all 적용', async()=>{
  const {manager}=mount({manyTags:true}); const root=manager.element;
  try {
    assert.equal(await manager.refresh(),true);
    assert.equal(root.querySelectorAll('.draft-line').length,3);
    assert.equal(root.querySelector('.draft-count').textContent,'');
    assert.equal(root.querySelector('.draft-manager-toolbar').nextElementSibling.classList.contains('draft-list-tools'),true);
    assert.equal(root.querySelector('[data-value="active"]').textContent,'글');
    assert.equal(root.querySelector('.draft-layout'),null); // 목록|간결 전환 없이 간결 뷰만
    assert.equal(root.querySelector('.draft-list-tools [data-value="compact"]'),null);
    assert.equal(root.querySelector('.draft-line-tags').querySelectorAll('.draft-line-tag').length,3);
    assert.equal(root.querySelector('.draft-line-tag-extra').textContent,'+2');
    const dialog=root.querySelector('dialog.draft-filter-dialog');
    click(root.querySelector('.ui-filter > button')); await wait(1);
    click(dialog.querySelector('.draft-filter-option[data-value="pickle"]'));
    const tagSearch = dialog.querySelector('.draft-tag-filter input');
    tagSearch.value = 'SQL'; tagSearch.dispatchEvent(new window.Event('input'));
    click(dialog.querySelector('.draft-filter-option[data-value="SQL"]'));
    assert.equal(root.querySelectorAll('.draft-line').length,1);
    assert.equal(root.querySelector('.draft-count').textContent,'1 results');
    assert.match(root.querySelector('.draft-active-filters').textContent,/writer:pickle.*tag:SQL/);
    dialog.close(); await wait(20);
    assert.match(location.search,/writer=pickle.*tag=SQL/);
    click(root.querySelector('.draft-active-filters [data-filter-key="tag:SQL"]'));
    assert.equal(root.querySelectorAll('.draft-line').length,2);
    click(root.querySelector('.draft-active-filters [data-filter-key="clear"]'));
    assert.equal(root.querySelectorAll('.draft-line').length,3);
    assert.equal(root.querySelector('.draft-count').textContent,'');
    await wait(20); assert.equal(location.search,'');
  } finally { manager.dispose();document.body.replaceChildren(); }
});
test('URL에서 수정됨/존재하지 않는 태그를 복원하고 실패한 본문 검색은 빈 상태에 갇히지 않는다', async()=>{
  history.replaceState(history.state,'','/editor/?status=updated');
  const {manager,calls}=mount({failBody:true}); const root=manager.element;
  try {
    assert.equal(await manager.refresh(),true);
    assert.deepEqual([...root.querySelectorAll('.draft-line')].map(n=>n.dataset.id),['b']);
    const search=root.querySelector('input.ui-search');
    search.value='없는본문'; search.dispatchEvent(new window.Event('input')); await wait(300);
    assert.equal(calls.some(call=>call.body),true);
    assert.equal(root.querySelector('p.ui-empty').hidden,false);
    assert.equal(root.querySelector('.draft-count').textContent,'0 results');
    history.replaceState(history.state,'','/editor/?tag=존재하지않음');
    window.dispatchEvent(new window.PopStateEvent('popstate'));
    assert.match(root.querySelector('.draft-active-filters').textContent,/존재하지않음/);
    assert.equal(root.querySelectorAll('.draft-line').length,0);
  } finally { manager.dispose();document.body.replaceChildren(); }
});
