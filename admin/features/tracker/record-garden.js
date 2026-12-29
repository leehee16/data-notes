import {button,chips,dot,el,empty,field,fold,page,pageHead,pager,pick} from '../../design/ui.js';
import {popup} from '../../design/popup.js';
import {createNotice} from '../../design/notice.js';
import {daysSince} from './days-since.js';
import {topicSources} from './topic-sources.js';
import {colorKeys,pickColor,shade,trackChip,trackerPalette} from './today-checks.js';

export function mountRecordGarden(client,initialTracker){
const root=page({width:'wide',className:'record-garden'});
root.innerHTML='\n<section class="ui-card record-card" aria-labelledby="rg-record-title">\n<div class="title-row"><h2 class="ui-card-title" id="rg-record-title">기록</h2></div>\n<div class="record-split">\n<div class="board"><svg viewBox="0 0 760 210" role="img" aria-label="카테고리별 누적 체크 기록" id="rg-plot"></svg></div>\n<div class="record-entry">\n<div class="date-area">\n<div class="section-title"><span class="muted" id="rg-range"></span></div>\n<div id="rg-days" role="group" aria-label="날짜 선택" class="days"></div></div>\n<div class="day-heading"><time id="rg-selected"></time></div>\n<div class="groups" id="rg-checks"></div>\n</div>\n</div>\n</section>\n<section class="ui-card category-totals" aria-labelledby="rg-totals-title"><div class="section-title"><h2 class="ui-card-title" id="rg-totals-title">집계</h2><span id="rg-totals-range" class="muted"></span></div><ul id="rg-totals"></ul></section>\n<section class="ui-card" aria-labelledby="rg-manage-title">\n<header class="manager-head"><h2 class="ui-card-title" id="rg-manage-title">트래커 관리</h2></header>\n<div id="rg-manage" class="tree"></div>\n<details id="rg-archive" class="ui-fold archive" hidden><summary id="rg-archive-title">보관함</summary><div class="archive-list" id="rg-archived"></div></details>\n<a class="record-settings" href="/trackers/?view=settings">연동 설정</a>\n</section>\n';

const logView=[...root.children];
const tabs=chips([{value:'log',label:'기록'},{value:'topics',label:'주제'}],{tabs:true,label:'보기',onChange:showTab});
root.prepend(pageHead('트래커').element,tabs.element);
const $=id=>root.querySelector('#rg-'+id);
const dates=pager({prevLabel:'이전 7일',nextLabel:'다음 7일',onPrev:()=>jump(-7),onToday:()=>jump(null),onNext:()=>jump(7)});
$('range').after(dates.element);
const newGroup=button('+ 카테고리',{small:true,onClick:()=>openEditor('group',null,null)});
root.querySelector('.manager-head').append(newGroup);
const palette=trackerPalette();
let groups=[];
const dateFmt=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const getDate=()=>{const p=Object.fromEntries(dateFmt.formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
const today=getDate(), shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+86400000*n).toISOString().slice(0,10);
const fmt=(d,o)=>new Intl.DateTimeFormat('ko-KR',{...o,timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
const short=d=>fmt(d,{month:'numeric',day:'numeric'});
let center=today,selected=today,editing=null;
const expanded=new Set();
let logs=new Map(),entries=new Map(),generation=0,writing=false,reading=false,recordsReady=false;
const controller=new AbortController(), signal=controller.signal;
const bubble=createNotice(root),loadBubble=createNotice(root);
const check=res=>{if(res.error)throw res.error;return res.data??[]};
async function readAll(makePage){
 const items=[];
 for(let from=0;!signal.aborted;from+=400){
  const result=check(await makePage().range(from,from+399).abortSignal(signal));
  items.push(...result);if(result.length<400)return items;
 }
 return items;
}
async function loadCatalog(){
 const [roots,children]=await Promise.all([
  readAll(()=>client.schema('tracker').from('trackers').select('id,name,color,parent_tracker_id').is('parent_tracker_id',null).order('name').order('id')),
  readAll(()=>client.schema('tracker').from('categories').select('id,tracker_id,name,archived_at,unit,unit_price').order('name').order('id')),
 ]);
 groups=roots.map((g,index)=>({id:g.id,name:g.name,color:pickColor(palette,g.color,index),tracks:[]}));
 const byId=new Map(groups.map(g=>[g.id,g]));
 for(const row of children)byId.get(row.tracker_id)?.tracks.push({id:row.id,name:row.name,archived:Boolean(row.archived_at),unit:row.unit??'',size:row.unit_price??1});
 if(!expanded.size&&groups.length)expanded.add(initialTracker&&byId.has(initialTracker)?initialTracker:groups[0].id);
}
function indexRecords(rows){
 for(const g of groups)g.tracks=g.tracks.filter(t=>!t.historical);
 const byId=new Map(groups.map(g=>[g.id,g]));
 const indexed=new Map(), nextLogs=new Map();
 for(const r of rows){
  const g=byId.get(r.tracker_id);if(!g)continue;
  const track=r.category_id??'legacy-'+r.tracker_id;
  if(!g.tracks.some(t=>t.id===track))g.tracks.push({id:track,name:r.category_id?'이전 기록':g.name,archived:true,historical:true});
  const key=r.record_date+'/'+track;
  (indexed.get(key)??(indexed.set(key,[]),indexed.get(key))).push(r);
  if(!nextLogs.has(r.record_date))nextLogs.set(r.record_date,new Set());
  nextLogs.get(r.record_date).add(track);
 }
 entries=indexed;logs=nextLogs;
}
async function loadRecords({catalog=false}={}){
 const request=++generation;
 reading=true;renderRecord();
 try{
  if(!recordsReady)loadBubble.busy('불러오는 중…');
  if(catalog)await loadCatalog();
  if(request!==generation||signal.aborted)return;
  // space 화면이 누적 집계라 처음부터 오늘까지 읽는다.
  const rows=await readAll(()=>client.schema('tracker').from('entries').select('id,tracker_id,category_id,record_date,source_id,amount')
   .lte('record_date',today).order('record_date').order('created_at').order('id'));
  if(request!==generation||signal.aborted)return;
  indexRecords(rows);reading=false;recordsReady=true;renderRecord();renderManage();topics.draw(topicList());loadBubble.clear();return true;
 }catch{
  if(request===generation&&!signal.aborted){reading=false;recordsReady=false;renderRecord();loadBubble.bad('기록을 불러오지 못했어요. 새로고침해 주세요.');}
  return false;
 }
}
async function write(work,after){
 if(writing||signal.aborted)return;
 writing=true;
 try{await work();if(!signal.aborted)await after()}
 catch{if(!signal.aborted)bubble.bad('저장하지 못했어요. 다시 눌러 주세요.')}
 finally{writing=false}
}
const validGroups=()=>groups.filter(g=>!g.archived);
// '주제' 탭: 주제는 보관하지 않은 트래커 항목 하나다. 색은 기록과 같게 쓴다.
const topicList=()=>validGroups().flatMap(g=>trackDots(g).filter(t=>!t.archived&&!t.historical).map(t=>({id:t.id,name:t.name,group:g.name,color:t.color})));
const topics=topicSources({client,signal,notice:bubble,today});
topics.element.hidden=true;
root.append(topics.element,topics.popup);
function showTab(tab){
 for(const node of logView)node.hidden=tab!=='log';
 topics.element.hidden=tab!=='topics';
 if(tab!=='topics')return;
 topics.draw(topicList());
 if(!loadedTopics)loadTopics();
}
let loadedTopics=false;
async function loadTopics(){
 loadBubble.busy('불러오는 중…');
 try{
  await topics.load();if(signal.aborted)return;
  loadedTopics=true;loadBubble.clear();topics.draw(topicList());
 }catch{if(!signal.aborted)loadBubble.bad('주제를 불러오지 못했어요. 새로고침해 주세요.')}
}
const validTracks=g=>g.tracks.filter(t=>!t.archived);
const getLogs=d=>logs.get(d)||new Set();
const trackDots=g=>g.tracks.map((t,i)=>({...t,color:shade(g.color,i)}));
const all=()=>groups.flatMap(trackDots);
const make=el;
function renderDates(focus){
 const start=shift(center,-3),end=shift(center,3);
 $('range').textContent=short(start)+' – '+short(end);
 dates.next.disabled=center===today;
 $('days').replaceChildren(...Array.from({length:7},(_,i)=>{
   const day=shift(start,i),list=all().filter(t=>getLogs(day).has(t.id));
   const control=make('button',null,'day');
   control.type='button';control.setAttribute('aria-label',day+' · '+list.length+'개 기록');control.onclick=()=>{selected=day;renderRecord('day:'+day)};
   control.dataset.day=day;control.disabled=day>today;control.setAttribute('aria-pressed',String(day===selected));
   if(day===today)control.setAttribute('aria-current','date');
   const dots=make('span',null,'dots');dots.append(...list.map(t=>dot(t.color)));
   control.append(make('span',fmt(day,{weekday:'short'}),'weekday'),make('strong',Number(day.slice(-2))),dots);
   return control;
 }));
 if(focus?.startsWith('day:')) $('days').querySelector('[data-day="'+selected+'"]')?.focus({preventScroll:true});
}
const svg=(tag,attrs)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));return e};
function aggregates(){
 const start=shift(selected,-6), groupsWithStats=[];
 for(const group of groups){
  const tracks=trackDots(group), lookup=new Map(tracks.map(t=>[t.id,t]));
  const points=[];const days=new Set();let last;
  for(const [day,ids] of logs){
   // 마지막 기록일은 집계 기간과 상관없이 오늘까지의 모든 기록에서 찾는다.
   if(!(last>=day)&&[...ids].some(id=>lookup.has(id)))last=day;
   if(day<start||day>selected)continue;
   for(const id of ids)if(lookup.has(id)){for(const _ of entries.get(day+'/'+id)??[])points.push({day,t:lookup.get(id)});days.add(day)}
  }
  if(!group.archived||points.length)groupsWithStats.push({group,points,days:days.size,since:daysSince(last,today)});
 }
 return groupsWithStats;
}
function renderTotals(stats){
 $('totals-range').textContent=short(shift(selected,-6))+' – '+short(selected);
 const rows=stats.map(({group,points,days,since})=>{
  const li=make('li',null,'category-total');li.dataset.category=group.id;
  li.append(dot(group.color),make('strong',group.name),make('small','기록 '+days+'일 · 체크 '+points.length+'개'+(since==null?'':' · D+'+since)));
  return li;
 });
 if(!rows.length)rows.push(make('li','카테고리를 추가하면 여기에 집계돼요.','ui-empty'));
 $('totals').replaceChildren(...rows);
}
// space 화면: 고른 날짜와 상관없이 모든 기록을 카테고리별 점 무리로 쌓아 가운데로 모은다.
const DOT=3.2,STEP=9,GAP=16;
function clusters(){
 return groups.map(group=>{
  const tracks=new Map(trackDots(group).map(t=>[t.id,t])),points=[];
  for(const [day,ids] of logs)for(const id of ids)if(tracks.has(id))
   for(let n=(entries.get(day+'/'+id)??[]).length;n>0;n--)points.push({day,t:tracks.get(id)});
  points.sort((p,q)=>p.day.localeCompare(q.day)||p.t.id.localeCompare(q.t.id));
  return {group,points,r:STEP*Math.sqrt(Math.max(0,points.length-1))+DOT};
 }).filter(c=>c.points.length).sort((a,b)=>b.points.length-a.points.length);
}
// 큰 무리를 가운데 두고, 나머지는 겹치지 않는 가장 가까운 자리에 둔다.
function pack(list,stretch){
 const placed=[];
 for(const c of list){
  for(let k=0;;k++){
   const angle=k*.5,far=k*.9;c.x=Math.cos(angle)*far*stretch;c.y=Math.sin(angle)*far/stretch;
   if(placed.every(o=>Math.hypot(c.x-o.x,c.y-o.y)>=c.r+o.r+GAP))break;
  }
  placed.push(c);
 }
 return placed;
}
function renderPlot(){
 const plot=$('plot'),board=plot.parentElement,split=getComputedStyle(plot).position==='absolute',width=Math.max(232,Math.floor(board.clientWidth||760));
 const base=width<540?240:280;
 board.style.setProperty('--plot-height',base+'px');
 const height=split?board.clientHeight:base;
 plot.setAttribute('viewBox','0 0 '+width+' '+height);
 const field=svg('g',{'data-gravity-field':''});
 const list=pack(clusters(),Math.sqrt(Math.min(2,Math.max(.6,width/height))));
 if(list.length){
  const lo=k=>Math.min(...list.map(c=>c[k]-c.r)),hi=k=>Math.max(...list.map(c=>c[k]+c.r));
  const left=lo('x'),right=hi('x'),top=lo('y'),bottom=hi('y');
  // 기록이 적으면 조금 키우고, 많으면 화면 안에 들어가게 줄인다.
  const scale=Math.min(1.6,(width-40)/(right-left),(height-40)/(bottom-top));
  const cx=width/2-(left+right)/2*scale,cy=height/2-(top+bottom)/2*scale;
  for(const {group,points,x,y} of list){
   const cluster=svg('g',{'data-category':group.id});
   points.forEach(({day,t},j)=>{
    const angle=j*2.399963-.7,far=STEP*Math.sqrt(j);
    const spot=svg('circle',{cx:cx+(x+Math.cos(angle)*far)*scale,cy:cy+(y+Math.sin(angle)*far)*scale,r:Math.max(1,DOT*scale),fill:t.color,
      class:'spot'+(day===selected?' current':''),'data-track':t.id,'data-date':day});
    const label=svg('title',{});label.textContent=short(day)+' '+t.name;spot.append(label);cluster.append(spot);
   });
   field.append(cluster);
  }
 }
 plot.replaceChildren(field);
}
function renderRecord(focus){
 renderDates(focus);renderPlot();renderTotals(aggregates());
 const hits=getLogs(selected);
 $('selected').dateTime=selected;$('selected').textContent=fmt(selected,{month:'long',day:'numeric',weekday:'short'});
 const visibleGroups=groups.map(g=>({g,items:trackDots(g).filter(t=>(!g.archived&&!t.archived)||hits.has(t.id))})).filter(x=>x.items.length);
 const none=empty(recordsReady?'아직 트래커가 없어요.':'');
 $('checks').replaceChildren(...(visibleGroups.length?visibleGroups.map(({g,items})=>{
   const box=make('section',null,'group'),rows=make('div',null,'track-list');box.append(make('h3',g.name),rows);
   for(const t of items){
     const date=selected,closed=g.archived||t.archived;
     const saved=entries.get(date+'/'+t.id)??[];
     // −는 손으로 넣은 마지막 줄부터, 손으로 넣은 것이 없으면 저절로 들어온 마지막 줄을 뺀다.
     const last=saved.filter(r=>!r.source_id).at(-1)??saved.at(-1);
     const {row,minus,plus,done}=trackChip({name:t.name+(closed?' · 보관됨':''),color:t.color,unit:t.unit},saved);
     const step=(action,sign,off,work)=>{
       action.addEventListener('click',()=>{
         if(writing||reading||!recordsReady)return;
         action.disabled=true;
         void write(work,async()=>{await loadRecords();if(selected===date)renderRecord(action.dataset.key)}).finally(()=>{if(action.isConnected)action.disabled=off||reading||!recordsReady});
       });
       action.dataset.key=t.id+sign;action.disabled=off||reading||!recordsReady;
     };
     const add=amount=>async()=>check(await client.schema('tracker').from('entries').insert({tracker_id:g.id,category_id:t.id,record_date:date,amount}).abortSignal(signal));
     if(done){
       // 단위가 없으면 했음/안 함. 끄면 저절로 들어온 것까지 그날 기록을 모두 지운다.
       step(done,'✓',saved.length?false:closed,saved.length?async()=>check(await client.schema('tracker').from('entries').delete().eq('record_date',date).eq('category_id',t.id).abortSignal(signal)):add(1));
     }else{
       // 누를 때의 규모를 기록에 남겨 나중에 규모를 바꿔도 지난 기록은 그대로다.
       step(minus,'−',!last,async()=>check(await client.schema('tracker').from('entries').delete().eq('record_date',date).eq('id',last.id).abortSignal(signal)));
       step(plus,'+',closed,add(t.size??1));
     }
     rows.append(row);
   }
   return box;
 }):[none]));
 if(focus&&!focus.startsWith('day:')) $('checks').querySelector('[data-key="'+focus+'"]')?.focus({preventScroll:true});
}
function renderManage(){
 const roots=validGroups();
 $('manage').replaceChildren(...roots.map(g=>{
  const active=trackDots(g).filter(t=>!t.archived&&!t.historical);
  const box=fold([dot(g.color),make('strong',g.name),make('span','트래커 '+active.length+'개','muted')],{open:expanded.has(g.id),className:'tree-group'});
  box.firstElementChild.dataset.group=g.id;
  box.addEventListener('toggle',()=>{if(box.open)expanded.add(g.id);else expanded.delete(g.id)});
  const small=(text,label,onClick)=>{const b=button(text,{small:true,onClick});b.setAttribute('aria-label',label);return b};
  const body=make('div',null,'tree-body'),actions=make('div',null,'tree-actions');
  actions.append(small('카테고리 고치기',g.name+' 카테고리 고치기',()=>openEditor('group',g,null)),
    small('+ 트래커',g.name+'에 트래커 추가',()=>openEditor('child',g,null)));
  body.append(actions);
  if(!active.length)body.append(empty('아직 트래커가 없어요.'));
  for(const t of active){
   const row=make('div',null,'tree-child'),name=make('span',null,'track-name');name.append(dot(t.color),make('span',t.name));
   const setting=t.unit?'+'+(t.size??1).toLocaleString('ko-KR')+t.unit:'';
   if(setting)name.append(make('span',setting,'muted'));
   row.append(name,small('고치기',g.name+'의 '+t.name+' 고치기',()=>openEditor('child',g,t)));body.append(row);
  }
  box.append(body);return box;
 }));
 if(!roots.length)$('manage').append(empty('아직 카테고리가 없어요.'));
 const archived=[];
 for(const g of groups){
  if(g.archived)archived.push({g,t:null});
  for(const t of g.tracks)if(t.archived&&!t.historical)archived.push({g,t});
 }
 $('archive').hidden=!archived.length;
 $('archive-title').textContent='보관함 · '+archived.length+'개';
 $('archived').replaceChildren(...archived.map(({g,t})=>{
  const row=make('div',null,'archive-row'),name=t?.name??g.name;
  const label=make('span',t?g.name+' / '+name:name+' · 카테고리','track-name');
  const restore=button('되살리기',{small:true,onClick(){
   if(t&&g.archived){bubble.info(g.name+' 카테고리를 먼저 되살려 주세요.');return}
   if(t)void restoreTrack(g,t);
  }});
  restore.setAttribute('aria-label',name+' 되살리기');
  row.append(label,restore);return row;
 }));
}
function setArchived(t,on){return async()=>check(await client.schema('tracker').from('categories').update({archived_at:on?new Date().toISOString():null}).eq('id',t.id).select('id').single().abortSignal(signal))}
const restoreTrack=(g,t)=>write(setArchived(t,false),()=>apply(g.id,t.name+' 되살렸어요.'));
async function apply(groupId,msg){
 expanded.add(groupId);const loaded=await loadRecords({catalog:true});if(signal.aborted||!loaded)return;
 if(msg)bubble.ok(msg);
 const anchor=$('manage').querySelector('[data-group="'+groupId+'"]');
 (anchor??newGroup).focus({preventScroll:true});
 return true;
}
// 보관은 되살릴 수 있어서 묻지 않고 하고, 5초 동안 되돌리기를 띄운다.
let undoTimer;
function endUndo(){clearTimeout(undoTimer);bubble.endUndo()}
signal.addEventListener('abort',endUndo,{once:true});

// 카테고리·트래커 추가·고치기 창
const paletteNames=['연두','파랑','보라','주황','분홍','청록','빨강','회색'];
const nameInput=make('input',null,'control'),sizeInput=make('input',null,'control'),unitInput=make('input',null,'control');
Object.assign(nameInput,{autocomplete:'off',maxLength:30});
Object.assign(sizeInput,{type:'number',inputMode:'numeric',min:1,max:100000000,step:1,placeholder:'1'});
Object.assign(unitInput,{autocomplete:'off',maxLength:10,placeholder:'개'});
let before='';
const editorState=()=>JSON.stringify([nameInput.value,sizeInput.value,unitInput.value,editing?.parent?.value,editing?.color]);
const editor=popup({changed:()=>editorState()!==before,onSubmit:saveEditor,onClose(){editing=null;bubble.clear('bad')}});
root.append(editor.element);
function openEditor(kind,g,t){
 const existing=kind==='group'?g:t;
 editing={kind,g,t,existing,color:existing?.color??g?.color??palette[0]};
 editor.heading.textContent=(kind==='group'?'카테고리':'트래커')+' '+(existing?'고치기':'추가');
 nameInput.value=existing?.name??'';sizeInput.value=t?.size??1;unitInput.value=t?.unit??'';
 const parts=[field('이름',nameInput)];
 if(kind==='group'){
  const colors=make('div',null,'colors');
  colors.setAttribute('role','group');colors.setAttribute('aria-label','카테고리 색');
  colors.append(...palette.map((color,i)=>{
   const b=make('button',null,'color');
   b.type='button';b.setAttribute('aria-label',paletteNames[i]);b.style.setProperty('--dot',color);
   b.setAttribute('aria-pressed',String(editing.color===color));
   b.onclick=()=>{editing.color=color;for(const item of colors.children)item.setAttribute('aria-pressed',String(item===b))};
   return b;
  }));
  const box=make('div',null,'ui-field');box.append(make('span','색'),colors);parts.push(box);
 }else{
  editing.parent=pick(validGroups().map(parent=>[parent.id,parent.name]),{value:g?.id});
  editing.parent.disabled=Boolean(t);
  const units=make('div',null,'unit-fields');units.append(field('규모',sizeInput),field('단위',unitInput));
  parts.push(field('카테고리',editing.parent),units);
 }
 editor.body.replaceChildren(...parts);
 const keep=button('보관',{className:'ui-popup-start',onClick:archiveTrack});
 editor.foot.replaceChildren(...(kind==='child'&&t?[keep]:[]),button('취소',{onClick:editor.requestClose}),button('저장',{primary:true,submit:true}));
 before=editorState();
 editor.open(existing?null:nameInput);
}
// 트래커는 화면용 복사본이 넘어오므로 id로 자기 자신을 뺀다.
function duplicate(list,name,except){return list.some(x=>x.id!==except?.id&&x.name.trim().toLocaleLowerCase('ko-KR')===name.toLocaleLowerCase('ko-KR'))}
function saveEditor(){
 if(!editing||writing)return;
 const {kind,g,t,color}=editing,name=nameInput.value.trim();
 if(!name){bubble.bad('이름을 적어 주세요.');nameInput.focus();return}
 if(kind==='group'&&duplicate(groups,name,g)){bubble.bad('같은 이름의 카테고리가 있어요.');return}
 const target=kind==='child'?validGroups().find(x=>x.id===editing.parent.value):g;
 if(kind==='child'&&(!target||duplicate(target.tracks.filter(x=>!x.historical),name,t))){
  bubble.bad(target?'이 카테고리에 같은 이름의 트래커가 있어요.':'카테고리를 골라 주세요.');return;
 }
 const unit=unitInput.value.trim()||null,size=Number(sizeInput.value.trim()||1);
 if(kind==='child'&&(sizeInput.validity.badInput||!(Number.isInteger(size)&&size>=1&&size<=100000000))){bubble.bad('규모는 1 이상의 정수로 적어 주세요.');return}
 let groupId=target?.id??null,colorWarning=false;
 editor.setBusy(true);bubble.busy('저장 중…');
 void write(async()=>{
  if(kind==='group'){
   const colorKey=colorKeys[palette.indexOf(color)]??'green';
   if(g)check(await client.schema('tracker').from('trackers').update({name,color:colorKey}).eq('id',g.id).select('id').single().abortSignal(signal));
   else{
    const newRow=check(await client.schema('tracker').from('trackers').insert({name}).select('id').single().abortSignal(signal));
    groupId=newRow.id;
    const res=await client.schema('tracker').from('trackers').update({color:colorKey}).eq('id',groupId).select('id').single().abortSignal(signal);
    colorWarning=Boolean(res.error);
   }
  }else if(t)check(await client.schema('tracker').from('categories').update({name,unit,unit_price:size}).eq('id',t.id).select('id').single().abortSignal(signal));
  else check(await client.schema('tracker').from('categories').insert({tracker_id:groupId,name,unit,unit_price:size}).abortSignal(signal));
 },async()=>{editor.close();bubble.clear();await apply(groupId,colorWarning?name+' 추가했어요. 색은 다시 골라 주세요.':name+' 저장했어요.')}).finally(()=>editor.setBusy(false));
}
function archiveTrack(){
 if(writing||!editing?.t)return;
 const {g,t}=editing;
 editor.setBusy(true);bubble.busy('저장 중…');
 void write(setArchived(t,true),async()=>{
  editor.close();bubble.clear();
  if(!await apply(g.id))return;
  endUndo();
  bubble.undo(t.name+' 보관했어요.',()=>{endUndo();void restoreTrack(g,t)});
  undoTimer=setTimeout(endUndo,5000);
 }).finally(()=>editor.setBusy(false));
}
function jump(offset){
 if(writing||reading)return;
 const next=offset===null?today:shift(center,offset);
 if(next>today)return;
 center=next;selected=next;void loadRecords({catalog:!groups.length});
}
renderRecord();renderManage();void loadRecords({catalog:true});
if('ResizeObserver' in window){
 let lastSize='';
 const observer=new ResizeObserver(([e])=>{
   const size=Math.round(e.contentRect.width)+'x'+Math.round(e.contentRect.height);
   if(size!==lastSize){lastSize=size;renderPlot()}
 });
 observer.observe($('plot').parentElement);
 signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
}

return {element:root,dispose(){editor.close();topics.close();controller.abort()}};
}
