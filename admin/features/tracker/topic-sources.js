// 트래커 화면의 '주제' 탭. 주제(tracker.categories 한 줄)에 데이터 트래커를 붙이고 켜고 끈다.
// 직접 입력은 모든 주제에 있어 줄로 적지 않는다. 붙인 트래커 하나는 tracker.sources 한 줄이고 지우지 않는다.
// 결제 이름은 hojin-dw 읽기 함수 timeline이 주는 결제에서 모은다. gold.event.event_name과 같은 값(가게 이름, 없으면 받는 곳)이다.
import {button,card,dot,el,empty,field,pick} from '../../design/ui.js';
import {popup} from '../../design/popup.js';
import {paymentNames,startLabel} from './topic-names.js';

const DW='https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/timeline';
const KINDS=[['payment','결제']];
const kindLabel=Object.fromEntries(KINDS);

export function topicSources({client,signal,notice,today}){
 const element=el('div',null,'topic-grid');
 let topics=[],sources=[],names=null,ready=false,writing=false,adding=null;
 const from=()=>client.schema('tracker').from('sources');
 const check=res=>{if(res.error)throw res.error;return res.data??[]};
 const attached=(topic,kind,name)=>sources.find(s=>s.category_id===topic.id&&s.event_kind===kind&&s.event_name===name);

 const kind=pick(KINDS),name=pick([]),past=el('input'),pastLabel=el('label',null,'ui-check');
 past.type='checkbox';pastLabel.append(past,'지난 기록도 채우기');
 const box=popup({changed:()=>Boolean(name.value)||!past.checked,onSubmit:add,onClose(){adding=null;notice.clear('bad')}});
 const save=button('추가',{primary:true,submit:true});
 box.body.append(field('데이터',kind),field('이름',name),pastLabel);
 box.foot.append(button('취소',{onClick:box.requestClose}),save);

 async function load(){
  sources=check(await from().select('source_id,category_id,event_kind,event_name,starts_on,state').order('created_at').order('source_id').abortSignal(signal));
  ready=true;
 }
 async function readNames(){
  const token=(await client.auth.getSession()).data?.session?.access_token;
  if(!token)throw new Error('session');
  const response=await fetch(DW,{method:'POST',signal,cache:'no-store',
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({op:'events',from:'2000-01-01',to:today})});
  if(!response.ok)throw new Error('timeline '+response.status);
  return paymentNames((await response.json()).payments);
 }
 // 이미 붙인 이름은 고를 수 없다. 닫은 제안(closed)은 다시 붙일 수 있다.
 function fillNames(){
  name.replaceChildren(...pick([['',names?'이름 고르기':'불러오는 중…'],...(names??[]).map(n=>[n,n])]).children);
  for(const option of name.options){const source=attached(adding,kind.value,option.value);option.disabled=Boolean(source)&&source.state!=='closed'}
  name.value='';
 }
 async function open(topic){
  adding=topic;past.checked=true;fillNames();
  box.heading.textContent=topic.name+' 트래커 추가';
  box.open(name);
  if(names)return;
  try{names=await readNames();if(adding)fillNames()}
  catch{if(!signal.aborted&&adding)notice.bad('결제 이름을 불러오지 못했어요. 창을 닫고 다시 열어 주세요.')}
 }
 async function write(work){
  if(writing||signal.aborted)return false;
  writing=true;
  try{await work();await load();if(!signal.aborted)draw(topics);return true}
  catch{if(!signal.aborted){notice.bad('저장하지 못했어요. 다시 눌러 주세요.');draw(topics)}return false}
  finally{writing=false}
 }
 async function add(){
  if(!adding)return;
  if(!name.value){notice.bad('이름을 골라 주세요.');name.focus();return}
  const topic=adding,values={starts_on:past.checked?null:today,state:'on'},closed=attached(topic,kind.value,name.value);
  const row={category_id:topic.id,event_kind:kind.value,event_name:name.value};
  box.setBusy(true);notice.busy('저장 중…');
  const ok=await write(async()=>check(await(closed
   ?from().update(values).eq('source_id',closed.source_id).select('source_id').single().abortSignal(signal)
   :from().insert({...row,...values}).abortSignal(signal))));
  box.setBusy(false);
  if(ok){box.close();notice.ok('저장했어요.');element.querySelector('[data-add="'+topic.id+'"]')?.focus({preventScroll:true})}
 }
 async function setState(source,on,control){
  control.disabled=true;
  await write(async()=>check(await from().update({state:on?'on':'off'}).eq('source_id',source.source_id).select('source_id').single().abortSignal(signal)));
  element.querySelector('[data-source="'+source.source_id+'"]')?.focus({preventScroll:true});
 }
 function sourceRow(topic,source){
  const row=el('li'),words=el('span',null,'tracker-row-name'),label=kindLabel[source.event_kind]+' · '+source.event_name,on=source.state==='on';
  words.append(el('span',label),el('small',startLabel(source.starts_on),'ui-label'));
  const node=el('button',null,'buy-switch');
  node.type='button';node.dataset.source=source.source_id;
  node.setAttribute('role','switch');node.setAttribute('aria-checked',String(on));node.setAttribute('aria-label',topic.name+' '+label);
  node.onclick=()=>void setState(source,!on,node);
  row.append(words,node);return row;
 }
 function topicCard(topic){
  const box=card(null,{className:'topic-card'}),head=el('h2',null,'ui-card-title topic-head'),list=el('ul',null,'tracker-rows'),manual=el('li');
  head.append(dot(topic.color),el('span',topic.name),el('small',topic.group,'ui-label'));
  const words=el('span',null,'tracker-row-name');words.append(el('span','직접 입력'));manual.append(words);
  list.append(manual,...sources.filter(s=>s.category_id===topic.id&&s.state!=='closed').map(s=>sourceRow(topic,s)));
  const more=button('+ 트래커',{small:true,onClick:()=>void open(topic)});
  more.dataset.add=topic.id;more.setAttribute('aria-label',topic.name+'에 트래커 추가');
  box.append(head,list,more);return box;
 }
 // topics: [{id,name,group,color}]
 function draw(next){
  topics=next;
  element.replaceChildren(...(!ready?[]:topics.length?topics.map(topicCard):[empty('아직 주제가 없어요.')]));
 }
 return {element,draw,load,close:box.close,popup:box.element};
}
