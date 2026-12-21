const DAY=86400000;
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'});
const dateAt=n=>new Date(n).toISOString().slice(0,10);
const shift=(date,days)=>dateAt(Date.parse(date)+days*DAY);
export function recentDays(today){
 const ts=Date.parse(today);
 const weekStart=ts-((new Date(ts).getUTCDay()+6)%7)*DAY;
 return Array.from({length:84},(_,i)=>dateAt(weekStart+(i-77)*DAY));
}

export function sevenDays(today){
 const ts=Date.parse(today);
 return Array.from({length:7},(_,i)=>dateAt(ts+(i-3)*DAY));
}
export function gravityLayout(ids,scoped=false){
 const hash=s=>[...s].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261);
 const points=[];
 for(const id of ids){
   const family=id.split(':')[0], h=hash(family), seed=hash(id), angle=seed/4294967296*2*Math.PI;
   const ax=scoped?180:64+h%233, ay=scoped?72:42+(h>>>13)%58;
   let best;
   for(let i=0;i<120;i++){
     const r=9+6*Math.sqrt(i), a=angle+i*2.399963;
     const x=Math.max(13,Math.min(347,ax+r*Math.cos(a))),y=Math.max(12,Math.min(132,ay+r*Math.sin(a)));
     const clearance=points.reduce((min,p)=>Math.min(min,Math.hypot(x-p.x,y-p.y)),Infinity);
     if(!best||clearance>best.clearance)best={id,x,y,ax,ay,clearance};
     if(clearance>=15)break;
   }
   points.push(best);
 }
 return points;
}

const make=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
const key=(tracker,category)=>tracker+':'+(category??'');
export function matchingRecordIds(entries,date,tracker,category){
 const match=key(tracker,category);
 return entries.filter(e=>e.record_date===date&&key(e.tracker_id,e.category_id)===match).map(e=>e.id);
}

const PALETTE={green:['초록','#258447'],blue:['파랑','#3679cf'],violet:['보라','#8655c4'],pink:['분홍','#cd4b87'],orange:['주황','#d16b24'],teal:['청록','#148780'],red:['빨강','#c64c4c'],slate:['회색','#6b788d']};
const colors=Object.keys(PALETTE);
export function trackerColor(id,color){
 if(Object.hasOwn(PALETTE,color))return color;
 const hash=[...id].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,0);
 return colors[hash%colors.length];
}
export function historyIndex(entries){
 const index=new Map();
 for(const e of entries){
   if(!index.has(e.record_date))index.set(e.record_date,new Set());
   index.get(e.record_date).add(key(e.tracker_id,e.category_id));
 }
 return index;
}

export function checkGroups(trackers,categories){
 const active=categories.filter(c=>!c.archived_at);
 const byId=new Map(active.map(c=>[c.id,c]));
 const groupsByTracker=new Map();
 for(const cat of active){
   const parent=cat.parent_category_id?byId.get(cat.parent_category_id):null;
   if(cat.parent_category_id&&!parent)continue;
   const rows=groupsByTracker.get(cat.tracker_id)??[];
   rows.push({id:cat.id,name:parent?parent.name+' / '+cat.name:cat.name});
   groupsByTracker.set(cat.tracker_id,rows);
 }
 const groups=[], uncategorized=[];
 for(const tracker of trackers){
   if(tracker.parent_tracker_id)continue;
   const rows=groupsByTracker.get(tracker.id);
   if(rows?.length)groups.push({name:tracker.name,tracker:tracker.id,tracks:rows.map(row=>({...row,tracker:tracker.id}))});
   else uncategorized.push({id:null,name:tracker.name,tracker:tracker.id});
 }
 if(uncategorized.length)groups.push({name:null,tracks:uncategorized});
 return groups;
}

export function mountActivityTracker(client,initialTracker,{compact=false}={}){
 const scope=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(initialTracker??'')?initialTracker:null;
 const within=q=>scope?q.eq('tracker_id',scope):q;
 const element=make('section'),title=make('h1','기록 잔디'),list=make('div'),feedback=make('p');
 element.className='tracker-view tracker-checklist'+(compact?' tracker-card-view':' workspace-section');
 feedback.hidden=true;feedback.setAttribute('role','status');
 const nav=make('div'),grid=make('div'),graph=make('div'),detail=make('p'),picker=make('dialog'),pickerTitle=make('h2'),options=make('div'),pickerError=make('p'),close=make('button','닫기');
 nav.className='tracker-week-nav';nav.hidden=true;
 grid.className='tracker-week-strip';grid.setAttribute('role','group');grid.setAttribute('aria-label','날짜별 기록');
 const prev=make('button','‹'),next=make('button','›');
 for(const [b,label,step] of [[prev,'이전 7일',-1],[next,'다음 7일',1]]){
   b.type='button';b.className='tracker-week-arrow';b.setAttribute('aria-label',label);
   b.onclick=()=>void moveWeek(step);
 }
 nav.append(prev,grid,next);
 graph.className='tracker-gravity';
 detail.className='quota-sr-only';detail.setAttribute('aria-live','polite');
 picker.className='tracker-palette';picker.setAttribute('aria-label','트래커 색 변경');
 options.className='tracker-palette-options';pickerError.setAttribute('role','status');close.className='button';close.type='button';close.onclick=()=>picker.close();
 picker.append(pickerTitle,options,pickerError,close);
 if(!compact){title.className='quota-sr-only';element.append(title);}
 element.append(graph,nav,detail,list,feedback,picker);
 const controller=new AbortController(),signal=controller.signal;
 let pending=false, day='', center='', groups=[], history=new Map(), catalog=new Map(), selectedDay='', pickerFrom=null, colorBusy=false;
 let swipeStart=null, lastSwipe=0;
 grid.addEventListener('touchstart',e=>{
   const t=e.changedTouches[0];swipeStart=e.touches.length===1&&t?[t.clientX,t.clientY]:null;
 },{passive:true});
 grid.addEventListener('touchcancel',()=>{swipeStart=null;},{passive:true});
 grid.addEventListener('touchend',e=>{
   const t=e.changedTouches[0],start=swipeStart;swipeStart=null;
   if(!start||!t)return;
   const dx=t.clientX-start[0],dy=t.clientY-start[1];
   if(Math.abs(dx)>=42&&Math.abs(dx)>Math.abs(dy)*1.35){
     lastSwipe=Date.now();void moveWeek(dx<0?1:-1);
   }
 },{passive:true});
 picker.addEventListener('cancel',e=>{if(colorBusy)e.preventDefault();});
 picker.addEventListener('close',()=>pickerFrom?.focus());
 function dot(color){const d=make('span');d.className='tracker-color-dot';d.setAttribute('aria-hidden','true');d.dataset.color=color;return d;}
 function labelFor(id){const row=catalog.get(id);return row?.fullName??'이전 기록';}
 function renderGrid(addedId){
   if(!day)return;
   const days=sevenDays(center);nav.hidden=false;
   if(!days.includes(selectedDay)||selectedDay>day)selectedDay=center;
   grid.replaceChildren(...days.map(date=>{
     const entries=[...(history.get(date)??[])];
     const square=make('button');square.type='button';square.className='tracker-dot-day';
     square.dataset.date=date;square.dataset.today=String(date===day);square.dataset.selected=String(date===selectedDay);
     square.disabled=date>day||pending;
     if(date===day)square.setAttribute('aria-current','date');
     square.setAttribute('aria-pressed',String(date===selectedDay));
     square.setAttribute('aria-label',date+(date===day?' 오늘':'')+(date>day?' · 미래':entries.length?' · '+entries.map(labelFor).join(', '):' · 기록 없음'));
     const label=make('span',date===day?'오늘':Number(date.slice(5,7))+'.'+Number(date.slice(-2)));label.className='tracker-strip-label';
     const dots=make('span');dots.className='tracker-cell-dots';
     for(const id of entries.slice(0,entries.length>4?3:4))dots.append(dot(catalog.get(id)?.color??'slate'));
     if(entries.length>4){const more=make('span','+'+(entries.length-3));more.className='tracker-dot-overflow';more.setAttribute('aria-hidden','true');dots.append(more);}
     square.append(label,dots);square.onclick=()=>{
       if(pending||Date.now()-lastSwipe<380)return;
       selectedDay=date;say('');
       for(const x of grid.querySelectorAll('button')){x.dataset.selected=String(x===square);x.setAttribute('aria-pressed',String(x===square));}
       renderDetail();render();
     };
     return square;
   }));
   renderDetail(addedId);updateControls();
 }
 function renderDetail(addedId){
   const svgNS='http://www.w3.org/2000/svg';
   const entries=[...(history.get(selectedDay)??[])];
   detail.textContent=selectedDay+' · '+(entries.length?entries.map(labelFor).join(' · '):'기록 없음');
   const svg=document.createElementNS(svgNS,'svg');
   svg.setAttribute('viewBox','0 0 360 144');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
   for(const p of gravityLayout(entries,Boolean(scope))){
     const circle=document.createElementNS(svgNS,'circle');
     circle.setAttribute('cx',p.x.toFixed(1));circle.setAttribute('cy',p.y.toFixed(1));
     circle.setAttribute('r','6');circle.setAttribute('fill',PALETTE[catalog.get(p.id)?.color??'slate'][1]);
     circle.dataset.point=p.id;
     if(p.id===addedId){
       circle.classList.add('tracker-gravity-new');
       circle.style.setProperty('--pull-x',((p.x-p.ax)*2.4).toFixed(1)+'px');
       circle.style.setProperty('--pull-y',((p.y-p.ay)*2.4).toFixed(1)+'px');
     }
     svg.append(circle);
   }
   graph.replaceChildren(svg);
 }
 function colorButton(row){
   const b=make('button');b.type='button';b.className='tracker-color-button';
   const marker=dot(row.color);b.append(marker);
   function update(){marker.dataset.color=row.color;b.setAttribute('aria-label',row.fullName+' 색 바꾸기 (현재 '+PALETTE[row.color][0]+')');}
   update();b.onclick=()=>{
     pickerFrom=b;pickerTitle.textContent=row.fullName+' 색';pickerError.textContent='';
     const choices=colors.map(color=>{
       const pick=make('button');pick.type='button';pick.className='button';pick.append(dot(color),make('span',PALETTE[color][0]));
       pick.setAttribute('aria-pressed',String(color===row.color));
       pick.onclick=async()=>{
         if(colorBusy||pending||signal.aborted)return;
         if(color===row.color){picker.close();return;}
         colorBusy=true;close.disabled=true;choices.forEach(x=>x.disabled=true);
         try{
           check(await client.from(row.category?'tracker_categories':'trackers').update({color}).eq('id',row.id).select('id').single().abortSignal(signal));
           if(signal.aborted)return;
           row.color=color;update();renderGrid();picker.close();
         }catch{if(!signal.aborted)pickerError.textContent='색을 저장하지 못했어요. 다시 선택해 주세요.';}
         finally{colorBusy=false;close.disabled=false;choices.forEach(x=>x.disabled=false);}
       };
       return pick;
     });
     options.replaceChildren(...choices);picker.showModal();
   };
   return b;
 }
 async function readHistory(mid,today){
   const days=sevenDays(mid),from=days[0],to=days[6]>today?today:days[6];
   return historyIndex(await readAll(()=>within(client.from('tracker_entries_v2').select('tracker_id,category_id,record_date')).gte('record_date',from).lte('record_date',to).order('record_date').order('created_at').order('id')));
 }
 const controls=[];
 function say(msg){feedback.textContent=msg;feedback.hidden=!msg;}
 function check(result){if(result.error)throw result.error;return result.data??[];}
 async function readAll(makeQuery){
   const out=[], size=500;
   for(let from=0;!signal.aborted;from+=size){
     const rows=check(await makeQuery().range(from,from+size-1).abortSignal(signal));
     out.push(...rows);if(rows.length<size)break;
   }
   return out;
 }
 async function readDate(date){
   return readAll(()=>within(client.from('tracker_entries_v2').select('id,tracker_id,category_id,record_date')).eq('record_date',date).order('created_at').order('id'));
 }
 function updateControls(){
   const saved=history.get(selectedDay)??new Set();
   for(const {button,row} of controls){
     const done=saved.has(key(row.tracker,row.id));
     button.textContent=done?'−':'+';
     button.disabled=pending||!selectedDay||selectedDay>day||Boolean(row.onlyRemove&&!done);
     button.setAttribute('aria-label',row.name+' '+selectedDay+(done?' 기록 제거':' 기록 추가'));
     button.dataset.checked=String(done);
   }
   prev.disabled=pending||!day;
   next.disabled=pending||!day||center>=day;
   for(const b of grid.querySelectorAll('button'))b.disabled=pending||b.dataset.date>day;
 }
 async function moveWeek(step){
   if(!day||pending||signal.aborted||(step>0&&center>=day))return;
   const candidate=shift(center,step*7), target=candidate>day?day:candidate;
   pending=true;updateControls();say('');
   try{
     const entries=await readHistory(target,day);
     if(signal.aborted)return;
     center=target;selectedDay=target;history=entries;render();renderGrid();
   }catch{if(!signal.aborted)say('날짜를 불러오지 못했어요. 다시 눌러 주세요.');}
   finally{pending=false;if(!signal.aborted)updateControls();}
 }
 async function change(row){
   if(pending||signal.aborted||!selectedDay||selectedDay>day)return;
   const date=selectedDay,id=key(row.tracker,row.id),remove=Boolean(history.get(date)?.has(id));
   if(row.onlyRemove&&!remove)return;
   const wasFocused=document.activeElement===controls.find(c=>key(c.row.tracker,c.row.id)===id)?.button;
   pending=true;updateControls();say('');
   try{
     const before=await readDate(date);
     if(signal.aborted)return;
     const matches=matchingRecordIds(before,date,row.tracker,row.id);
     if(remove&&matches.length){
       for(let offset=0;offset<matches.length;offset+=60){
         const ids=matches.slice(offset,offset+60);
         check(await client.from('tracker_entries').delete().eq('record_date',date).in('id',ids).abortSignal(signal));
       }
     }else if(!remove&&!matches.length){
       check(await client.from('tracker_entries').insert({tracker_id:row.tracker,category_id:row.id,record_date:date}).abortSignal(signal));
     }
     const verified=historyIndex(await readDate(date)).get(date)??new Set();
     if(signal.aborted)return;
     history.set(date,verified);render();renderGrid(!remove&&!matches.length&&verified.has(id)?id:undefined);
     if(verified.has(id)===remove)say('변경을 확인하지 못했어요. 다시 시도해 주세요.');
   }catch{
     if(!signal.aborted){
       try{
         const fresh=historyIndex(await readDate(date)).get(date)??new Set();
         if(!signal.aborted){history.set(date,fresh);render();renderGrid();}
       }catch{}
       if(!signal.aborted)say('변경을 확인하지 못했어요. 다시 시도해 주세요.');
     }
   }finally{
     pending=false;
     if(!signal.aborted){
       updateControls();
       if(wasFocused&&document.activeElement===document.body)controls.find(c=>key(c.row.tracker,c.row.id)===id)?.button.focus();
     }
   }
 }
 function render(){
   controls.length=0;
   const active=new Set(groups.flatMap(g=>g.tracks.map(r=>key(r.tracker,r.id))));
   const storedOnly=[...(history.get(selectedDay)??[])].filter(id=>!active.has(id)).map(id=>{
     const [tracker,category]=id.split(':');
     return {tracker,id:category||null,name:labelFor(id),onlyRemove:true};
   });
   const sections=[...groups,...(storedOnly.length?[{name:null,tracks:storedOnly}]:[])].map(group=>{
     const section=make('section'), entries=make('ul');
     if(group.tracker&&!compact){const heading=make('h2');heading.append(colorButton(catalog.get(key(group.tracker,null))),make('span',group.name));section.append(heading);}
     for(const row of group.tracks){
       const li=make('li'),name=make('span',row.name),button=make('button','+');
       button.type='button';button.className='button tracker-check-button';
       button.onclick=()=>void change(row);
       if(scope&&[row.tracker,row.id].includes(scope)){
         li.dataset.initialTracker='true';
       }
       controls.push({button,row});const label=make('div');label.className='tracker-check-label';const record=catalog.get(key(row.tracker,row.id));label.append(record?colorButton(record):dot('slate'),name);li.append(label,button);entries.append(li);
     }
     section.append(entries);return section;
   });
   list.replaceChildren(...(sections.length?sections:[make('p','등록된 트래커가 없어요.')]));
   updateControls();

 }
 async function load(){
   const date=fmt.format(new Date());
   try{
     const [trackers,categories,entries]=await Promise.all([
       readAll(()=>(scope?client.from('trackers').select('id,name,parent_tracker_id,color').eq('id',scope):client.from('trackers').select('id,name,parent_tracker_id,color')).order('name').order('id')),
       readAll(()=>within(client.from('tracker_categories').select('id,tracker_id,name,parent_category_id,archived_at,color')).order('name').order('id')),
       readHistory(date,date),
     ]);
     if(signal.aborted)return;
     const trackNames=new Map(trackers.map(row=>[row.id,row.name]));
     const catNames=new Map(categories.map(row=>[row.id,row.name]));
     for(const t of trackers.filter(t=>!t.parent_tracker_id)){
       catalog.set(key(t.id,null),{id:t.id,category:false,fullName:t.name,color:trackerColor(t.id,t.color)});
     }
     for(const c of categories){
       const fullName=[trackNames.get(c.tracker_id),catNames.get(c.parent_category_id),c.name].filter(Boolean).join(' › ');
       catalog.set(key(c.tracker_id,c.id),{id:c.id,category:true,fullName,color:trackerColor(c.id,c.color)});
     }
     groups=checkGroups(trackers,categories);day=center=selectedDay=date;history=entries;render();renderGrid();say('');
   }catch{if(!signal.aborted)say('기록잔디를 불러오지 못했어요. 화면을 다시 열어 주세요.');}
 }
 // Unlock yesterday's checks when the page stays open overnight.
 async function refreshDay(){
   const now=fmt.format(new Date());
   if(!day||day===now||pending||signal.aborted)return;
   pending=true;updateControls();
   try{
   const target=center===day?now:center;
   const entries=await readHistory(target,now);
   if(!signal.aborted){
     if(selectedDay===day)selectedDay=now;
     day=now;center=target;history=entries;render();renderGrid();say('');
   }
 }
   catch{if(!signal.aborted)say('오늘 기록을 불러오지 못했어요. 화면을 다시 열어 주세요.');}
   finally{pending=false;if(!signal.aborted)updateControls();}
 }
 const onFocus=()=>void refreshDay();
 window.addEventListener('focus',onFocus);
 const midnightCheck=setInterval(onFocus,30000);
 say('불러오는 중…');void load();
 return {element,dispose(){clearInterval(midnightCheck);window.removeEventListener('focus',onFocus);controller.abort();}};
}
