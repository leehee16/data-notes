import {todayChecks} from '../tracker/today-checks.js';
import {button,el as node,empty,iconButton,pick} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {canWrite} from '../../auth-session.js';
const defaults=['search','inbox','quota','clipboard'];
const valid=new Set([...defaults,'location','iphone']);
const tracker=/^tracker:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function normalizeLayout(value){
 if(!Array.isArray(value))return [...defaults];
 return [...new Set(value.filter(k=>typeof k==='string'&&(valid.has(k)||tracker.test(k))))].slice(0,24);
}
const btn=(text,onClick,options)=>button(text,{...options,onClick});
export function mountDashboardLayout({client,owner,widgets,trackerUrl,signal,access,trackerAccess}){
 // dashboard 권한이 read면 배치 편집을 감추고, tracker 권한이 read면 '오늘 체크'의 버튼을 감춘다.
 const canEdit=canWrite(access);
 const panel=node('div',null,'dashboard-layout'),bar=node('div',null,'dashboard-layout-toolbar'),grid=node('div',null,'workspace-cards dashboard-layout-grid'),tools=node('div',null,'dashboard-layout-editor');
 const notice=createNotice(panel);panel.append(bar,tools,grid);
 let saved=[...defaults],draft=[...saved],editing=false,ready=false,loading=false,writing=false,dragged=null,seq=0;
 const options=new Map(widgets), cache=new Map();
 const kept=new Map(); // 키 → 편집 중이 아닐 때의 칸. 다시 그려도 제자리에 두어야 치던 검색창의 커서가 남는다
 if(signal)signal.addEventListener('abort',()=>cache.clear(),{once:true});
 function move(key,target,focus){const i=draft.indexOf(key);if(i<0||target<0||target>=draft.length)return;draft.splice(i,1);draft.splice(target,0,key);render(focus);}
 function render(focus){
  if(signal?.aborted)return;
  const edit=canEdit?btn('대시보드 편집',()=>{editing=true;draft=[...saved];render('add');},{className:'button-quiet',small:true}):null;
  if(edit){edit.disabled=!ready||writing;edit.dataset.layoutFocus='edit';}
  bar.replaceChildren(...(editing||!edit?[]:[edit]));tools.hidden=!editing;tools.replaceChildren();
  if(editing){
   const select=pick([['','추가할 카드 고르기'],...[...options].filter(([key])=>!draft.includes(key)).map(([key,w])=>[key,w.name])],{label:'추가할 카드'});select.dataset.layoutFocus='add';
   const add=btn('추가',()=>{if(select.value&&draft.length<24){draft.push(select.value);render('add');}});add.disabled=writing||draft.length>=24||select.options.length<2;
   const save=btn('저장',async()=>{
    writing=true;notice.busy('저장 중…');render();
    try{
     const response=await client.from('workspace_dashboard_layouts').upsert({user_id:owner,layout:{version:1,items:draft}},{onConflict:'user_id'}).abortSignal(signal);
     if(response.error)throw response.error;
     saved=[...draft];editing=false;notice.ok('배치를 저장했어요.');
    }catch{notice.bad('저장하지 못했어요. 다시 눌러 주세요.');}
    finally{writing=false;render('edit');}
   },{primary:true});save.disabled=writing;
   const cancel=btn('취소',()=>{editing=false;draft=[...saved];notice.clear();render('edit');});cancel.disabled=writing;
   select.disabled=writing;tools.append(select,add,cancel,save);
  }
  const layout=editing?draft:saved;
  const active=typeof document==='undefined'?null:document.activeElement;
  const typing=!focus&&active&&grid.contains(active)?active:null;
  const children=layout.map((key,index)=>{
   const w=options.get(key);
   // 연결이 끊긴 트래커 슬롯은 평소 화면에서 숨긴다. 편집 중에는 숨기기·순서 바꾸기를 할 수 있게 남기고,
   // 목록을 못 읽은 경우(trackersFailed)에는 다시 읽기 버튼을 보여 준다.
   if(!w&&!editing&&!trackersFailed)return null;
   const before=!editing&&w?kept.get(key):null;
   if(before&&before.firstChild===w.element)return before;
   const cell=node('div',null,'dashboard-layout-cell'+(w?.wide?' dashboard-layout-wide':'')+(w?.full?' dashboard-layout-full':''));
   if(editing){
    const row=node('div',null,'dashboard-layout-controls');
    const name=w?.name??'트래커';
    const up=iconButton(name+' 위로','M12 19V5m-6 6 6-6 6 6',{hint:'위로',onClick:()=>move(key,index-1,key+'-up')}),down=iconButton(name+' 아래로','M12 5v14m-6-6 6 6 6-6',{hint:'아래로',onClick:()=>move(key,index+1,key+'-down')});
    up.dataset.layoutFocus=key+'-up';down.dataset.layoutFocus=key+'-down';
    up.disabled=writing||index===0;down.disabled=writing||index===layout.length-1;
    const hide=btn('숨기기',()=>{draft=draft.filter(k=>k!==key);render('add');});hide.disabled=writing;hide.setAttribute('aria-label',name+' 숨기기');
    const handle=node('span','⠿','dashboard-layout-handle');handle.draggable=!writing;handle.title='끌어서 순서 바꾸기';handle.setAttribute('aria-hidden','true');
    handle.ondragstart=e=>{dragged=key;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',key);};
    handle.ondragend=()=>{dragged=null;};
    cell.ondragover=e=>{if(dragged&&!writing)e.preventDefault();};
    cell.ondrop=e=>{if(dragged&&!writing){e.preventDefault();const from=dragged;dragged=null;move(from,index);}};
    row.append(handle,up,down,hide);cell.append(row);
   }
   cell.append(w?.element??missingTracker());
   if(!editing&&w)kept.set(key,cell);
   return cell;
  }).filter(Boolean);
  // 칸 안에 커서가 있으면 제자리에 있는 칸은 빼지 않는다(뺐다 넣으면 치던 자리와 한글 조합이 끊긴다)
  if(typing){
   let next=grid.firstChild;
   for(const cell of children){if(cell===next)next=next.nextSibling;else grid.insertBefore(cell,next);}
   while(next){const gone=next;next=next.nextSibling;gone.remove();}
   if(typing.isConnected&&document.activeElement!==typing)typing.focus({preventScroll:true});
  }else grid.replaceChildren(...children);
  if(!children.length)grid.append(empty(canEdit?'보여 줄 카드가 없어요. 대시보드 편집에서 추가할 수 있어요.':'보여 줄 카드가 없어요.'));
  if(focus){const controls=[...panel.querySelectorAll('[data-layout-focus]')];const matching=controls.find(x=>x.dataset.layoutFocus===focus&&!x.disabled);(matching??controls.find(x=>x.dataset.layoutFocus===focus.replace(/-(up|down)$/,(all,side)=>side==='up'?'-down':'-up')&&!x.disabled)??controls.find(x=>x.dataset.layoutFocus==='add'))?.focus();}
 }
 function addTracker(row){
  const key='tracker:'+row.id, section=node('section',null,'workspace-section dashboard-tracker-card'), h=node('h2',row.name), link=node('a','잔디 열기');const destination=new URL(trackerUrl,location.href);destination.searchParams.set('tracker',row.id);link.href=destination.href;
  const loading=createNotice(section),checks=todayChecks({client,trackerId:row.id,signal,notice:createNotice(section),access:trackerAccess}),again=btn('다시 읽기',()=>void tasks.get(key)?.(),{small:true});
  checks.element.classList.add('dashboard-tracker-body');section.append(checks.element,link);
  const tile=node('div',null,'workspace-tile');h.className='workspace-tile-label';tile.append(section,h);options.set(key,{name:row.name+' · 잔디',element:tile});
  return async()=>{
   // 읽는 중이거나 이미 읽었으면 다시 부르지 않는다. 실패하면 캐시에서 빼서 다시 읽을 수 있게 한다.
   if(cache.has(key))return;
   cache.set(key,true);
   again.remove();loading.busy('불러오는 중…');
   try{await checks.load();loading.clear();}
   catch{
    cache.delete(key);
    if(!signal?.aborted){loading.bad(row.name+' 기록을 불러오지 못했어요.');checks.element.append(again);}
   }
  };
 }
 const tasks=new Map();
 // 트래커 목록을 못 읽었을 때와 목록에 정말 없는 트래커를 구분해 보여 준다.
 const listNotice=createNotice(panel),trackersText='트래커 목록을 불러오지 못했어요.';
 let trackersFailed=false,trackersLoading=false;
 function missingTracker(){
  return trackersFailed?btn('다시 읽기',reloadTrackers,{small:true}):empty('연결된 트래커를 찾을 수 없어요.');
 }
 async function reloadTrackers(){
  if(trackersLoading)return;
  trackersLoading=true;
  try{
   const {data,error}=await client.schema('tracker').from('trackers').select('id,name').is('parent_tracker_id',null).order('name').limit(100).abortSignal(signal);
   if(signal?.aborted)return;
   trackersFailed=Boolean(error);
   if(error)listNotice.bad(trackersText);else listNotice.clear();
   if(!error)for(const row of (data??[]))if(!tasks.has('tracker:'+row.id))tasks.set('tracker:'+row.id,addTracker(row));
  }catch{trackersFailed=true;if(!signal?.aborted)listNotice.bad(trackersText);}
  finally{trackersLoading=false;}
  if(!signal?.aborted)render();
 }
 const observer=new MutationObserver(()=>{for(const key of editing?draft:saved)if(tasks.has(key))void tasks.get(key)();});
 observer.observe(grid,{childList:true});
 signal?.addEventListener('abort',()=>observer.disconnect(),{once:true});
 async function init(){
  if(loading)return;
  loading=true;ready=false;notice.clear();render();
  const token=++seq;
  const [p,r]=await Promise.allSettled([
   client.from('workspace_dashboard_layouts').select('layout').eq('user_id',owner).maybeSingle().abortSignal(signal),
   client.schema('tracker').from('trackers').select('id,name').is('parent_tracker_id',null).order('name').limit(100).abortSignal(signal),
  ]);
  if(token!==seq||signal?.aborted)return;
  loading=false;
  trackersFailed=!(r.status==='fulfilled'&&!r.value.error);
  if(!trackersFailed)for(const row of (r.value.data??[]))if(!tasks.has('tracker:'+row.id))tasks.set('tracker:'+row.id,addTracker(row));
  if(p.status==='fulfilled'&&!p.value.error){
   saved=normalizeLayout(p.value.data?.layout?.version===1?p.value.data.layout.items:null);
   ready=true;
  }else notice.bad('저장한 배치를 불러오지 못해 기본 배치를 보여 줘요.');
  if(ready&&trackersFailed&&saved.some(key=>tracker.test(key)))listNotice.bad(trackersText);
  render();if(!ready)bar.append(btn('다시 읽기',init,{small:true}));
 }
 render();void init();return panel;
}
