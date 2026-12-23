import {page,pageHead} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';

export function mountRecordGarden(client,initialTracker){
const root=page({width:'wide',className:'record-garden'});
root.innerHTML='\n<section class="ui-card record-card" aria-labelledby="rg-record-title">\n<div class="title-row"><h2 class="ui-card-title" id="rg-record-title">기록</h2></div>\n<div class="record-split">\n<div class="board"><svg viewBox="0 0 760 210" role="img" aria-label="카테고리별 누적 체크 기록" id="rg-plot"></svg></div>\n<div class="record-entry">\n<div class="date-area">\n<div class="section-title"><span class="muted" id="rg-range"></span><div class="ui-pager" aria-label="날짜 이동"><button id="rg-older" aria-label="이전 7일">‹</button><button data-today id="rg-today">오늘</button><button id="rg-newer" aria-label="다음 7일">›</button></div></div>\n<div id="rg-days" role="group" aria-label="날짜 선택" class="days"></div></div>\n<div class="day-heading"><time id="rg-selected"></time></div>\n<div class="groups" id="rg-checks"></div>\n</div>\n</div>\n</section>\n<section class="ui-card category-totals" aria-labelledby="rg-totals-title"><div class="section-title"><h2 class="ui-card-title" id="rg-totals-title">집계</h2><span id="rg-totals-range" class="muted"></span></div><ul id="rg-totals"></ul></section>\n<section class="ui-card" aria-labelledby="rg-manage-title">\n<header class="manager-head"><div><h2 class="ui-card-title" id="rg-manage-title">트래커 관리</h2><p class="muted"></p></div><button type="button" class="soft" id="rg-new-group">+ 카테고리</button></header>\n<div id="rg-manage" class="tree"></div>\n<details id="rg-archive" class="archive" hidden><summary id="rg-archive-title">보관함</summary><div class="archive-list" id="rg-archived"></div></details>\n<a class="record-settings" href="/trackers/?view=settings">연동 설정</a>\n</section>\n<dialog class="editor" id="rg-editor" aria-labelledby="rg-editor-title">\n<form id="rg-editor-form">\n<div class="editor-heading"><h2 class="ui-card-title" id="rg-editor-title"></h2><p id="rg-editor-desc" class="muted"></p></div>\n<label class="field">이름<input id="rg-editor-name" autocomplete="off" maxlength="30" required></label>\n<label class="field" id="rg-parent-field">카테고리<select id="rg-editor-parent"></select></label>\n<div class="field" id="rg-color-field">카테고리 색<div class="colors" role="group" aria-label="카테고리 색" id="rg-editor-colors"></div></div>\n<div class="unit-fields" id="rg-unit-field"><label class="field">세는 단위<input id="rg-editor-unit" autocomplete="off" maxlength="10" placeholder="건"></label><label class="field">1번당 규모<input id="rg-editor-price" type="number" inputmode="numeric" min="1" max="100000000" step="1" placeholder="없음"></label><label class="field">규모 단위<input id="rg-editor-size-unit" autocomplete="off" maxlength="10" placeholder="원"></label></div>\n<p class="move-note" id="rg-move-note" hidden>카테고리를 바꿔도 날짜와 체크 기록은 남고, 집계는 새 카테고리로 옮겨집니다.</p>\n<p class="error" id="rg-editor-error" role="alert"></p>\n<div class="editor-actions"><button type="button" class="soft archive-btn" id="rg-archive-btn">보관</button><button type="button" class="soft" id="rg-editor-cancel">취소</button><button type="submit" class="soft primary">저장</button></div>\n</form>\n</dialog>\n';

root.prepend(pageHead('기록 잔디').element);
const $=id=>root.querySelector('#rg-'+id);
const colorKeys=['green','blue','violet','orange','pink','teal','red','slate'];
// 색 값은 공통 부품(design/parts.css)의 --series-* 토큰에서 읽는다. 저장되는 값은 그대로 hex.
const rootStyle=getComputedStyle(document.documentElement);
const palette=['#9ce38b','#67bbff','#d1a6ff','#ffb37d','#ff9aca','#64dbca','#f28e8e','#a5b4c6'].map((fallback,i)=>{const v=rootStyle.getPropertyValue('--series-'+colorKeys[i]).trim();return /^#[0-9a-f]{6}$/i.test(v)?v:fallback});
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
// 불러오는 중도 실패도 말풍선에.
function status(text){if(signal.aborted)return;if(!text)loadBubble.clear();else if(text.includes('못했'))(text.startsWith('저장')?bubble:loadBubble).bad(text);else loadBubble.busy(text)}
const check=res=>{if(res.error)throw res.error;return res.data??[]};
async function readAll(makePage){
 const items=[];
 for(let from=0;!signal.aborted;from+=400){
  const result=check(await makePage().range(from,from+399).abortSignal(signal));
  items.push(...result);if(result.length<400)return items;
 }
 return items;
}
function pickColor(key,index=0){const i=colorKeys.indexOf(key);return palette[i>-1?i:index%palette.length]}
async function loadCatalog(){
 const [roots,children]=await Promise.all([
  readAll(()=>client.from('trackers').select('id,name,color,parent_tracker_id').is('parent_tracker_id',null).order('name').order('id')),
  readAll(()=>client.from('tracker_categories').select('id,tracker_id,name,archived_at,unit,unit_price,size_unit').order('name').order('id')),
 ]);
 groups=roots.map((g,index)=>({id:g.id,name:g.name,color:pickColor(g.color,index),tracks:[]}));
 const byId=new Map(groups.map(g=>[g.id,g]));
 for(const row of children)byId.get(row.tracker_id)?.tracks.push({id:row.id,name:row.name,archived:Boolean(row.archived_at),unit:row.unit??'',price:row.unit_price??null,sizeUnit:row.size_unit??''});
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
  if(!recordsReady)status('기록을 불러오는 중…');
  if(catalog)await loadCatalog();
  if(request!==generation||signal.aborted)return;
  // space 화면이 누적 집계라 처음부터 오늘까지 읽는다.
  const rows=await readAll(()=>client.from('tracker_entries_v2').select('id,tracker_id,category_id,record_date,source_id,amount')
   .lte('record_date',today).order('record_date').order('created_at').order('id'));
  if(request!==generation||signal.aborted)return;
  indexRecords(rows);reading=false;recordsReady=true;renderRecord();renderManage();status('');return true;
 }catch{
  if(request===generation&&!signal.aborted){reading=false;recordsReady=false;renderRecord();status('기록을 불러오지 못했습니다. 새로고침해 주세요.');}
  return false;
 }
}
async function write(work,after){
 if(writing||signal.aborted)return;
 writing=true;
 try{await work();if(!signal.aborted)await after()}
 catch{if(!signal.aborted)status('저장하지 못했습니다. 다시 시도해 주세요.')}
 finally{writing=false}
}
const validGroups=()=>groups.filter(g=>!g.archived);
const validTracks=g=>g.tracks.filter(t=>!t.archived);
const getLogs=d=>logs.get(d)||new Set();
const shade=(color,index)=>{
 if(!/^#[0-9a-f]{6}$/i.test(color))color=palette[0];
 const amount=[0,.27,-.18,.42,-.27,.13][index%6];
 const target=amount>=0?255:0;
 return '#'+[1,3,5].map(n=>{
  const v=parseInt(color.slice(n,n+2),16);
  return Math.round(v+(target-v)*Math.abs(amount)).toString(16).padStart(2,'0');
 }).join('');
};
const trackDots=g=>g.tracks.map((t,i)=>({...t,color:shade(g.color,i)}));
const all=()=>groups.flatMap(trackDots);
const make=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e};
const dot=t=>{const d=make('span',null,'ui-dot');d.style.setProperty('--dot',t.color);d.setAttribute('aria-hidden','true');return d};
const button=(txt,label,fn,cl)=>{const b=make('button',txt,cl);b.type='button';if(label)b.setAttribute('aria-label',label);b.addEventListener('click',fn);return b};

function renderDates(focus){
 const start=shift(center,-3),end=shift(center,3);
 $('range').textContent=short(start)+' – '+short(end);
 $('newer').disabled=center===today;
 $('days').replaceChildren(...Array.from({length:7},(_,i)=>{
   const day=shift(start,i),list=all().filter(t=>getLogs(day).has(t.id));
   const control=button(null,day+' · '+list.length+'개 기록',()=>{selected=day;renderRecord('day:'+day)},'day');
   control.dataset.day=day;control.disabled=day>today;control.setAttribute('aria-pressed',String(day===selected));
   if(day===today)control.setAttribute('aria-current','date');
   const dots=make('span',null,'dots');dots.append(...list.map(dot));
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
  const points=[];const days=new Set();
  for(const [day,ids] of logs){
   if(day<start||day>selected)continue;
   for(const id of ids)if(lookup.has(id)){for(const _ of entries.get(day+'/'+id)??[])points.push({day,t:lookup.get(id)});days.add(day)}
  }
  if(!group.archived||points.length)groupsWithStats.push({group,points,days:days.size});
 }
 return groupsWithStats;
}
function renderTotals(stats){
 $('totals-range').textContent=short(shift(selected,-6))+' – '+short(selected);
 const rows=stats.map(({group,points,days})=>{
  const li=make('li',null,'category-total');li.dataset.category=group.id;
  li.append(dot(group),make('strong',group.name),make('small','기록 '+days+'일 · 체크 '+points.length+'개'));
  return li;
 });
 if(!rows.length)rows.push(make('li','카테고리를 추가하면 이곳에 집계됩니다.','muted'));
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
 const empty=make('p',recordsReady?'트래커 없음':'','muted');
 $('checks').replaceChildren(...(visibleGroups.length?visibleGroups.map(({g,items})=>{
   const box=make('section',null,'group'),rows=make('div',null,'track-list');box.append(make('h3',g.name),rows);
   for(const t of items){
     const row=make('div',null,'track'),name=make('span',null,'track-name');name.append(dot(t),make('span',t.name+(g.archived||t.archived?' · 보관됨':''),'track-text'));
     const date=selected;
     const saved=entries.get(date+'/'+t.id)??[];
     const manual=saved.filter(r=>!r.source_id);
     const sum=saved.reduce((total,r)=>total+(r.amount??0),0);
     const total=make('span',saved.length?saved.length.toLocaleString('ko-KR')+(t.unit??'')+(sum?' · '+sum.toLocaleString('ko-KR')+(t.sizeUnit??''):''):'','track-total');
     const closed=g.archived||t.archived;
     const step=(sign,label,off,work)=>{
       const action=button(sign,t.name+label,()=>{
         if(writing||reading||!recordsReady)return;
         action.disabled=true;
         void write(work,async()=>{await loadRecords();if(selected===date)renderRecord(t.id+sign)}).finally(()=>{if(action.isConnected)action.disabled=off||reading||!recordsReady});
       },'ui-toggle');
       action.dataset.key=t.id+sign;action.disabled=off||reading||!recordsReady;return action;
     };
     // −는 손으로 넣은 마지막 한 번만 뺀다. 누를 때의 금액을 기록에 남겨 나중에 금액을 바꿔도 지난 기록은 그대로다.
     const minus=step('−',' 한 번 빼기',!manual.length,async()=>check(await client.from('tracker_entries').delete().eq('record_date',date).is('source_id',null).eq('id',manual.at(-1).id).abortSignal(signal)));
     const plus=step('+',' 한 번 더하기',closed,async()=>check(await client.from('tracker_entries').insert({tracker_id:g.id,category_id:t.id,record_date:date,amount:t.price}).abortSignal(signal)));
     name.lastChild.append(total);row.append(name,minus,plus);rows.append(row);
   }
   return box;
 }):[empty]));
 if(focus&&!focus.startsWith('day:')) $('checks').querySelector('[data-key="'+focus+'"]')?.focus({preventScroll:true});
}
function renderManage(){
 const roots=validGroups();
 $('manage').replaceChildren(...roots.map(g=>{
  const active=trackDots(g).filter(t=>!t.archived&&!t.historical),box=make('details',null,'tree-group'),summary=make('summary');
  summary.dataset.group=g.id;
  summary.append(dot(g),make('strong',g.name),make('span','트래커 '+active.length+'개','muted'));
  box.open=expanded.has(g.id);
  box.addEventListener('toggle',()=>{if(box.open)expanded.add(g.id);else expanded.delete(g.id)});
  const body=make('div',null,'tree-body'),actions=make('div',null,'tree-actions');
  actions.append(button('카테고리 편집',g.name+' 카테고리 편집',()=>openEditor('group',g,null),'soft'),
    button('+ 트래커',g.name+'에 트래커 추가',()=>openEditor('child',g,null),'soft'));
  body.append(actions);
  if(!active.length)body.append(make('p','아직 트래커가 없습니다.','muted tree-empty'));
  for(const t of active){
   const row=make('div',null,'tree-child'),name=make('span',null,'track-name');name.append(dot(t),make('span',t.name));
   const setting=[t.unit,t.price?'1번당 '+t.price.toLocaleString('ko-KR')+t.sizeUnit:''].filter(Boolean).join(' · ');
   if(setting)name.append(make('span',setting,'muted'));
   row.append(name,button('편집',g.name+'의 '+t.name+' 편집',()=>openEditor('child',g,t),'soft'));body.append(row);
  }
  box.append(summary,body);return box;
 }));
 if(!roots.length)$('manage').append(make('p','카테고리를 먼저 추가해 주세요.','muted tree-empty'));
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
  const restore=button('복원',name+' 복원',()=>{
   if(t&&g.archived){managerNotice(g.name+' 카테고리를 먼저 복원해 주세요.');return}
   if(!t)return;
   void write(async()=>check(await client.from('tracker_categories').update({archived_at:null}).eq('id',t.id).select('id').single().abortSignal(signal)),()=>apply(g.id,name+' 복원했습니다.'));
  },'soft');
  row.append(label,restore);return row;
 }));
}
const managerNotice=msg=>msg.includes('먼저 복원')?bubble.info(msg):bubble.ok(msg);
async function apply(groupId,msg){
 expanded.add(groupId);const loaded=await loadRecords({catalog:true});if(signal.aborted||!loaded)return;
 managerNotice(msg);
 const anchor=$('manage').querySelector('[data-group="'+groupId+'"]');
 (anchor??$('new-group')).focus({preventScroll:true});
}
const paletteNames=['연두','파랑','보라','주황','분홍','청록','빨강','회색'];
function renderEditorColors(){
 $('editor-colors').replaceChildren(...palette.map((color,i)=>{
  const b=button(null,paletteNames[i],()=>{
   editing.color=color;
   for(const item of $('editor-colors').children)item.setAttribute('aria-pressed',String(item===b));
  },'color');
  b.style.setProperty('--dot',color);b.setAttribute('aria-pressed',String(editing.color===color));return b;
 }));
}
function openEditor(kind,g,t){
 const existing=kind==='group'?g:t;
 editing={kind,g,t,existing,color:existing?.color??g?.color??palette[0]};
 $('editor-title').textContent=(kind==='group'?'카테고리':'트래커')+' '+(existing?'편집':'추가');
 $('editor-desc').textContent=kind==='group'?'트래커의 색과 집계가 이 카테고리를 따릅니다.':'날짜별로 체크합니다. 색은 카테고리를 따릅니다.';
 $('editor-name').value=existing?.name??'';
 $('editor-error').textContent='';
 $('unit-field').hidden=kind==='group';$('editor-unit').value=t?.unit??'';$('editor-price').value=t?.price??'';$('editor-size-unit').value=t?.sizeUnit??'';
 $('color-field').hidden=kind!=='group';$('parent-field').hidden=kind==='group';$('move-note').hidden=true;
 $('archive-btn').hidden=kind==='group'||!existing;
 $('editor-parent').replaceChildren(...validGroups().map(parent=>{
  const o=make('option',parent.name);o.value=parent.id;return o;
 }));
 if(g)$('editor-parent').value=g.id;
 $('editor-parent').disabled=Boolean(t);
 renderEditorColors();$('editor').showModal();$('editor-name').focus();
}
// 트래커는 화면용 복사본이 넘어오므로 id로 자기 자신을 뺀다.
function duplicate(list,name,except){return list.some(x=>x.id!==except?.id&&x.name.trim().toLocaleLowerCase('ko-KR')===name.toLocaleLowerCase('ko-KR'))}
$('new-group').onclick=()=>openEditor('group',null,null);
$('editor-cancel').onclick=()=>$('editor').close();
$('editor').addEventListener('close',()=>{if(!$('editor').open)editing=null});
$('editor-form').onsubmit=e=>{
 e.preventDefault();if(!editing||writing)return;
 const {kind,g,t,color}=editing,name=$('editor-name').value.trim();
 if(!name){$('editor-error').textContent='이름을 입력해 주세요.';return}
 if(kind==='group'&&duplicate(groups,name,g)){$('editor-error').textContent='같은 이름의 카테고리가 있습니다.';return}
 const target=kind==='child'?validGroups().find(x=>x.id===$('editor-parent').value):g;
 if(kind==='child'&&(!target||duplicate(target.tracks.filter(x=>!x.historical),name,t))){
  $('editor-error').textContent=target?'이 카테고리에 같은 이름의 트래커가 있습니다.':'카테고리를 선택해 주세요.';return;
 }
 const sizeUnit=$('editor-size-unit').value.trim()||null,unit=$('editor-unit').value.trim()||null,priceText=$('editor-price').value.trim(),price=priceText?Number(priceText):null;
 if(kind==='child'&&($('editor-price').validity.badInput||(price!==null&&!(Number.isInteger(price)&&price>=1&&price<=100000000)))){$('editor-error').textContent='규모는 1 이상의 정수로 적어 주세요.';return}
 let groupId=target?.id??null,colorWarning=false;
 void write(async()=>{
  if(kind==='group'){
   const colorKey=colorKeys[palette.indexOf(color)]??'green';
   if(g)check(await client.from('trackers').update({name,color:colorKey}).eq('id',g.id).select('id').single().abortSignal(signal));
   else{
    const newGroup=check(await client.from('trackers').insert({name}).select('id').single().abortSignal(signal));
    groupId=newGroup.id;
    const res=await client.from('trackers').update({color:colorKey}).eq('id',groupId).select('id').single().abortSignal(signal);
    colorWarning=Boolean(res.error);
   }
  }else if(t)check(await client.from('tracker_categories').update({name,unit,unit_price:price,size_unit:sizeUnit}).eq('id',t.id).select('id').single().abortSignal(signal));
  else check(await client.from('tracker_categories').insert({tracker_id:groupId,name,unit,unit_price:price,size_unit:sizeUnit}).abortSignal(signal));
 },async()=>{$('editor').close();await apply(groupId,colorWarning?name+' 추가했습니다. 색은 다시 선택해 주세요.':name+' 저장했습니다.')});
};
$('archive-btn').onclick=()=>{
 if(writing||editing?.kind!=='child'||!editing.t)return;
 const {g,t}=editing;
 void write(async()=>check(await client.from('tracker_categories').update({archived_at:new Date().toISOString()}).eq('id',t.id).select('id').single().abortSignal(signal)),
  async()=>{$('editor').close();await apply(g.id,t.name+' 보관했습니다.')});
};
function jump(offset){
 if(writing||reading)return;
 const next=offset===null?today:shift(center,offset);
 if(next>today)return;
 center=next;selected=next;void loadRecords({catalog:!groups.length});
}
$('older').onclick=()=>jump(-7);
$('newer').onclick=()=>jump(7);
$('today').onclick=()=>jump(null);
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

return {element:root,dispose(){controller.abort()}};
}
