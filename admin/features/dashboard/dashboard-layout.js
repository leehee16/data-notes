import {recentDays} from '../tracker/activity-tracker.js';
const defaults=['quota','clipboard','collection'];
const valid=new Set(defaults);
const tracker=/^tracker:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function normalizeLayout(value){
 if(!Array.isArray(value))return [...defaults];
 return [...new Set(value.filter(k=>typeof k==='string'&&(valid.has(k)||tracker.test(k))))].slice(0,24);
}
function node(tag,text,cls){const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;}
function btn(text,action){const b=node('button',text,'button');b.type='button';b.onclick=action;return b;}
export function mountDashboardLayout({client,owner,widgets,trackerUrl,signal}){
 const panel=node('div',null,'dashboard-layout'),bar=node('div',null,'dashboard-layout-toolbar'),status=node('span',null,'dashboard-layout-status'),grid=node('div',null,'workspace-cards dashboard-layout-grid'),tools=node('div',null,'dashboard-layout-editor');
 status.setAttribute('role','status');panel.append(bar,tools,grid);
 let saved=[...defaults],draft=[...saved],editing=false,ready=false,loading=false,writing=false,dragged=null,seq=0;
 const options=new Map(widgets), cache=new Map();
 if(signal)signal.addEventListener('abort',()=>cache.clear(),{once:true});
 function move(key,target,focus){const i=draft.indexOf(key);if(i<0||target<0||target>=draft.length)return;draft.splice(i,1);draft.splice(target,0,key);render(focus);}
 function render(focus){
  if(signal?.aborted)return;
  const edit=btn('대시보드 편집',()=>{editing=true;draft=[...saved];render('add');});edit.disabled=!ready||writing;
  bar.replaceChildren(status,...(editing?[]:[edit]));tools.hidden=!editing;tools.replaceChildren();
  if(editing){
   const select=node('select');select.className='control';select.setAttribute('aria-label','추가할 카드');select.dataset.layoutFocus='add';
   select.append(new Option('추가할 카드 선택',''));for(const [key,w] of options)if(!draft.includes(key))select.append(new Option(w.name,key));
   const add=btn('추가',()=>{if(select.value&&draft.length<24){draft.push(select.value);render('add');}});add.disabled=writing||draft.length>=24||select.options.length<2;
   const save=btn('배치 저장',async()=>{
    writing=true;status.textContent='저장 중…';render();
    try{
     const response=await client.from('workspace_dashboard_layouts').upsert({user_id:owner,layout:{version:1,items:draft}},{onConflict:'user_id'}).abortSignal(signal);
     if(response.error)throw response.error;
     saved=[...draft];editing=false;status.textContent='배치를 저장했습니다.';
    }catch{status.textContent='저장하지 못했습니다. 다시 시도해 주세요.';}
    finally{writing=false;render('edit');}
   });save.disabled=writing;edit.dataset.layoutFocus='edit';
   const cancel=btn('취소',()=>{editing=false;draft=[...saved];status.textContent='';render('edit');});cancel.disabled=writing;
   select.disabled=writing;tools.append(select,add,save,cancel);
  } else edit.dataset.layoutFocus='edit';
  const layout=editing?draft:saved;
  const children=layout.map((key,index)=>{
   const w=options.get(key);const cell=node('div',null,'dashboard-layout-cell'+(w?.wide?' dashboard-layout-wide':''));
   if(editing){
    const row=node('div',null,'dashboard-layout-controls');
    const up=btn('↑',()=>move(key,index-1,key+'-up')),down=btn('↓',()=>move(key,index+1,key+'-down'));
    up.dataset.layoutFocus=key+'-up';down.dataset.layoutFocus=key+'-down';
    const name=w?.name??'기록 잔디';up.setAttribute('aria-label',name+' 위로');down.setAttribute('aria-label',name+' 아래로');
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
   return cell;
  });
  grid.replaceChildren(...children);
  if(!children.length)grid.append(node('p','표시된 카드가 없습니다. 편집에서 카드를 추가할 수 있어요.'));
  if(focus){const controls=[...panel.querySelectorAll('[data-layout-focus]')];const matching=controls.find(x=>x.dataset.layoutFocus===focus&&!x.disabled);(matching??controls.find(x=>x.dataset.layoutFocus===focus.replace(/-(up|down)$/,(all,side)=>side==='up'?'-down':'-up')&&!x.disabled)??controls.find(x=>x.dataset.layoutFocus==='add'))?.focus();}
 }
 function addTracker(row){
  const key='tracker:'+row.id, section=node('section',null,'workspace-section dashboard-tracker-card'), h=node('h2',row.name), link=node('a','잔디 열기');const destination=new URL(trackerUrl,location.href);destination.searchParams.set('tracker',row.id);link.href=destination.href;
  const main=node('div',null,'dashboard-tracker-body');const summary=node('p','최근 12주'), dots=node('div',null,'dashboard-tracker-dots');main.append(summary,dots);section.append(main,link);
  const tile=node('div',null,'workspace-tile');h.className='workspace-tile-label';tile.append(section,h);options.set(key,{name:row.name+' · 잔디',element:tile});
  return async()=>{
   // 읽는 중이거나 이미 읽었으면 다시 부르지 않는다. 실패하면 캐시에서 빼서 다시 읽을 수 있게 한다.
   if(cache.has(key))return;
   cache.set(key,true);
   summary.textContent='최근 12주';dots.replaceChildren();
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts().filter(x=>x.type!=='literal');
   const t=Object.fromEntries(today.map(x=>[x.type,x.value]));const date=t.year+'-'+t.month+'-'+t.day,days=recentDays(date);
   try{
    const {data,error}=await client.rpc('tracker_v2_day_counts',{p_tracker_id:row.id,p_category_id:null,p_from:days[0],p_to:date}).abortSignal(signal);
    if(error)throw error;
    const counts=new Set((data??[]).map(x=>x.record_date));summary.textContent='최근 12주 · '+counts.size+'일 기록';
    for(const day of days){const dot=node('span');dot.dataset.recorded=String(counts.has(day));dot.dataset.future=String(day>date);dot.title=day;dots.append(dot);}
   }catch{
    cache.delete(key);
    if(!signal?.aborted){summary.textContent='최근 기록을 읽지 못했습니다. ';const retry=btn('다시 읽기',()=>void tasks.get(key)?.());summary.append(retry);}
   }
  };
 }
 const tasks=new Map();
 // 트래커 목록을 못 읽었을 때와 목록에 정말 없는 트래커를 구분해 보여 준다.
 let trackersFailed=false,trackersLoading=false;
 function missingTracker(){
  if(!trackersFailed)return node('p','연결된 트래커를 찾을 수 없습니다.');
  const box=node('p','트래커 목록을 읽지 못했습니다. ');box.append(btn('다시 읽기',reloadTrackers));return box;
 }
 async function reloadTrackers(){
  if(trackersLoading)return;
  trackersLoading=true;
  try{
   const {data,error}=await client.from('trackers').select('id,name').is('parent_tracker_id',null).order('name').limit(100).abortSignal(signal);
   if(signal?.aborted)return;
   trackersFailed=Boolean(error);
   if(!error)for(const row of (data??[]))if(!tasks.has('tracker:'+row.id))tasks.set('tracker:'+row.id,addTracker(row));
  }catch{trackersFailed=true;}
  finally{trackersLoading=false;}
  if(!signal?.aborted)render();
 }
 const observer=new MutationObserver(()=>{for(const key of editing?draft:saved)if(tasks.has(key))void tasks.get(key)();});
 observer.observe(grid,{childList:true});
 signal?.addEventListener('abort',()=>observer.disconnect(),{once:true});
 async function init(){
  if(loading)return;
  loading=true;ready=false;status.textContent='';render();
  const token=++seq;
  const [p,r]=await Promise.allSettled([
   client.from('workspace_dashboard_layouts').select('layout').eq('user_id',owner).maybeSingle().abortSignal(signal),
   client.from('trackers').select('id,name').is('parent_tracker_id',null).order('name').limit(100).abortSignal(signal),
  ]);
  if(token!==seq||signal?.aborted)return;
  loading=false;
  trackersFailed=!(r.status==='fulfilled'&&!r.value.error);
  if(!trackersFailed)for(const row of (r.value.data??[]))if(!tasks.has('tracker:'+row.id))tasks.set('tracker:'+row.id,addTracker(row));
  if(p.status==='fulfilled'&&!p.value.error){
   saved=normalizeLayout(p.value.data?.layout?.version===1?p.value.data.layout.items:null);
   ready=true;
  }else status.textContent='저장된 배치를 읽지 못해 기본 배치를 표시합니다.';
  render();if(!ready)bar.append(btn('다시 읽기',init));
 }
 render();void init();return panel;
}
