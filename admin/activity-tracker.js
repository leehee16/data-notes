const DAY=86400000;
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'});
const dateAt=n=>new Date(n).toISOString().slice(0,10);
export function recentDays(today){
 const ts=Date.parse(today);
 const weekStart=ts-((new Date(ts).getUTCDay()+6)%7)*DAY;
 return Array.from({length:84},(_,i)=>dateAt(weekStart+(i-77)*DAY));
}
const make=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
const key=(tracker,category)=>tracker+':'+(category??'');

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

export function mountActivityTracker(client,initialTracker){
 const element=make('section'),title=make('h1','기록 잔디'),list=make('div'),feedback=make('p');
 element.className='tracker-view tracker-checklist workspace-section';
 feedback.hidden=true;feedback.setAttribute('role','status');
 const grid=make('div'),detail=make('p'),picker=make('dialog'),pickerTitle=make('h2'),options=make('div'),pickerError=make('p'),close=make('button','닫기');
 grid.className='tracker-dot-grid';grid.setAttribute('aria-label','최근 12주 트래커 기록');
 detail.className='tracker-day-detail';detail.setAttribute('aria-live','polite');detail.hidden=true;
 picker.className='tracker-palette';picker.setAttribute('aria-label','트래커 색 변경');
 options.className='tracker-palette-options';pickerError.setAttribute('role','status');close.className='button';close.type='button';close.onclick=()=>picker.close();
 picker.append(pickerTitle,options,pickerError,close);
 element.append(title,grid,detail,list,feedback,picker);
 const controller=new AbortController(),signal=controller.signal;
 let pending=false, day='', groups=[], saved=new Set(), history=new Map(), catalog=new Map(), selectedDay='', pickerFrom=null, colorBusy=false;
 picker.addEventListener('cancel',e=>{if(colorBusy)e.preventDefault();});
 picker.addEventListener('close',()=>pickerFrom?.focus());
 function dot(color){const d=make('span');d.className='tracker-color-dot';d.setAttribute('aria-hidden','true');d.dataset.color=color;return d;}
 function labelFor(id){const row=catalog.get(id);return row?.fullName??'이전 기록';}
 function renderGrid(){
   if(!day)return;
   grid.replaceChildren(...recentDays(day).map(date=>{
     const entries=[...(history.get(date)??[])];
     if(date>day){const blank=make('span');blank.className='tracker-future';blank.setAttribute('aria-hidden','true');return blank;}
     const square=make('button');square.type='button';square.className='tracker-dot-day';
     square.dataset.today=String(date===day);square.dataset.selected=String(date===selectedDay);
     square.setAttribute('aria-pressed',String(date===selectedDay));
     square.setAttribute('aria-label',date+(entries.length?' · '+entries.map(labelFor).join(', '):' · 기록 없음'));
     const dots=make('span');dots.className='tracker-cell-dots';
     for(const id of entries.slice(0,entries.length>4?3:4))dots.append(dot(catalog.get(id)?.color??'slate'));
     if(entries.length>4){const more=make('span','+'+(entries.length-3));more.className='tracker-dot-overflow';more.setAttribute('aria-hidden','true');dots.append(more);}
     square.append(dots);square.onclick=()=>{
       selectedDay=date;
       for(const x of grid.querySelectorAll('button')){x.dataset.selected=String(x===square);x.setAttribute('aria-pressed',String(x===square));}
       renderDetail();
     };
     return square;
   }));
   renderDetail();
 }
 function renderDetail(){
   detail.hidden=!selectedDay;
   if(!selectedDay)return;
   const entries=[...(history.get(selectedDay)??[])];
   detail.textContent=selectedDay+' · '+(entries.length?entries.map(labelFor).join(' · '):'기록 없음');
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
         if(colorBusy||signal.aborted)return;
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
 async function readHistory(date){
   const from=recentDays(date)[0];
   return historyIndex(await readAll(()=>client.from('tracker_entries_v2').select('tracker_id,category_id,record_date').gte('record_date',from).lte('record_date',date).order('record_date').order('id')));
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
 async function readToday(date){
   const rows=await readAll(()=>client.from('tracker_entries_v2').select('tracker_id,category_id').eq('record_date',date).order('id'));
   return new Set(rows.map(row=>key(row.tracker_id,row.category_id)));
 }
 function updateControls(){
   for(const {button,row} of controls){
     const done=saved.has(key(row.tracker,row.id));
     button.textContent=done?'✓':'+';
     button.disabled=pending||done;
     button.setAttribute('aria-label',row.name+(done?' 오늘 기록 완료':' 오늘 기록 추가'));
     button.dataset.checked=String(done);
   }
 }
 async function add(row){
   if(pending||signal.aborted)return;
   pending=true;updateControls();say('');
   const now=fmt.format(new Date()), id=key(row.tracker,row.id);
   try{
     // Re-read before writing to pick up records from an external source or another tab.
     const latest=await readToday(now);
     if(signal.aborted)return;
     if(!latest.has(id)){
       check(await client.from('tracker_entries').insert({tracker_id:row.tracker,category_id:row.id,record_date:now}).abortSignal(signal));
       latest.add(id);
     }
     if(day!==now)history=await readHistory(now);
     day=now;saved=latest;history.set(now,new Set(latest));renderGrid();
   }catch{
     if(!signal.aborted)say('저장 여부를 확인하지 못했어요. 다시 눌러 확인해 주세요.');
   }finally{pending=false;if(!signal.aborted)updateControls();}
 }
 function render(){
   controls.length=0;
   const sections=groups.map(group=>{
     const section=make('section'), entries=make('ul');
     if(group.tracker){const heading=make('h2');heading.append(colorButton(catalog.get(key(group.tracker,null))),make('span',group.name));section.append(heading);}
     for(const row of group.tracks){
       const li=make('li'),name=make('span',row.name),button=make('button','+');
       button.type='button';button.className='button tracker-check-button';
       button.onclick=()=>void add(row);
       if(initialTracker&&[row.tracker,row.id].includes(initialTracker)){
         li.dataset.initialTracker='true';
       }
       controls.push({button,row});const label=make('div');label.className='tracker-check-label';label.append(colorButton(catalog.get(key(row.tracker,row.id))),name);li.append(label,button);entries.append(li);
     }
     section.append(entries);return section;
   });
   list.replaceChildren(...(sections.length?sections:[make('p','등록된 트래커가 없어요.')]));
   updateControls();
   list.querySelector('[data-initial-tracker]')?.scrollIntoView?.({block:'nearest'});
 }
 async function load(){
   const date=fmt.format(new Date());
   try{
     const [trackers,categories,entries]=await Promise.all([
       readAll(()=>client.from('trackers').select('id,name,parent_tracker_id,color').order('name').order('id')),
       readAll(()=>client.from('tracker_categories').select('id,tracker_id,name,parent_category_id,archived_at,color').order('name').order('id')),
       readHistory(date),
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
     groups=checkGroups(trackers,categories);day=date;history=entries;saved=history.get(date)??new Set();render();renderGrid();say('');
   }catch{if(!signal.aborted)say('기록잔디를 불러오지 못했어요. 화면을 다시 열어 주세요.');}
 }
 // Unlock yesterday's checks when the page stays open overnight.
 async function refreshDay(){
   const now=fmt.format(new Date());
   if(!day||day===now||pending||signal.aborted)return;
   pending=true;updateControls();
   try{const entries=await readHistory(now);if(!signal.aborted){day=now;history=entries;saved=history.get(now)??new Set();renderGrid();say('');}}
   catch{if(!signal.aborted)say('오늘 기록을 불러오지 못했어요. 화면을 다시 열어 주세요.');}
   finally{pending=false;if(!signal.aborted)updateControls();}
 }
 const onFocus=()=>void refreshDay();
 window.addEventListener('focus',onFocus);
 const midnightCheck=setInterval(onFocus,30000);
 say('불러오는 중…');void load();
 return {element,dispose(){clearInterval(midnightCheck);window.removeEventListener('focus',onFocus);controller.abort();}};
}
