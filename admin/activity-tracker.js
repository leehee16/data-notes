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
   if(rows?.length)groups.push({name:tracker.name,tracks:rows.map(row=>({...row,tracker:tracker.id}))});
   else uncategorized.push({id:null,name:tracker.name,tracker:tracker.id});
 }
 if(uncategorized.length)groups.push({name:'분류 없음',tracks:uncategorized});
 return groups;
}

export function mountActivityTracker(client,initialTracker){
 const element=make('section'),title=make('h1','기록 잔디'),list=make('div'),feedback=make('p');
 element.className='tracker-view tracker-checklist workspace-section';
 feedback.hidden=true;feedback.setAttribute('role','status');
 element.append(title,list,feedback);
 const controller=new AbortController(),signal=controller.signal;
 let pending=false, day='', groups=[], saved=new Set();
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
     day=now;saved=latest;
   }catch{
     if(!signal.aborted)say('저장 여부를 확인하지 못했어요. 다시 눌러 확인해 주세요.');
   }finally{pending=false;if(!signal.aborted)updateControls();}
 }
 function render(){
   controls.length=0;
   const sections=groups.map(group=>{
     const section=make('section'), heading=make('h2',group.name), entries=make('ul');
     for(const row of group.tracks){
       const li=make('li'),name=make('span',row.name),button=make('button','+');
       button.type='button';button.className='button tracker-check-button';
       button.onclick=()=>void add(row);
       if(initialTracker&&[row.tracker,row.id].includes(initialTracker)){
         li.dataset.initialTracker='true';
       }
       controls.push({button,row});li.append(name,button);entries.append(li);
     }
     section.append(heading,entries);return section;
   });
   list.replaceChildren(...(sections.length?sections:[make('p','등록된 트래커가 없어요.')]));
   updateControls();
   list.querySelector('[data-initial-tracker]')?.scrollIntoView?.({block:'nearest'});
 }
 async function load(){
   const date=fmt.format(new Date());
   try{
     const [trackers,categories,entries]=await Promise.all([
       readAll(()=>client.from('trackers').select('id,name,parent_tracker_id').order('name').order('id')),
       readAll(()=>client.from('tracker_categories').select('id,tracker_id,name,parent_category_id,archived_at').order('name').order('id')),
       readToday(date),
     ]);
     if(signal.aborted)return;
     groups=checkGroups(trackers,categories);day=date;saved=entries;render();say('');
   }catch{if(!signal.aborted)say('기록잔디를 불러오지 못했어요. 화면을 다시 열어 주세요.');}
 }
 // Unlock yesterday's checks when the page stays open overnight.
 async function refreshDay(){
   const now=fmt.format(new Date());
   if(!day||day===now||pending||signal.aborted)return;
   pending=true;updateControls();
   try{const entries=await readToday(now);if(!signal.aborted){day=now;saved=entries;say('');}}
   catch{if(!signal.aborted)say('오늘 기록을 불러오지 못했어요. 화면을 다시 열어 주세요.');}
   finally{pending=false;if(!signal.aborted)updateControls();}
 }
 const onFocus=()=>void refreshDay();
 window.addEventListener('focus',onFocus);
 const midnightCheck=setInterval(onFocus,30000);
 say('불러오는 중…');void load();
 return {element,dispose(){clearInterval(midnightCheck);window.removeEventListener('focus',onFocus);controller.abort();}};
}
