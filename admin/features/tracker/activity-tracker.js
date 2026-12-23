import {page,pageHead,card} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';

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

export function mountActivityTracker(client,initialTracker){
 const element=page({className:'tracker-settings'}), body=card(null,{className:'tracker-view'});
 const head=pageHead('기록 잔디',{note:'최근 12주에 남긴 기록입니다. 표시가 없는 날은 기록이 없다는 뜻입니다.'});
 const feedback=make('p');feedback.setAttribute('role','status');
 const notice=createNotice(element);
 const creation=make('form'), name=make('input');
 name.required=true;name.maxLength=80;name.className='control';
 creation.append(label('트래커 이름',name),button('+ 트래커','submit'));
 const tracker=make('select');tracker.className='control';
 const selectLabel=label('트래커',tracker); const management=make('div');management.className='tracker-management'; const filter=make('select');filter.className='control';const filterLabel=label('보기',filter); const entryCategory=make('select');entryCategory.className='control';
 const grid=make('div');grid.className='tracker-grid';grid.setAttribute('aria-label','최근 12주 날짜별 기록');
 const entry=make('form'), date=make('input'), save=button('기록 추가','submit'), today=button('오늘');
 date.type='date';date.className='control';date.required=true;
 const details=make('ul');details.className='tracker-entries';
 entry.append(label('기록 날짜',date),label('카테고리',entryCategory),today,save);
 body.append(feedback,creation,selectLabel,management,filterLabel,grid,entry,details);
 element.append(head.element,body);
 let categories=[], sources=[], rules=[]; let tracks=[], busy=false, disposed=false, ctrl, selected='';
 const todayDate=fmt.format(new Date());
 const days=recentDays(todayDate);
 date.min=days[0];date.max=todayDate;date.value=date.max;
 function check(result){if(result.error)throw result.error;return result.data??[];}
 function sync(){
   for(const x of element.querySelectorAll('button,input,select,textarea'))x.disabled=busy; save.disabled ||= !selected; management.hidden=filterLabel.hidden=!selected;
   grid.hidden=entry.hidden=details.hidden=!selected;
 }
 function options(){
   const roots=tracks.filter(t=>!t.parent_tracker_id);
   tracker.replaceChildren(new Option('항목 선택',''),...roots.map(t=>new Option(t.name,t.id)));
   tracker.value=selected;
 }
 async function refreshTrackers(signal){
   tracks=check(await client.from('trackers').select('id,name,parent_tracker_id,description').order('name').order('id').abortSignal(signal));
   if(disposed)return;
   if(!tracks.some(t=>t.id===selected))selected=(tracks.find(t=>t.id===initialTracker&&!t.parent_tracker_id)??tracks.find(t=>!t.parent_tracker_id))?.id??'';
   options();
 }
 function entriesQuery(signal){
   let q=client.from('tracker_entries_v2').select('id,created_at,source_id,category_id').eq('tracker_id',selected).eq('record_date',date.value);
   if(filter.value) q=q.in('category_id',[filter.value,...categories.filter(c=>c.parent_category_id===filter.value).map(c=>c.id)]);
   return q.order('created_at').order('id').limit(30).abortSignal(signal);
 }
 function catOptions(prompt,list=categories.filter(c=>!c.archived_at)){
   const byId=new Map(categories.map(c=>[c.id,c.name]));
   return [new Option(prompt,''),...list.map(c=>new Option((c.parent_category_id?(byId.get(c.parent_category_id)??'')+' / ':'')+c.name,c.id))];
 }
 function section(text){const d=make('details');d.append(make('summary',text));return d;}
 function input(text='',max=80){const i=make('input');i.className='control';i.value=text;i.maxLength=max;return i;}
 function select(items){const x=make('select');x.className='control';x.append(...items);return x;}
 function form(fields,action,fn){const f=make('form'); f.append(...fields,button(action,'submit')); f.onsubmit=e=>{e.preventDefault();void run(fn);};return f;}
 async function settings(signal,open=''){
   if(!selected){management.replaceChildren();return;}
   const [a,b,c]=await Promise.all([
     client.from('tracker_categories').select('id,name,parent_category_id,archived_at').eq('tracker_id',selected).order('name').abortSignal(signal),
     client.from('tracker_sources').select('id,name,provider,enabled').order('name').abortSignal(signal),
     client.from('tracker_source_rules').select('id,source_id,event_type,category_id').eq('tracker_id',selected).order('event_type').abortSignal(signal),
   ]);
   categories=check(a);sources=check(b);rules=check(c);
   const before=filter.value, oldCategory=entryCategory.value;
   filter.replaceChildren(...catOptions('전체',categories));filter.value=categories.some(c=>c.id===before)?before:'';
   entryCategory.replaceChildren(...catOptions('분류 없음')); if(categories.some(c=>c.id===oldCategory&&!c.archived_at))entryCategory.value=oldCategory;
   const track=tracks.find(t=>t.id===selected);
   const edit=section('트래커 편집'), category=section('카테고리 관리'), source=section('소스 설정');
   const openPanel={tracker:edit,category,source}[open];if(openPanel)openPanel.open=true;
   const titleInput=input(track.name), description=input(track.description,500);titleInput.required=true;
   edit.append(form([label('트래커 이름',titleInput),label('설명',description)],'변경 저장',async s=>{
     check(await client.from('trackers').update({name:titleInput.value.trim(),description:description.value.trim()}).eq('id',selected).select('id').single().abortSignal(s));
     await refreshTrackers(s);await settings(s,'tracker');
   }));
   const newCat=input(), catParent=select(catOptions('상위 없음',categories.filter(x=>!x.archived_at&&!x.parent_category_id)));newCat.required=true;
   category.append(form([label('새 카테고리',newCat),label('상위 카테고리',catParent)],'카테고리 추가',async s=>{
     check(await client.from('tracker_categories').insert({tracker_id:selected,name:newCat.value.trim(),parent_category_id:catParent.value||null}).abortSignal(s));await settings(s,'category');
   }));
   for(const row of categories){
     const n=input(row.name), state=make('input');n.required=true;state.type='checkbox';state.checked=Boolean(row.archived_at);
     const eligible=categories.filter(x=>x.id!==row.id&&!x.archived_at&&!x.parent_category_id);
     const p=select(catOptions('상위 없음',eligible));
     if(row.parent_category_id&&!eligible.some(x=>x.id===row.parent_category_id))p.append(new Option('기존 상위 카테고리',row.parent_category_id));
     p.value=row.parent_category_id??'';
     const hasChildren=categories.some(x=>x.parent_category_id===row.id);
     category.append(form([label('카테고리 이름',n),...(hasChildren?[]:[label('상위 카테고리',p)]),label('보관함으로 이동',state)],'카테고리 저장',async s=>{
        check(await client.from('tracker_categories').update({name:n.value.trim(),parent_category_id:hasChildren?null:p.value||null,archived_at:state.checked?(row.archived_at??new Date().toISOString()):null}).eq('id',row.id).select('id').single().abortSignal(s));
        await settings(s,'category');await refreshEntries(s);
     }));
   }
   source.append(make('p','소스와 분류 규칙을 저장합니다. 실제 데이터가 들어오려면 별도로 수집 연결이 필요합니다.'));
   const sourceName=input();sourceName.required=true;
   const provider=select([new Option('Apple 건강','apple_health'),new Option('Home Assistant','home_assistant'),new Option('기타','custom')]);
   source.append(form([label('소스 이름',sourceName),label('종류',provider)],'소스 추가',async s=>{
     check(await client.from('tracker_sources').insert({provider:provider.value,name:sourceName.value.trim()}).abortSignal(s));await settings(s,'source');
   }));
   for(const x of sources){
     const n=input(x.name), enabled=make('input');enabled.type='checkbox';enabled.checked=x.enabled;n.required=true;
     source.append(form([label('소스 이름',n),label('수집 허용',enabled)],'소스 설정 저장',async s=>{
       check(await client.from('tracker_sources').update({name:n.value.trim(),enabled:enabled.checked}).eq('id',x.id).select('id').single().abortSignal(s));await settings(s,'source');
     }));
   }
   if(sources.length){
     const pick=select(sources.map(x=>new Option(x.name,x.id))), event=input('',100), target=select(catOptions('트래커에만 기록'));event.required=true;
     source.append(form([label('데이터 소스',pick),label('이벤트 이름',event),label('기록할 카테고리',target)],'분류 규칙 저장',async s=>{
       check(await client.from('tracker_source_rules').insert({source_id:pick.value,event_type:event.value.trim(),tracker_id:selected,category_id:target.value||null}).abortSignal(s));await settings(s,'source');
     }));
     for(const rule of rules){
       const row=make('p',(sources.find(x=>x.id===rule.source_id)?.name??'소스')+' · '+rule.event_type+' → '+(categories.find(x=>x.id===rule.category_id)?.name??'트래커'));
       const remove=button('규칙 제거');remove.onclick=()=>void run(async s=>{
         check(await client.from('tracker_source_rules').delete().eq('id',rule.id).select('id').single().abortSignal(s));await settings(s,'source');
       });row.append(remove);source.append(row);
     }
   }
   management.replaceChildren(edit,category,source);
 }
 async function refreshEntries(signal){
   if(!selected){grid.replaceChildren();details.replaceChildren();return;}
   const [g,rows]=await Promise.all([
     client.rpc('tracker_v2_day_counts',{p_tracker_id:selected,p_category_id:filter.value||null,p_from:days[0],p_to:todayDate}).abortSignal(signal),
     entriesQuery(signal),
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
     const li=make('li',(categories.find(c=>c.id===r.category_id)?.name??'분류 없음')+' · '+(sources.find(s=>s.id===r.source_id)?.name??(r.source_id?'연결된 소스':'직접')));const del=button('삭제');
     del.setAttribute('aria-label',date.value+' 기록 '+(i+1)+' 삭제');
     del.onclick=()=>void run(async signal=>{check(await client.from('tracker_entries').delete().eq('id',r.id).select('id').single().abortSignal(signal));await refreshEntries(signal);},'기록을 삭제했습니다.');
     li.append(del);return li;
   }));
   const count=counts.get(date.value)??0;
   if(count>entries.length)details.append(make('li','먼저 저장한 '+entries.length+'건을 표시합니다. 삭제하면 다음 기록을 표시합니다.'));
   if(!entries.length)details.append(make('li','선택한 날짜에 기록이 없습니다.'));
 }
 async function run(work,done=''){
   if(busy||disposed)return;busy=true;const request=ctrl=new AbortController();const timer=setTimeout(()=>request.abort(),10000);sync();feedback.textContent='불러오는 중…';
   try{await work(request.signal);if(!disposed){feedback.textContent='';if(done)notice.ok(done);}}
   catch(e){if(!disposed){feedback.textContent='';notice.bad(['42P01','PGRST202','PGRST205','42883'].includes(e?.code)
    ?'기록 저장소가 이 환경에 아직 연결되지 않았습니다. 저장이 완료되지 않았습니다.'
    :'요청 결과를 확인하지 못했습니다. 다시 열어 저장 여부를 확인해 주세요.');}}
   finally{clearTimeout(timer);busy=false;if(!disposed)sync();}
 }
 creation.onsubmit=e=>{e.preventDefault();const value=name.value.trim();if(!value)return;void run(async signal=>{
    const row=check(await client.from('trackers').insert({name:value}).select('id').single().abortSignal(signal));
    selected=row.id;name.value='';await refreshTrackers(signal); await settings(signal);await refreshEntries(signal);
 },'기록 항목을 추가했습니다.');};
 tracker.onchange=()=>{selected=tracker.value;filter.value='';void run(async signal=>{await settings(signal);await refreshEntries(signal);});};filter.onchange=()=>void run(refreshEntries);
 today.onclick=()=>{date.value=todayDate;void run(refreshEntries);};
 date.onchange=()=>{if(date.reportValidity())void run(refreshEntries);};
 entry.onsubmit=e=>{e.preventDefault();if(!selected||!date.reportValidity())return;void run(async signal=>{
   check(await client.from('tracker_entries').insert({tracker_id:selected,category_id:entryCategory.value||null,record_date:date.value}).abortSignal(signal));await refreshEntries(signal);
 },'기록을 추가했습니다.');};
 options();void run(async signal=>{await refreshTrackers(signal);await settings(signal);await refreshEntries(signal);});
 return {element,dispose(){disposed=true;ctrl?.abort();}};
}
