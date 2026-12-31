import test from 'node:test';
import assert from 'node:assert/strict';

const handlers = new Map(), documents = new Map();
globalThis.location = new URL('https://hojinlee.com/editor/');
globalThis.scrollY = 0;
globalThis.scrollTo = () => {};
const entries = [{url:location.href, state:null}]; let index=0;
const emit = () => {
  let stopped=false;
  const event={stopImmediatePropagation() { stopped=true; }};
  for(const {fn} of handlers.get('popstate') ?? []) { if(stopped) break; fn(event); }
};
globalThis.window={addEventListener(key,fn,options) {
  const list=handlers.get(key) ?? []; list.push({fn,options}); handlers.set(key,list);
},removeEventListener(key,fn) { handlers.set(key,(handlers.get(key) ?? []).filter(row=>row.fn!==fn)); }};
globalThis.document={addEventListener(key,fn) { documents.set(key,fn); }};
globalThis.history={scrollRestoration:'auto', get state() { return entries[index].state; },
  pushState(state,_,url) { const next=new URL(url,location.href); entries.splice(index+1); entries.push({url:next.href,state}); index++; globalThis.location=next; },
  replaceState(state,_,url) { const next=new URL(url,location.href); entries[index]={url:next.href,state}; globalThis.location=next; },
  go(by) { const next=index+by; if(next<0 || next>=entries.length) return; index=next; globalThis.location=new URL(entries[index].url); queueMicrotask(emit); },
};
const back=await import('../admin/back.js');
const {createListLocation}=await import('../admin/features/editor/list-location.js');
const {listFiltersFrom}=await import('../admin/features/editor/list-filters.js');
let state=listFiltersFrom(''), restores=0, popup=false, active=true;
const sync=createListLocation({state:()=>state,onRestore:s=>{state=s;restores++;},popupOpen:()=>popup,isActive:()=>active});
const settle=async()=>{await back.settled();await new Promise(r=>setImmediate(r));};

test('필터를 적용하고 뒤로·앞으로 이동하면 같은 필터 상태가 재현된다', async()=>{
  state={...state,status:'updated',writer:'pickle',tags:['SQL']}; await sync.sync();
  assert.equal(location.search,'?status=updated&writer=pickle&tag=SQL');
  history.go(-1); await settle(); assert.equal(state.status,'all'); assert.equal(state.writer,''); assert.deepEqual(state.tags,[]);
  history.go(1); await settle(); assert.equal(state.status,'updated'); assert.equal(state.writer,'pickle'); assert.deepEqual(state.tags,['SQL']);
});
test('검색 타이핑은 첫 변경만 새 기록, 다음 입력은 같은 기록에 반영한다', async()=>{
  const start=index; state={...state,query:'S'}; await sync.sync();
  state={...state,query:'SQL'}; await sync.sync(true); assert.equal(index,start+1);
  history.go(-1); await settle(); assert.equal(state.query,'');
  history.go(1); await settle(); assert.equal(state.query,'SQL');
});
test('열린 필터 팝업의 기록을 닫은 뒤에 조건을 목록 URL로 저장한다', async()=>{
  const box={get isOpen(){return popup;},requestClose(){popup=false;documents.get('ui-popup')({detail:box});}};
  popup=true; documents.get('ui-popup')({detail:box}); await settle();
  const before=location.href; state={...state,tags:['db']}; await sync.sync(); assert.equal(location.href,before);
  box.requestClose(); sync.afterPopup(); await settle(); await settle();
  assert.equal(location.search.includes('tag=db'),true); assert.equal(history.state.popups,undefined);
});
test('초기화는 URL에서 필터만 지우고 읽기 화면이나 해제 후에는 기록을 바꾸지 않는다', async()=>{
  state=listFiltersFrom(''); await sync.sync(); assert.equal(location.search,'');
  back.openStep('/editor/?read=a'); state={...state,tags:['hidden']}; await sync.sync(); assert.equal(location.search,'?read=a');
  back.closeStep('/editor/'); await settle();
  const count=restores; active=false; await sync.sync(); assert.equal(location.search,''); active=true;
  sync.dispose(); history.go(-1); await settle(); assert.equal(restores,count);
});
