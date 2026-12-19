// Same format as the AI usage card above it: month. day. HH:mm in KST.
const UTC = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
// The n8n collector runs every 5 minutes; other sources (systemd timers) report once per run, often daily.
const staleAfter = source => (source === 'home-n8n' ? 30 : 26 * 60) * 60000;
const label = {success:'성공',error:'실패',crashed:'중단',running:'진행 중',waiting:'대기',new:'시작 대기',canceled:'취소'};
function stamp(value){const time=Date.parse(value);return Number.isFinite(time)?UTC.format(time):'기록 없음';}
function el(tag,value,cls){const node=document.createElement(tag);if(value!==undefined&&value!==null)node.textContent=value;if(cls)node.className=cls;return node;}
function option(parent,value,text){const item=el('option',text);item.value=value;parent.append(item);}
export function mountPipelineMonitor(client, owner, active) {
 const box=el('section',null,'workspace-section pipeline-monitor');
 const heading=el('h2','자동화 작업'), health=el('p',null,'pipeline-note'), list=el('div'), detail=el('div'), filter=el('select'), prev=el('button','이전'), next=el('button','다음'), refresh=el('button','다시 읽기');
 const sourceState=el('p',null,'pipeline-note');sourceState.setAttribute('role','status');
 const controls=el('div');controls.className='pipeline-controls';filter.className='control';filter.setAttribute('aria-label','워크플로 상태');health.setAttribute('role','status');detail.setAttribute('aria-live','polite');detail.className='pipeline-detail';
 for(const [v,t] of [['all','전체'],['on','활성'],['off','비활성']])option(filter,v,t);
 for(const b of [prev,next,refresh]){b.type='button';b.className='button';}
 controls.append(filter,prev,next,refresh);box.append(heading,sourceState,controls,health,list,detail);
 let page=0, listSeq=0, detailSeq=0, selected=null, listAbort, detailAbort;
 const size=20;
 function unique(row){return JSON.stringify([row.source_id,row.workflow_id]);}
 async function load(){
  if(!active())return;
  listAbort?.abort();const signal=(listAbort=new AbortController()).signal;
  const seq=++listSeq;
  prev.disabled=true;next.disabled=true;health.textContent='워크플로 목록을 읽고 있습니다.';
  try{
   let query=client.from('pipeline_inventory').select('source_id,workflow_id,name,active,synced_at').eq('owner_id',owner).eq('present',true);
   if(filter.value!=='all')query=query.eq('active',filter.value==='on');
   const [{data,error},sources]=await Promise.all([
    query.order('name').order('source_id').order('workflow_id').range(page*size,(page+1)*size).abortSignal(signal),
    client.from('pipeline_sync_sources').select('source_id,last_seen_at,last_full_scan_at').eq('owner_id',owner).order('source_id').limit(100).abortSignal(signal)
   ]);
   if(seq!==listSeq||!active())return;
   if(sources.error)sourceState.textContent='수집기 상태 확인 실패';
   else if(!sources.data?.length)sourceState.textContent='수집기 첫 연결 대기: 아직 동기화 기록이 없습니다.';
   else {
    const stale=sources.data.filter(s=>Date.now()-Date.parse(s.last_seen_at)>staleAfter(s.source_id)).length;
    const last=sources.data.reduce((a,s)=>!a||Date.parse(s.last_seen_at)>Date.parse(a)?s.last_seen_at:a,null);
    sourceState.textContent='연결 '+sources.data.length+'개 · 마지막 수집 '+stamp(last)+(stale?' · 수집 지연 '+stale+'개':'');
   }
   if(error)throw error;
   const rows=data??[];
   list.replaceChildren();prev.disabled=page===0;next.disabled=rows.length<=size;
   if(!rows.length){health.textContent=page===0?'이 범위에 동기화된 워크플로가 없습니다.':'이 페이지에 워크플로가 없습니다.';return;}
   health.textContent=(page+1)+'페이지 · 마지막 목록 동기화 '+stamp(rows.reduce((a,b)=>Date.parse(a)>Date.parse(b.synced_at)?a:b.synced_at,null));
   const ul=el('ul');ul.className='pipeline-workflows';
   for(const row of rows.slice(0,size)){
    const li=el('li'),button=el('button',row.name),state=el('span',row.active?'활성':'비활성','pipeline-state');state.dataset.active=String(row.active);
    button.type='button';button.className='pipeline-workflow';button.setAttribute('aria-pressed',String(selected===unique(row)));button.onclick=()=>{for(const b of ul.querySelectorAll('button'))b.setAttribute('aria-pressed','false');button.setAttribute('aria-pressed','true');void open(row);};li.append(button,state);ul.append(li);
   }
   list.append(ul);
  }catch{if(seq===listSeq&&active()){health.textContent='n8n 관제 목록을 읽지 못했습니다. 다시 읽기로 확인해 주세요.';prev.disabled=page===0;}}
 }
 async function open(row){
  if(!active())return;selected=unique(row);
  detailAbort?.abort();const signal=(detailAbort=new AbortController()).signal;
  const seq=++detailSeq;
  detail.replaceChildren(el('h3',row.name),el('p','실행과 단계 정보를 읽고 있습니다.'));
  const apply=(table,columns)=>client.from(table).select(columns).eq('owner_id',owner).eq('source_id',row.source_id).eq('workflow_id',row.workflow_id);
  const safe=async q=>{try{return await q.abortSignal(signal);}catch{return {error:true};}};
  const [def,runs]=await Promise.all([safe(apply('pipeline_inventory','nodes,edges').maybeSingle()),safe(apply('pipeline_run_history','execution_id,status,started_at,stopped_at,mode').order('started_at',{ascending:false,nullsFirst:false}).order('execution_id',{ascending:false}).limit(20))]);
  if(seq!==detailSeq||!active())return;
  detail.replaceChildren(el('h3',row.name),el('p',row.active?'활성 워크플로':'비활성 워크플로'));
  const last=runs.data?.[0];
  detail.append(el('p','최근 실행: '+(last?(label[last.status]??'알 수 없음'):runs.error?'조회 실패':'기록 없음')));
  const graph=el('details');graph.append(el('summary','단계 연결'));
  const nodes=Array.isArray(def.data?.nodes)?def.data.nodes:[];
  const map=new Map(nodes.filter(x=>typeof x?.id==='string').map(x=>[x.id,typeof x.name==='string'?x.name:typeof x.type==='string'?x.type:x.id]));
  const edges=Array.isArray(def.data?.edges)?def.data.edges:[];
  const links=el('ul');for(const edge of edges)if(map.has(edge?.from)&&map.has(edge?.to))links.append(el('li',map.get(edge.from)+' → '+map.get(edge.to)));
  if(!links.children.length)for(const name of map.values())links.append(el('li',name));
  graph.append(links.children.length?links:el('p',def.error?'단계 정보를 읽지 못했습니다.':'저장된 단계 없음'));detail.append(graph,el('h4','최근 실행 · KST'));
  if(!runs.data?.length){detail.append(el('p',runs.error?'실행 기록을 읽지 못했습니다.':'저장된 실행 기록 없음'));return;}
  const history=el('ul');history.className='pipeline-runs';
  for(const run of runs.data){
   const item=el('li'),pct=el('details');pct.append(el('summary',(label[run.status]??'알 수 없음')+' · '+stamp(run.started_at)));
   const elapsed=Date.parse(run.stopped_at)-Date.parse(run.started_at);
   pct.append(el('p','실행 ID: '+run.execution_id),el('p','종료: '+stamp(run.stopped_at)),el('p','소요 시간: '+(Number.isFinite(elapsed)&&elapsed>=0?Math.round(elapsed/1000)+'초':'미측정')),el('p','실행 방식: '+(run.mode??'미확인')));item.append(pct);history.append(item);
  }
  detail.append(history);
 }
 filter.onchange=()=>{page=0;void load();};prev.onclick=()=>{if(page>0){page--;void load();}};next.onclick=()=>{page++;void load();};refresh.onclick=()=>void load();
 void load();return {element:box,dispose(){listAbort?.abort();detailAbort?.abort();}};
}
