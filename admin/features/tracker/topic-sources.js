// 주제(tracker.categories 한 줄)에 데이터 트래커를 붙이는 창. 붙인 트래커 하나는 tracker.sources 한 줄이고 지우지 않는다.
// 직접 입력은 모든 주제에 있어 줄로 적지 않는다. 켜고 끄기는 주제 창(topic-popup.js)에 있다.
// 결제 이름은 hojin-dw 읽기 함수 timeline이 주는 결제에서 모은다. gold.event.event_name과 같은 값(가게 이름, 없으면 받는 곳)이다.
import {button,el,field,pick} from '../../design/ui.js';
import {popup} from '../../design/popup.js';
import {paymentNames} from './topic-names.js';

const DW='https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/timeline';
const KINDS=[['payment','결제']];
export const kindLabel=Object.fromEntries(KINDS);

// save(work): work를 돌리고 다시 읽은 뒤 성공 여부를 준다.
export function sourceAdder({client,signal,notice,today,save}){
 let names=null,adding=null;
 const from=()=>client.schema('tracker').from('sources');
 const check=res=>{if(res.error)throw res.error;return res.data??[]};
 const attached=(kindName,name)=>adding?.sources.find(s=>s.event_kind===kindName&&s.event_name===name);

 const kind=pick(KINDS),name=pick([]),past=el('input'),pastLabel=el('label',null,'ui-check');
 past.type='checkbox';pastLabel.append(past,'지난 기록도 채우기');
 const box=popup({changed:()=>Boolean(name.value)||!past.checked,onSubmit:add,onClose(){adding=null;notice.clear('bad')}});
 box.body.append(field('데이터',kind),field('이름',name),pastLabel);
 box.foot.append(button('취소',{onClick:box.requestClose}),button('추가',{primary:true,submit:true}));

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
  for(const option of name.options){const source=attached(kind.value,option.value);option.disabled=Boolean(source)&&source.state!=='closed'}
  name.value='';
 }
 // topic: {id,name}, sources: 그 주제에 붙인 줄
 async function open(topic,sources){
  adding={topic,sources};past.checked=true;fillNames();
  box.heading.textContent=topic.name+' 트래커 추가';
  if(!box.element.open)document.body.append(box.element); // 뒤에 연 창이 위에 오게
  box.open(name);
  if(names)return;
  try{names=await readNames();if(adding)fillNames()}
  catch{if(!signal.aborted&&adding)notice.bad('결제 이름을 불러오지 못했어요. 창을 닫고 다시 열어 주세요.')}
 }
 async function add(){
  if(!adding)return;
  if(!name.value){notice.bad('이름을 골라 주세요.');name.focus();return}
  const {topic}=adding,values={starts_on:past.checked?null:today,state:'on'},closed=attached(kind.value,name.value);
  const row={category_id:topic.id,event_kind:kind.value,event_name:name.value};
  box.setBusy(true);notice.busy('저장 중…');
  const ok=await save(async()=>check(await(closed
   ?from().update(values).eq('source_id',closed.source_id).select('source_id').single().abortSignal(signal)
   :from().insert({...row,...values}).abortSignal(signal))));
  box.setBusy(false);
  if(ok){box.close();notice.ok('저장했어요.')}
 }
 return {open,close(){box.close();box.element.remove()}};
}
