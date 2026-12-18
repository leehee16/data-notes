const DAY=86400000;
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'});
const dateAt=n=>new Date(n).toISOString().slice(0,10);
export function recentDays(today){
 const ts=Date.parse(today);
 const weekStart=ts-((new Date(ts).getUTCDay()+6)%7)*DAY;
 return Array.from({length:84},(_,i)=>dateAt(weekStart+(i-77)*DAY));
}
const make=(tag,text)=>{const x=document.createElement(tag);if(text)x.textContent=text;return x;};
const button=(label,type='button')=>{const b=make('button',label);b.className='button';b.type=type;return b;};
const label=(name,control)=>{const x=make('label',name+' ');x.append(control);return x;};

export function mountActivityTracker(client){
 const element=make('section');element.className='tracker-view workspace-section';
 const title=make('h1','기록 잔디'), feedback=make('p');feedback.setAttribute('role','status');
 const desc=make('p','최근 12주에 남긴 기록입니다. 표시가 없는 날은 기록이 없다는 뜻입니다.');
 const creation=make('form'), name=make('input'), parent=make('select');
 name.required=true;name.maxLength=80;name.className='control';parent.className='control';
 creation.append(label('항목 이름',name),label('상위 항목 (선택)',parent),button('+ 기록 항목','submit'));
 const tracker=make('select');tracker.className='control';
 const selectLabel=label('기록 항목',tracker);
 const grid=make('div');grid.className='tracker-grid';grid.setAttribute('aria-label','최근 12주 날짜별 기록');
 const entry=make('form'), date=make('input'), save=button('기록 추가','submit'), today=button('오늘');
 date.type='date';date.className='control';date.required=true;
 const details=make('ul');details.className='tracker-entries';
 entry.append(label('기록 날짜',date),today,save);
 element.append(title,desc,feedback,creation,selectLabel,grid,entry,details);
 let tracks=[], busy=false, disposed=false, ctrl, selected='';
 const todayDate=fmt.format(new Date());
 const days=recentDays(todayDate);
 date.min=days[0];date.max=todayDate;date.value=date.max;
 function check(result){if(result.error)throw result.error;return result.data??[];}
 function sync(){
   for(const x of [name,parent,tracker,date,today,save,...grid.querySelectorAll('button'),...details.querySelectorAll('button')])x.disabled=busy;
   save.disabled ||= !selected;
   grid.hidden=entry.hidden=details.hidden=!selected;
 }
 function options(){
   const map=new Map(tracks.map(t=>[t.id,t]));
   const roots=tracks.filter(t=>!t.parent_tracker_id);
   parent.replaceChildren(new Option('없음',''),...roots.map(t=>new Option(t.name,t.id)));
   tracker.replaceChildren(new Option('항목 선택',''),...tracks.map(t=>new Option(t.parent_tracker_id?(map.get(t.parent_tracker_id)?.name??'')+' / '+t.name:t.name,t.id)));
   tracker.value=selected;
 }
 async function refreshTrackers(signal){
   tracks=check(await client.from('trackers').select('id,name,parent_tracker_id').order('name').order('id').abortSignal(signal));
   if(disposed)return;
   if(!tracks.some(t=>t.id===selected))selected=tracks[0]?.id??'';
   options();
 }
 async function refreshEntries(signal){
   if(!selected){grid.replaceChildren();details.replaceChildren();return;}
   const [g,rows]=await Promise.all([
     client.rpc('tracker_day_counts',{p_tracker_id:selected,p_from:days[0],p_to:todayDate}).abortSignal(signal),
     client.from('tracker_entries').select('id,created_at').eq('tracker_id',selected).eq('record_date',date.value).order('created_at').order('id').limit(30).abortSignal(signal),
   ]);
   if(disposed)return;
   const counts=new Map(check(g).map(r=>[r.record_date,Number(r.entry_count)]));
   const entries=check(rows);
   grid.replaceChildren(...days.map(day=>{
     if(day>todayDate){const blank=make('span');blank.setAttribute('aria-hidden','true');return blank;}
     const b=button('');const n=counts.get(day)??0;b.className='tracker-day';b.dataset.recorded=String(n>0);
     b.setAttribute('aria-label',day+(n?' 기록 '+n+'건':' 기록 없음'));b.setAttribute('aria-pressed',String(day===date.value));
     b.title=b.getAttribute('aria-label');b.onclick=()=>{date.value=day;void run(refreshEntries);};return b;
   }));
   details.replaceChildren(...entries.map((r,i)=>{
     const li=make('li',date.value+' 기록 '+(i+1));const del=button('삭제');
     del.setAttribute('aria-label',date.value+' 기록 '+(i+1)+' 삭제');
     del.onclick=()=>void run(async signal=>{check(await client.from('tracker_entries').delete().eq('id',r.id).eq('tracker_id',selected).select('id').single().abortSignal(signal));await refreshEntries(signal);},'기록을 삭제했습니다.');
     li.append(del);return li;
   }));
   const count=counts.get(date.value)??0;
   if(count>entries.length)details.append(make('li','먼저 저장한 '+entries.length+'건을 표시합니다. 삭제하면 다음 기록을 표시합니다.'));
   if(!entries.length)details.append(make('li','선택한 날짜에 기록이 없습니다.'));
 }
 async function run(work,done=''){
   if(busy||disposed)return;busy=true;const request=ctrl=new AbortController();const timer=setTimeout(()=>request.abort(),10000);sync();feedback.textContent='불러오는 중…';
   try{await work(request.signal);if(!disposed)feedback.textContent=done;}
   catch(e){if(!disposed)feedback.textContent=['42P01','PGRST202','PGRST205','42883'].includes(e?.code)
    ?'기록 저장소가 이 환경에 아직 연결되지 않았습니다. 저장이 완료되지 않았습니다.'
    :'요청 결과를 확인하지 못했습니다. 다시 열어 저장 여부를 확인해 주세요.';}
   finally{clearTimeout(timer);busy=false;if(!disposed)sync();}
 }
 creation.onsubmit=e=>{e.preventDefault();const value=name.value.trim();if(!value)return;void run(async signal=>{
    const row=check(await client.from('trackers').insert({name:value,parent_tracker_id:parent.value||null}).select('id').single().abortSignal(signal));
    selected=row.id;name.value='';await refreshTrackers(signal);await refreshEntries(signal);
 },'기록 항목을 추가했습니다.');};
 tracker.onchange=()=>{selected=tracker.value;void run(refreshEntries);};
 today.onclick=()=>{date.value=todayDate;void run(refreshEntries);};
 date.onchange=()=>{if(date.reportValidity())void run(refreshEntries);};
 entry.onsubmit=e=>{e.preventDefault();if(!selected||!date.reportValidity())return;void run(async signal=>{
   check(await client.from('tracker_entries').insert({tracker_id:selected,record_date:date.value}).abortSignal(signal));await refreshEntries(signal);
 },'기록을 추가했습니다.');};
 options();void run(async signal=>{await refreshTrackers(signal);await refreshEntries(signal);});
 return {element,dispose(){disposed=true;ctrl?.abort();}};
}
