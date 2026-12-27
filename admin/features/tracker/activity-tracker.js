// 연동 설정: 트래커 하나의 최근 12주 기록과, 카테고리 관리.
// 고치기와 추가는 모두 공통 팝업에서 한다.
import {addButton,button,card,controls,el,empty,field,fold,page,pageHead,pick} from '../../design/ui.js';
import {ask,popup} from '../../design/popup.js';
import {createNotice} from '../../design/notice.js';

const DAY=86400000;
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'});
const dateAt=n=>new Date(n).toISOString().slice(0,10);
export function recentDays(today){
 const ts=Date.parse(today);
 const weekStart=ts-((new Date(ts).getUTCDay()+6)%7)*DAY;
 return Array.from({length:84},(_,i)=>dateAt(weekStart+(i-77)*DAY));
}
function input(value='',maxLength=80){const node=el('input',null,'control');node.value=value;node.maxLength=maxLength;node.autocomplete='off';return node;}
function checkbox(label,checked){const box=el('label',null,'ui-check'),node=el('input');node.type='checkbox';node.checked=checked;box.append(node,label);return {box,node};}
function fill(select,choices,value){const keep=value??select.value;select.replaceChildren(...pick(choices).children);select.value=choices.some(([key])=>key===keep)?keep:'';}

export function mountActivityTracker(client,initialTracker){
 const element=page({className:'tracker-settings'}),body=card(null,{className:'tracker-view'}),manage=card('관리',{className:'tracker-manage'});
 const notice=createNotice(element);
 const head=pageHead('기록 잔디 연동 설정');
 // 카드 첫 줄: 트래커 고르기, 카테고리 고르기, 트래커 추가
 const tracker=pick([],{label:'트래커'}),filter=pick([],{label:'카테고리'}),create=addButton('트래커 추가');
 const top=controls(tracker,filter,create);top.classList.add('ui-card-top');
 const none=empty('');
 const grid=el('div',null,'tracker-grid');grid.setAttribute('aria-label','최근 12주 날짜별 기록');
 const entry=el('form',null,'ui-form-row'),date=el('input',null,'control'),entryCategory=pick([]);
 date.type='date';date.required=true;
 const save=button('기록 추가',{submit:true});
 entry.append(field('기록 날짜',date),field('카테고리',entryCategory),button('오늘',{onClick(){date.value=todayDate;void run(refreshEntries);}}),save);
 const details=el('ul',null,'tracker-rows');
 body.append(top,none,grid,entry,details);
 element.append(head.element,body,manage);

 let tracks=[],categories=[],busy=false,disposed=false,ctrl,selected='';
 const opened=new Set();
 const todayDate=fmt.format(new Date()),days=recentDays(todayDate);
 date.min=days[0];date.max=todayDate;date.value=todayDate;
 const check=result=>{if(result.error)throw result.error;return result.data??[];};
 const nameOf=(list,id,other)=>list.find(x=>x.id===id)?.name??other;

 // 추가·고치기 창 하나를 돌려 쓴다. fields: [이름, 입력칸] 또는 요소. work(signal)가 저장한다.
 let form=null;
 const box=popup({changed:()=>form&&form.state()!==form.before,onSubmit:()=>void submitForm(),onClose(){form=null;notice.clear('bad');}});
 function openForm(title,fields,work,done='저장했어요.'){
  if(busy)return;
  const controls=fields.map(x=>Array.isArray(x)?x[1]:x.querySelector('input'));
  const state=()=>JSON.stringify(controls.map(x=>x.type==='checkbox'?x.checked:x.value));
  form={work,done,state,before:state(),first:controls[0]};
  box.heading.textContent=title;
  box.body.replaceChildren(...fields.map(x=>Array.isArray(x)?field(...x):x));
  box.foot.replaceChildren(button('취소',{onClick:box.requestClose}),button('저장',{primary:true,submit:true}));
  box.open(controls[0]);
 }
 async function submitForm(){
  if(!form)return;
  if(!form.first.value.trim()){notice.bad('이름을 적어 주세요.');form.first.focus();return;}
  const {work,done}=form;
  box.setBusy(true);
  const ok=await run(work,done,'저장 중…');
  box.setBusy(false);
  if(ok)box.close();
 }

 function sync(){
  for(const node of element.querySelectorAll('button,input,select'))node.disabled=busy;
  save.disabled||=!selected;
  manage.hidden=grid.hidden=entry.hidden=details.hidden=filter.hidden=!selected;
  tracker.hidden=!tracks.length;
  none.textContent=!busy&&!tracks.length?'아직 트래커가 없어요.':'';
 }
 async function refreshTrackers(signal){
  tracks=check(await client.schema('tracker').from('trackers').select('id,name,parent_tracker_id,description').order('name').order('id').abortSignal(signal));
  if(disposed)return;
  const roots=tracks.filter(t=>!t.parent_tracker_id);
  if(!tracks.some(t=>t.id===selected))selected=(roots.find(t=>t.id===initialTracker)??roots[0])?.id??'';
  fill(tracker,roots.map(t=>[t.id,t.name]),selected);
 }
 const categoryChoices=(prompt,list=categories.filter(c=>!c.archived_at))=>
  [['',prompt],...list.map(c=>[c.id,(c.parent_category_id?nameOf(categories,c.parent_category_id,'')+' / ':'')+c.name])];

 async function settings(signal){
  if(!selected){manage.replaceChildren();return;}
  categories=check(await client.schema('tracker').from('categories').select('id,name,parent_category_id,archived_at').eq('tracker_id',selected).order('name').abortSignal(signal));
  fill(filter,categoryChoices('전체 카테고리',categories));
  fill(entryCategory,categoryChoices('분류 없음'));
  drawManage();
 }
 const edit=(name,onClick)=>{const node=button('고치기',{small:true,onClick});node.setAttribute('aria-label',name+' 고치기');return node;};
 function row(name,tags,...actions){
  const item=el('li'),words=el('span',null,'tracker-row-name');
  words.append(el('span',name),...tags.filter(Boolean).map(tag=>el('span',tag,'ui-tag')));
  item.append(words,...actions);
  return item;
 }
 function group(key,title,add,items,nothing){
  const section=fold(title,{open:opened.has(key)}),list=el('ul',null,'tracker-rows'),line=el('div',null,'tracker-add');
  section.addEventListener('toggle',()=>{if(section.open)opened.add(key);else opened.delete(key);});
  list.append(...items);line.append(add);
  section.append(...(items.length?[list]:[empty(nothing)]),line);
  return section;
 }
 function drawManage(){
  const track=tracks.find(t=>t.id===selected);
  const current=el('div',null,'tracker-current');
  current.append(el('strong',track.name),el('span',track.description,'ui-label'),edit(track.name,()=>editTracker(track)));
  manage.replaceChildren(current,
   group('category','카테고리',button('+ 카테고리',{small:true,onClick:()=>editCategory(null)}),categories.map(c=>
    row((c.parent_category_id?nameOf(categories,c.parent_category_id,'')+' / ':'')+c.name,[c.archived_at&&'보관됨'],edit(c.name,()=>editCategory(c)))),'아직 카테고리가 없어요.'));
 }
 const reload=async signal=>{await settings(signal);await refreshEntries(signal);};

 function editTracker(track){
  const name=input(track?.name),description=input(track?.description??'',500);
  openForm(track?'트래커 고치기':'트래커 추가',track?[['이름',name],['설명',description]]:[['이름',name]],async signal=>{
   if(track)check(await client.schema('tracker').from('trackers').update({name:name.value.trim(),description:description.value.trim()}).eq('id',track.id).select('id').single().abortSignal(signal));
   else{selected=check(await client.schema('tracker').from('trackers').insert({name:name.value.trim()}).select('id').single().abortSignal(signal)).id;filter.value='';}
   await refreshTrackers(signal);await reload(signal);
  },track?'저장했어요.':'트래커를 추가했어요.');
 }
 function editCategory(category){
  const name=input(category?.name),hasChildren=category&&categories.some(x=>x.parent_category_id===category.id);
  const parents=categories.filter(x=>x.id!==category?.id&&!x.archived_at&&!x.parent_category_id).map(x=>[x.id,x.name]);
  if(category?.parent_category_id&&!parents.some(([id])=>id===category.parent_category_id))parents.push([category.parent_category_id,'기존 상위 카테고리']);
  const parent=pick([['','상위 없음'],...parents],{value:category?.parent_category_id??''}),archived=checkbox('보관함으로 옮기기',Boolean(category?.archived_at));
  openForm(category?'카테고리 고치기':'카테고리 추가',[['이름',name],...(hasChildren?[]:[['상위 카테고리',parent]]),...(category?[archived.box]:[])],async signal=>{
   const values={name:name.value.trim(),parent_category_id:hasChildren?null:parent.value||null};
   if(category)check(await client.schema('tracker').from('categories').update({...values,archived_at:archived.node.checked?(category.archived_at??new Date().toISOString()):null}).eq('id',category.id).select('id').single().abortSignal(signal));
   else check(await client.schema('tracker').from('categories').insert({tracker_id:selected,...values}).abortSignal(signal));
   await reload(signal);
  });
 }
 // 기록은 휴지통이 없어 되살릴 수 없으므로 먼저 묻는다.
 async function removeEntry(record,text){
  if(!await ask(`${date.value} ${text} 기록을 지울까요?`,'지우기')||disposed)return;
  void run(async signal=>{check(await client.schema('tracker').from('entries').delete().eq('id',record.id).select('id').single().abortSignal(signal));await refreshEntries(signal);},'기록을 지웠어요.');
 }

 function entriesQuery(signal){
  let q=client.schema('tracker').from('entries').select('id,created_at,category_id').eq('tracker_id',selected).eq('record_date',date.value);
  if(filter.value)q=q.in('category_id',[filter.value,...categories.filter(c=>c.parent_category_id===filter.value).map(c=>c.id)]);
  return q.order('created_at').order('id').limit(30).abortSignal(signal);
 }
 async function refreshEntries(signal){
  if(!selected){grid.replaceChildren();details.replaceChildren();return;}
  const [g,rows]=await Promise.all([
   client.schema('tracker').rpc('day_counts',{p_tracker_id:selected,p_category_id:filter.value||null,p_from:days[0],p_to:todayDate}).abortSignal(signal),
   entriesQuery(signal),
  ]);
  if(disposed)return;
  const counts=new Map(check(g).map(r=>[r.record_date,Number(r.entry_count)]));
  const entries=check(rows);
  grid.replaceChildren(...days.map(day=>{
   if(day>todayDate){const blank=el('span');blank.setAttribute('aria-hidden','true');return blank;}
   const n=counts.get(day)??0,cell=el('button',null,'tracker-day');
   cell.type='button';cell.dataset.recorded=String(n>0);
   cell.title=day+(n?' 기록 '+n+'건':' 기록 없음');cell.setAttribute('aria-label',cell.title);cell.setAttribute('aria-pressed',String(day===date.value));
   cell.onclick=()=>{date.value=day;void run(refreshEntries);};
   return cell;
  }));
  const count=counts.get(date.value)??0;
  details.replaceChildren(...entries.map(record=>{
   const text=nameOf(categories,record.category_id,'분류 없음');
   const remove=button('지우기',{small:true,onClick:()=>void removeEntry(record,text)});remove.setAttribute('aria-label',date.value+' '+text+' 기록 지우기');
   return row(text,[],remove);
  }));
  if(count>entries.length)details.append(el('li',`${count}건 가운데 먼저 저장한 ${entries.length}건이에요.`,'ui-empty'));
  if(!entries.length)details.append(el('li','고른 날짜에 기록이 없어요.','ui-empty'));
 }
 async function run(work,done='',waiting='불러오는 중…'){
  if(busy||disposed)return false;
  busy=true;
  const request=ctrl=new AbortController(),timer=setTimeout(()=>request.abort(),10000);
  sync();notice.busy(waiting);
  try{
   await work(request.signal);
   if(!disposed){if(done)notice.ok(done);else notice.clear();}
   return true;
  }catch(e){
   if(!disposed)notice.bad(['42P01','PGRST202','PGRST205','42883'].includes(e?.code)
    ?'기록 저장소가 아직 연결되지 않아 저장하지 못했어요.':'저장됐는지 확인하지 못했어요. 화면을 다시 열어 확인해 주세요.');
   return false;
  }finally{clearTimeout(timer);busy=false;if(!disposed)sync();}
 }
 create.onclick=()=>editTracker(null);
 tracker.onchange=()=>{selected=tracker.value;filter.value='';void run(reload);};
 filter.onchange=()=>void run(refreshEntries);
 date.onchange=()=>{if(date.reportValidity())void run(refreshEntries);};
 entry.onsubmit=event=>{
  event.preventDefault();
  if(!selected||!date.reportValidity())return;
  void run(async signal=>{
   check(await client.schema('tracker').from('entries').insert({tracker_id:selected,category_id:entryCategory.value||null,record_date:date.value}).abortSignal(signal));await refreshEntries(signal);
  },'기록을 추가했어요.');
 };
 void run(async signal=>{await refreshTrackers(signal);await reload(signal);});
 return {element,dispose(){disposed=true;ctrl?.abort();box.close();box.element.remove();}};
}
