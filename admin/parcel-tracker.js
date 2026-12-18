function el(tag,text){const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;}
const states={searching:'탐색 중',choose:'택배사 확인 필요',confirmed:'확인됨',tracking:'추적 중',delivered:'배송 완료',unresolved:'미확인'};
export function mountParcelTracker(client){
 const controller=new AbortController(),root=el('section'),form=el('form'), list=el('div'), status=el('p');
 root.className='parcel-tracker'; root.style.maxWidth='48rem'; form.style.cssText='display:flex; flex-wrap:wrap; align-items:center; gap:.6rem; margin:1rem 0'; list.style.cssText='display:grid; gap:1rem; overflow-wrap:anywhere'; status.setAttribute('role','status');
 const input=el('input'), check=el('input'), label=el('label'), submit=el('button','번호 등록'), refresh=el('button','새로고침');
 input.style.cssText='flex:1 1 13rem; min-width:0';
 input.setAttribute('aria-label','송장·화물 번호');input.placeholder='송장번호 또는 직구 화물 번호';input.className='control';input.required=true;input.maxLength=56;
 check.type='checkbox';label.append(check,' 찾으면 추적 시작');submit.className='button';refresh.className='button';refresh.type='button';
 form.append(input,submit,label,refresh);root.append(el('h1','택배 추적'),form,status,list);
 const run=async(op)=>{try{const r=await op;if(r.error)throw r.error;return r.data;}catch(e){if(!controller.signal.aborted)status.textContent='처리하지 못했습니다. 저장소 연결 또는 번호를 확인해 주세요.';throw e;}};
 async function load(){
  try{
   const records=await run(client.from('parcel_lookups').select('id,number,state,candidates,selected_key,last_error').order('created_at',{ascending:false}).limit(50).abortSignal(controller.signal));
   if(controller.signal.aborted)return;
   list.replaceChildren(...(records.length?records.map(render):[el('p','등록한 택배가 없습니다.')]));
  }catch{}
 }
 function render(row){
  const box=el('article');box.className='workspace-card';box.append(el('h2',row.number),el('p',states[row.state]));
  if(row.last_error==='awaiting_worker'&&row.state==='searching')box.append(el('p','서버 조회 연결 대기 중입니다.'));
  else if(row.last_error==='provider_incomplete'&&row.state==='searching')box.append(el('p','일부 조회 경로가 응답하지 않아 재확인합니다.'));
  async function choose(key){try{await run(client.rpc('parcel_choose',{p_id:row.id,p_key:key}).abortSignal(controller.signal));await load();}catch{}}
  if(row.state==='choose')for(const hit of row.candidates){const b=el('button',hit.label);b.className='button';b.onclick=()=>choose(hit.key);box.append(b);}
  const selected=row.candidates.find(x=>x.key===row.selected_key);
  if(selected){
   box.append(el('p',selected.label));const entries=el('ul');
   for(const e of [...(selected.events??[])].sort((a,b)=>String(b.at).localeCompare(String(a.at))))entries.append(el('li',[e.at,e.status,e.detail].filter(Boolean).join(' · ')));
   box.append(entries);
  }
  if(row.state==='confirmed'){const b=el('button','추적 시작');b.className='button';b.onclick=()=>choose(null);box.append(b);}
  return box;
 }
 form.onsubmit=async e=>{
  e.preventDefault();status.textContent='';const number=input.value.trim().replace(/[ -]/g,'').toUpperCase();
  if(!/^[A-Z0-9]{6,36}$/.test(number)||/^P[0-9]+$/.test(number)){status.textContent='개인통관고유부호가 아닌 송장번호나 화물관리번호를 입력하세요.';return;}
  submit.disabled=true;
  try{const {error}=await client.from('parcel_lookups').insert({number,auto_track:check.checked}).abortSignal(controller.signal);
   if(error&&error.code!=='23505')throw error;
   status.textContent=error?'이미 등록한 번호입니다.':'번호를 등록했습니다.';input.value='';await load();
  }catch{if(!controller.signal.aborted)status.textContent='번호를 저장하지 못했습니다. 다시 시도해 주세요.';}
  finally{submit.disabled=false;}
 };
 refresh.onclick=load;void load();
 return {element:root,dispose(){controller.abort();}};
}
