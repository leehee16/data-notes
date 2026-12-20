function el(tag,text){const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;}
const kst=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'});
function displayTime(at){if(!at)return '';return /^\d{4}-\d{2}-\d{2}$/.test(at)?at:Number.isFinite(Date.parse(at))?kst.format(new Date(at)):'';}
const states={searching:'탐색 중',choose:'택배사 확인 필요',confirmed:'확인됨',tracking:'추적 중',delivered:'배송 완료',closed:'추적 종료',unresolved:'미확인'};
export function mountParcelTracker(client){
 let waiting=false,loading=false,refreshAgain=false;
 const controller=new AbortController(),root=el('section'),form=el('form'), list=el('div'), status=el('p');
 root.className='parcel-tracker workspace-section'; form.className='parcel-form'; list.className='parcel-list'; status.setAttribute('role','status');
 const input=el('input'), check=el('input'), label=el('label'), submit=el('button','조회'), refresh=el('button','새로고침');
 input.style.cssText='flex:1 1 13rem; min-width:0';
 input.setAttribute('aria-label','운송장번호');input.placeholder='운송장번호';input.className='control';input.required=true;input.maxLength=56;
 check.type='checkbox';check.checked=true;label.className='parcel-autostart';label.append(check,' 배송 완료까지 자동 추적');submit.className='button';refresh.className='button';refresh.type='button';
 form.append(input,submit,label,refresh);root.append(el('h1','택배 추적'),form,status,list);
 const run=async(op)=>{try{const r=await op;if(r.error)throw r.error;return r.data;}catch(e){if(!controller.signal.aborted)status.textContent='처리하지 못했습니다. 저장소 연결 또는 번호를 확인해 주세요.';throw e;}};
 async function load(){
  if(controller.signal.aborted)return;
  if(loading){refreshAgain=true;return;}
  loading=true;
  try{
   const records=await run(client.from('parcel_lookups').select('id,number,state,candidates,selected_key,last_error').order('created_at',{ascending:false}).limit(50).abortSignal(controller.signal));
   if(controller.signal.aborted)return;
   waiting=records.some(row=>row.state==='searching'||row.state==='tracking');
   list.replaceChildren(...(records.length?records.map(render):[Object.assign(el('p','등록한 택배가 없습니다. 송장번호를 넣고 조회하면 여기에 나타납니다.'),{className:'workspace-empty'})]));
  }catch{} finally{loading=false;if(refreshAgain){refreshAgain=false;void load();}}
 }
 function render(row){
  const box=el('article');box.className='workspace-card';box.append(el('h2',row.number),el('p',states[row.state]??'상태 미확인'));
  if(row.last_error==='awaiting_worker'&&row.state==='searching')box.append(el('p','번호를 저장했어요. 자동 조회 결과를 기다리는 중입니다.'));
  else if(row.last_error==='provider_incomplete'&&row.state==='searching')box.append(el('p','택배사를 아직 확인하지 못했어요. 자동으로 다시 조회합니다.'));
  else if(row.last_error==='unsupported_number')box.append(el('p','이 번호는 택배넷 조회 형식이 아니에요. 운송장번호를 확인해 주세요.'));
  else if(row.state==='searching')box.append(el('p','배송 기록이 아직 없어요. 자동으로 다시 조회합니다.'));
  async function choose(key){try{await run(client.rpc('parcel_choose',{p_id:row.id,p_key:key}).abortSignal(controller.signal));await load();}catch{}}
  if(row.state==='choose')for(const hit of row.candidates){const b=el('button',hit.label);b.className='button';b.onclick=()=>choose(hit.key);box.append(b);}
  const selected=row.candidates.find(x=>x.key===row.selected_key);
  if(selected){
   const terminalLabel={returned:'반송',cancelled:'취소'};
   box.append(el('p',[selected.label,terminalLabel[selected.status]].filter(Boolean).join(' · ')));
   if(selected.observedAt)box.append(el('small','택배사 확인: '+displayTime(selected.observedAt)));
   const entries=el('ul');
   for(const e of [...(selected.events??[])].sort((a,b)=>String(b.at).localeCompare(String(a.at))))entries.append(el('li',[displayTime(e.at),e.status].filter(Boolean).join(' · ')));
   box.append(entries);
  }
  if(row.state==='confirmed'){const b=el('button','추적 시작');b.className='button';b.onclick=()=>choose(null);box.append(b);}
  if(row.state!=='choose'&&row.last_error!=='unsupported_number'){
   const details=el('details'), summary=el('summary','다른 택배사로 조회'), form=el('form'), carrier=el('input'), btn=el('button','다시 조회'), docs=el('a','택배사 코드 보기');
   carrier.className='control'; carrier.setAttribute('aria-label','택배사 코드'); carrier.placeholder='택배사 코드 (예: coupang)';carrier.maxLength=40;
   docs.href='https://taekbae.net/docs/api/tracking/carriers';docs.target='_blank';docs.rel='noopener noreferrer';
   btn.className='button';form.append(carrier,btn);form.onsubmit=async e=>{
    e.preventDefault();const key=carrier.value.trim().toLowerCase();
    if((key&&!/^[a-z][a-z0-9_-]{0,39}$/.test(key))||(!key&&row.state!=='unresolved')){status.textContent='택배사 코드를 입력해 주세요.';return;}
    btn.disabled=true;
    try{await run(client.rpc('parcel_retry',{p_id:row.id,p_carrier:key||null}).abortSignal(controller.signal));await load();}
    catch{if(!controller.signal.aborted)status.textContent='조회 중이면 잠시 뒤 다시 시도해 주세요.';}
    finally{btn.disabled=false;}
   };
   details.append(summary,form,docs);box.append(details);
  }
  return box;
 }
 form.onsubmit=async e=>{
  e.preventDefault();status.textContent='';const number=input.value.trim().replace(/[ -]/g,'').toUpperCase();
  if(!/^[A-Z0-9]{8,20}$/.test(number)||!/[0-9]/.test(number)||/^P[0-9]+$/.test(number)){status.textContent='숫자를 포함한 8~20자 운송장번호를 입력해 주세요.';return;}
  submit.disabled=true;
  try{const {error}=await client.from('parcel_lookups').insert({number,auto_track:check.checked}).abortSignal(controller.signal);
   if(error&&error.code!=='23505')throw error;
   status.textContent=error?'이미 등록한 번호입니다.':'번호를 등록했습니다.';input.value='';await load();
  }catch{if(!controller.signal.aborted)status.textContent='번호를 저장하지 못했습니다. 다시 시도해 주세요.';}
  finally{submit.disabled=false;}
 };
 refresh.onclick=load;void load();
 const timer=setInterval(()=>{if(waiting&&!document.hidden&&!list.querySelector('details[open]')&&!list.contains(document.activeElement))void load();},15000);
 return {element:root,dispose(){clearInterval(timer);controller.abort();}};
}
