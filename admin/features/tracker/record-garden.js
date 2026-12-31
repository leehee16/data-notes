// 트래커 화면: 주제 한 줄에 이번 주(월요일부터) 칸과 오늘 버튼. 줄을 누르면 주제 창(topic-popup.js)에서 달력·기록·트래커를 본다.
// 표: trackers = 묶음, categories = 주제, sources = 주제에 붙인 트래커, entries = 기록.
import {button,dot,el,empty,field,page,pageHead,pick} from '../../design/ui.js';
import {popup} from '../../design/popup.js';
import {createNotice} from '../../design/notice.js';
import {daysSince} from './days-since.js';
import {mark,weekOf} from './topic-model.js';
import {sourceAdder} from './topic-sources.js';
import {topicPopup} from './topic-popup.js';
import {colorKeys,pickColor,trackerPalette} from './today-checks.js';
import {canWrite} from '../../auth-session.js';

export function mountRecordGarden(client,initialTracker,access,params){
// read 권한이면 보기만: 쓰기 버튼(했음·고치기·추가·되살리기)은 감춘다.
const canEdit=canWrite(access);
const root=page({width:'wide',className:'record-garden'});
const board=el('section',null,'ui-card ui-card-flat topic-board'),list=el('div',null,'topic-list');
const actions=el('div',null,'topic-actions');
const newGroup=button('+ 묶음',{small:true,onClick:()=>openEditor('group',null,null)});
const newTopic=button('+ 주제',{small:true,onClick:()=>openEditor('topic',validGroups()[0],null)});
const archiveOpen=button('보관함',{small:true,onClick:()=>openArchive()});
actions.append(archiveOpen,...(canEdit?[newGroup,newTopic]:[]));
board.append(list,actions);
root.append(pageHead('트래커').element,board);

const palette=trackerPalette();
let groups=[],rows=[],byTopic=new Map(),sources=[];
const dateFmt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const today=dateFmt.format(new Date()),week=weekOf(today);
const fmt=(d,o)=>new Intl.DateTimeFormat('ko-KR',{...o,timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
let editing=null,writing=false,ready=false,generation=0;
const controller=new AbortController(),signal=controller.signal;
const bubble=createNotice(root);
const check=res=>{if(res.error)throw res.error;return res.data??[]};
async function readAll(makePage){
 const items=[];
 for(let from=0;!signal.aborted;from+=400){
  const result=check(await makePage().range(from,from+399).abortSignal(signal));
  items.push(...result);if(result.length<400)return items;
 }
 return items;
}
// 주제 번호. 주제 없이 남은 옛 기록은 묶음마다 '이전 기록' 한 줄로 모은다.
const topicOf=row=>row.category_id??'legacy-'+row.tracker_id;
async function load(){
 const request=++generation;
 const [roots,children,entries,attached]=await Promise.all([
  readAll(()=>client.schema('tracker').from('trackers').select('id,name,color,parent_tracker_id').is('parent_tracker_id',null).order('name').order('id')),
  readAll(()=>client.schema('tracker').from('categories').select('id,tracker_id,name,archived_at,unit,unit_price').order('name').order('id')),
  // 마지막 기록일(D+)과 달력 때문에 처음부터 오늘까지 읽는다.
  readAll(()=>client.schema('tracker').from('entries').select('id,tracker_id,category_id,record_date,source_id,amount,occurred_at,occurred_at_estimated')
   .lte('record_date',today).order('record_date').order('created_at').order('id')),
  readAll(()=>client.schema('tracker').from('sources').select('source_id,category_id,event_kind,event_name,starts_on,state').order('created_at').order('source_id')),
 ]);
 if(request!==generation||signal.aborted)return;
 groups=roots.map((g,index)=>({id:g.id,name:g.name,color:pickColor(palette,g.color,index),topics:[]}));
 const byId=new Map(groups.map(g=>[g.id,g]));
 for(const c of children)byId.get(c.tracker_id)?.topics.push({id:c.id,group:c.tracker_id,name:c.name,closed:Boolean(c.archived_at),unit:c.unit??'',size:c.unit_price??1});
 rows=entries;sources=attached;byTopic=new Map();
 for(const r of rows){
  const g=byId.get(r.tracker_id);if(!g)continue;
  const id=topicOf(r);
  if(!g.topics.some(t=>t.id===id))g.topics.push({id,group:g.id,name:'이전 기록',closed:true,legacy:true,unit:'',size:1});
  (byTopic.get(id)??(byTopic.set(id,[]),byTopic.get(id))).push(r);
 }
 ready=true;
}
async function reload(){
 await load();
 if(signal.aborted)return;
 draw();sheet.draw();drawArchive();
}
// 저장은 한 번에 하나. 끝나면 다시 읽어 그린다. 성공 여부를 준다.
async function write(work){
 if(!canEdit||writing||signal.aborted)return false;
 writing=true;
 let saved=false;
 try{
  await work();saved=true;
  if(!signal.aborted)await reload();
  return !signal.aborted;
 }catch{
  if(!signal.aborted)bubble.bad(saved?'저장했는데 다시 불러오지 못했어요. 새로고침해 주세요.':'저장하지 못했어요. 다시 눌러 주세요.');
  return false;
 }finally{writing=false}
}
const validGroups=()=>groups;
const dayRows=(topic,date)=>(byTopic.get(topic.id)??[]).filter(r=>r.record_date===date);
const findTopic=id=>{for(const g of groups)for(const t of g.topics)if(t.id===id)return t;return null};
const entries=()=>client.schema('tracker').from('entries');
const addEntry=(topic,date)=>async()=>check(await entries().insert({tracker_id:topic.group,category_id:topic.id,record_date:date,amount:topic.size}).abortSignal(signal));

// ---------- 목록 ----------
function control(key,text,label,off,work){
 const node=el('button',text,'ui-toggle');
 node.type='button';node.dataset.key=key;node.disabled=off;node.setAttribute('aria-label',label);
 node.onclick=async()=>{
  if(writing)return;
  node.disabled=true;
  if(!await write(work)&&node.isConnected)node.disabled=off;
 };
 return node;
}
function topicRow(topic){
 const row=el('li',null,'topic-row'),all=byTopic.get(topic.id)??[],saved=dayRows(topic,today);
 const open=el('button',null,'topic-open'),name=el('span',null,'topic-name'),cells=el('span',null,'topic-week');
 open.type='button';open.dataset.key='open:'+topic.id;
 name.append(el('span',topic.name));
 const auto=sources.filter(s=>s.category_id===topic.id&&s.state==='on').length;
 const sum=saved.reduce((total,r)=>total+(r.amount??1),0);
 const notes=[];
 if(topic.unit)notes.push(saved.length?'오늘 '+sum.toLocaleString('ko-KR')+topic.unit:'+'+topic.size.toLocaleString('ko-KR')+topic.unit);
 if(auto)notes.push('자동 '+auto);
 if(topic.closed&&!topic.legacy)notes.push('보관됨');
 if(notes.length)name.append(el('small',notes.join(' · ')));
 let recorded=0;
 cells.setAttribute('aria-hidden','true');
 cells.append(...week.map(date=>{
  const cell=el('i'),got=all.filter(r=>r.record_date===date);
  cell.dataset.mark=mark(got);if(got.length)recorded++;
  if(date>today)cell.dataset.ahead='';
  return cell;
 }));
 open.append(name,cells);
 open.setAttribute('aria-label',topic.name+' 열기, 이번 주 '+recorded+'일 기록');
 open.onclick=()=>sheet.open(topic.id);
 const acts=el('span',null,'topic-acts');
 if(canEdit&&!topic.legacy){
  if(!topic.unit){
   // 단위가 없으면 했음/안 함. 끄면 저절로 들어온 것까지 오늘 기록을 모두 지운다.
   const done=control(topic.id+':done',saved.length?'✓':'',topic.name+' 오늘 했음',!saved.length&&topic.closed,saved.length
    ?async()=>check(await entries().delete().eq('record_date',today).eq('category_id',topic.id).abortSignal(signal))
    :addEntry(topic,today));
   done.classList.add('track-done');done.setAttribute('aria-pressed',String(saved.length>0));
   acts.append(done);
  }else{
   // −는 오늘 기록이 있을 때만. 손으로 넣은 마지막 줄부터, 없으면 저절로 들어온 마지막 줄을 뺀다.
   const last=saved.filter(r=>!r.source_id).at(-1)??saved.at(-1);
   if(last)acts.append(control(topic.id+':minus','−',topic.name+' 한 번 빼기',false,
    async()=>check(await entries().delete().eq('record_date',today).eq('id',last.id).abortSignal(signal))));
   const plus=control(topic.id+':plus','+',topic.name+' 한 번 더하기',topic.closed,addEntry(topic,today));
   if(saved.length)plus.classList.add('track-on');
   acts.append(plus);
  }
 }
 row.append(open,acts);
 return row;
}
function draw(){
 const focused=list.contains(document.activeElement)?document.activeElement.dataset.key:null;
 const head=el('div',null,'topic-days');head.setAttribute('aria-hidden','true');
 const numbers=el('span',null,'topic-week');
 numbers.append(...week.map(date=>{
  const n=el('i');n.append(el('span',fmt(date,{weekday:'short'})),el('span',String(Number(date.slice(-2)))));
  if(date===today)n.dataset.today='';return n;
 }));
 head.append(el('span'),numbers,el('span'));
 const sections=validGroups().map(group=>{
  const section=el('section',null,'topic-group'),line=el('div',null,'topic-group-head'),name=el('h2');
  name.append(dot(group.color),el('span',group.name));
  // 마지막 기록일에서 며칠 지났는지
  let last='';
  for(const t of group.topics)for(const r of byTopic.get(t.id)??[])if(r.record_date>last)last=r.record_date;
  const since=daysSince(last,today);
  if(since!=null)name.append(el('small','D+'+since));
  const edit=el('button','고치기','topic-link');edit.type='button';edit.dataset.key='group:'+group.id;
  edit.setAttribute('aria-label',group.name+' 묶음 고치기');edit.onclick=()=>openEditor('group',group,null);
  line.append(name,...(canEdit?[edit]:[]));
  // 보관한 것과 이전 기록은 이번 주에 기록이 있을 때만 보인다.
  const shown=group.topics.filter(t=>!t.closed||week.some(date=>dayRows(t,date).length));
  const body=el('ul');body.append(...shown.map(topicRow));
  section.append(line,shown.length?body:empty('아직 주제가 없어요.'));
  return section;
 });
 list.replaceChildren(...(sections.length?[head,...sections]:[empty(ready?'아직 묶음이 없어요.':'')]));
 newTopic.disabled=!ready||!groups.length;newGroup.disabled=!ready;
 archiveOpen.hidden=!archived().length;
 archiveOpen.textContent='보관함 '+archived().length;
 if(focused)list.querySelector('[data-key="'+focused+'"]')?.focus({preventScroll:true});
}

// ---------- 주제 창 ----------
const sheet=topicPopup({today,editable:canEdit,
 read(id){
  const topic=findTopic(id);
  return topic&&{topic,rows:byTopic.get(id)??[],sources:sources.filter(s=>s.category_id===id)};
 },
 on:{
  add:(topic,date)=>void write(addEntry(topic,date)),
  // 기록은 휴지통이 없어 되살릴 수 없으므로 먼저 묻는다.
  async remove(topic,row){
   if(!await sheet.ask(fmt(row.record_date,{month:'long',day:'numeric'})+' '+topic.name+' 기록을 지울까요?','지우기')||signal.aborted)return;
   void write(async()=>check(await entries().delete().eq('id',row.id).select('id').single().abortSignal(signal)));
  },
  async toggle(source,on,node){
   node.disabled=true;
   const ok=await write(async()=>check(await client.schema('tracker').from('sources').update({state:on?'on':'off'}).eq('source_id',source.source_id).select('source_id').single().abortSignal(signal)));
   if(!ok&&node.isConnected)node.disabled=false;
  },
  attach:(topic,attached)=>void adder.open(topic,attached),
  edit:topic=>openEditor('topic',groups.find(g=>g.id===topic.group),topic),
 },
});
const adder=sourceAdder({client,signal,notice:bubble,today,save:write});

// ---------- 보관함 ----------
const archived=()=>groups.flatMap(g=>g.topics.filter(t=>t.closed&&!t.legacy).map(t=>({g,t})));
const archive=popup({title:'보관함'});
const archiveList=el('ul',null,'tracker-rows');
archive.body.append(archiveList);
function drawArchive(){
 if(!archive.isOpen)return;
 const items=archived();
 if(!items.length){archive.close();return}
 archiveList.replaceChildren(...items.map(({g,t})=>{
  const row=el('li'),words=el('span',null,'tracker-row-name');
  words.append(el('span',t.name),el('small',g.name,'ui-label'));
  const restore=button('되살리기',{small:true,onClick:()=>void restoreTopic(t)});
  restore.setAttribute('aria-label',t.name+' 되살리기');
  row.append(words,...(canEdit?[restore]:[]));return row;
 }));
}
function openArchive(){
 if(!archive.element.open)document.body.append(archive.element);
 archive.open();drawArchive();
}
const setArchived=(t,on)=>async()=>check(await client.schema('tracker').from('categories').update({archived_at:on?new Date().toISOString():null}).eq('id',t.id).select('id').single().abortSignal(signal));
async function restoreTopic(t){if(await write(setArchived(t,false)))bubble.ok(t.name+' 되살렸어요.')}
// 보관은 되살릴 수 있어서 묻지 않고 하고, 5초 동안 되돌리기를 띄운다.
let undoTimer;
function endUndo(){clearTimeout(undoTimer);bubble.endUndo()}
signal.addEventListener('abort',endUndo,{once:true});

// ---------- 묶음·주제 추가·고치기 창 ----------
const paletteNames=['연두','파랑','보라','주황','분홍','청록','빨강','회색'];
const nameInput=el('input',null,'control'),sizeInput=el('input',null,'control'),unitInput=el('input',null,'control');
Object.assign(nameInput,{autocomplete:'off',maxLength:30});
Object.assign(sizeInput,{type:'number',inputMode:'numeric',min:1,max:100000000,step:1,placeholder:'1'});
Object.assign(unitInput,{autocomplete:'off',maxLength:10,placeholder:'개'});
let before='';
const editorState=()=>JSON.stringify([nameInput.value,sizeInput.value,unitInput.value,editing?.parent?.value,editing?.color]);
const editor=popup({changed:()=>editorState()!==before,onSubmit:saveEditor,onClose(){editing=null;bubble.clear('bad')}});
function openEditor(kind,g,t){
 if(!canEdit)return;
 const existing=kind==='group'?g:t;
 editing={kind,g,t,existing,color:existing?.color??g?.color??palette[0]};
 editor.heading.textContent=(kind==='group'?'묶음':'주제')+' '+(existing?'고치기':'추가');
 nameInput.value=existing?.name??'';sizeInput.value=t?.size??1;unitInput.value=t?.unit??'';
 const parts=[field('이름',nameInput)];
 if(kind==='group'){
  const colors=el('div',null,'colors');
  colors.setAttribute('role','group');colors.setAttribute('aria-label','묶음 색');
  colors.append(...palette.map((color,i)=>{
   const b=el('button',null,'color');
   b.type='button';b.setAttribute('aria-label',paletteNames[i]);b.style.setProperty('--dot',color);
   b.setAttribute('aria-pressed',String(editing.color===color));
   b.onclick=()=>{editing.color=color;for(const item of colors.children)item.setAttribute('aria-pressed',String(item===b))};
   return b;
  }));
  const box=el('div',null,'ui-field');box.append(el('span','색'),colors);parts.push(box);
 }else{
  editing.parent=pick(groups.map(parent=>[parent.id,parent.name]),{value:g?.id});
  editing.parent.disabled=Boolean(t);
  const units=el('div',null,'unit-fields');units.append(field('규모',sizeInput),field('단위',unitInput));
  parts.push(field('묶음',editing.parent),units);
 }
 editor.body.replaceChildren(...parts);
 const keep=button('보관',{className:'ui-popup-start',onClick:archiveTopic});
 editor.foot.replaceChildren(...(kind==='topic'&&t&&!t.closed?[keep]:[]),button('취소',{onClick:editor.requestClose}),button('저장',{primary:true,submit:true}));
 before=editorState();
 if(!editor.element.open)document.body.append(editor.element); // 뒤에 연 창이 위에 오게
 editor.open(existing?null:nameInput);
}
// 화면용 복사본이 넘어오므로 id로 자기 자신을 뺀다.
function duplicate(items,name,except){return items.some(x=>x.id!==except?.id&&x.name.trim().toLocaleLowerCase('ko-KR')===name.toLocaleLowerCase('ko-KR'))}
async function saveEditor(){
 if(!editing||writing)return;
 const {kind,g,t,color}=editing,name=nameInput.value.trim();
 if(!name){bubble.bad('이름을 적어 주세요.');nameInput.focus();return}
 if(kind==='group'&&duplicate(groups,name,g)){bubble.bad('같은 이름의 묶음이 있어요.');return}
 const target=kind==='topic'?groups.find(x=>x.id===editing.parent.value):g;
 if(kind==='topic'&&(!target||duplicate(target.topics.filter(x=>!x.legacy),name,t))){
  bubble.bad(target?'이 묶음에 같은 이름의 주제가 있어요.':'묶음을 골라 주세요.');return;
 }
 const unit=unitInput.value.trim()||null,size=Number(sizeInput.value.trim()||1);
 if(kind==='topic'&&(sizeInput.validity.badInput||!(Number.isInteger(size)&&size>=1&&size<=100000000))){bubble.bad('규모는 1 이상의 정수로 적어 주세요.');return}
 let colorWarning=false;
 editor.setBusy(true);bubble.busy('저장 중…');
 const ok=await write(async()=>{
  if(kind==='group'){
   const colorKey=colorKeys[palette.indexOf(color)]??'green';
   if(g)check(await client.schema('tracker').from('trackers').update({name,color:colorKey}).eq('id',g.id).select('id').single().abortSignal(signal));
   else{
    const newRow=check(await client.schema('tracker').from('trackers').insert({name}).select('id').single().abortSignal(signal));
    const res=await client.schema('tracker').from('trackers').update({color:colorKey}).eq('id',newRow.id).select('id').single().abortSignal(signal);
    colorWarning=Boolean(res.error);
   }
  }else if(t)check(await client.schema('tracker').from('categories').update({name,unit,unit_price:size}).eq('id',t.id).select('id').single().abortSignal(signal));
  else check(await client.schema('tracker').from('categories').insert({tracker_id:target.id,name,unit,unit_price:size}).abortSignal(signal));
 });
 editor.setBusy(false);
 if(ok){editor.close();bubble.ok(colorWarning?name+' 추가했어요. 색은 다시 골라 주세요.':name+' 저장했어요.')}
}
async function archiveTopic(){
 if(writing||!editing?.t)return;
 const {t}=editing;
 editor.setBusy(true);bubble.busy('저장 중…');
 const ok=await write(setArchived(t,true));
 editor.setBusy(false);
 if(!ok)return;
 editor.close();sheet.close();bubble.clear();
 endUndo();
 bubble.undo(t.name+' 보관했어요.',()=>{endUndo();void restoreTopic(t)});
 undoTimer=setTimeout(endUndo,5000);
}

draw();
bubble.busy('불러오는 중…');
load().then(()=>{
 if(signal.aborted)return;
 bubble.clear();draw();
 // 타임라인에서 넘어온 날짜는 실제 기록이 있는 날만 연다.
 const topic=findTopic(params?.get('topic')),date=params?.get('date');
 if(topic&&topic.group===initialTracker){
  const recorded=date&&dayRows(topic,date).length;
  sheet.open(topic.id,recorded?date:today);
  return;
 }
 // 예전 주소(?tracker=묶음)로 들어오면 그 묶음 자리로 간다.
 const wanted=groups.findIndex(g=>g.id===initialTracker);
 if(wanted>0)list.querySelectorAll('.topic-group')[wanted]?.scrollIntoView({block:'nearest'});
}).catch(()=>{if(!signal.aborted)bubble.bad('기록을 불러오지 못했어요. 새로고침해 주세요.')});

return {element:root,dispose(){sheet.close();adder.close();editor.close();editor.element.remove();archive.close();archive.element.remove();controller.abort()}};
}
