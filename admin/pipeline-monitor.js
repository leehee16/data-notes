// Reads pipeline jobs of every source for the collection list, and one job's detail.
const UTC = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const label = {success:'성공',error:'실패',crashed:'중단',running:'진행 중',waiting:'대기',new:'시작 대기',canceled:'취소'};
function stamp(value){const time=Date.parse(value);return Number.isFinite(time)?UTC.format(time):'기록 없음';}
function el(tag,value){const node=document.createElement(tag);if(value!==undefined&&value!==null)node.textContent=value;return node;}

// Inventory, each job's newest run and each source's last report. The newest run is
// read per job so a frequent job cannot push a daily one out of a shared page.
export async function readPipelineStatus(client, owner, signal) {
  const [inventory, sources] = await Promise.all([
    client.from('pipeline_inventory').select('source_id,workflow_id,name,active,expected_every_minutes')
      .eq('owner_id',owner).eq('present',true).order('name').order('source_id').order('workflow_id').limit(100).abortSignal(signal),
    client.from('pipeline_sync_sources').select('source_id,last_seen_at').eq('owner_id',owner).limit(100).abortSignal(signal),
  ]);
  if (inventory.error) throw inventory.error;
  if (sources.error) throw sources.error;
  const rows = inventory.data ?? [];
  const history = row => client.from('pipeline_run_history')
    .select('status,started_at,stopped_at').eq('owner_id',owner).eq('source_id',row.source_id).eq('workflow_id',row.workflow_id);
  // 작업마다 최근 실행 하나와 마지막 성공 하나를 함께 읽는다.
  const runs = await Promise.all(rows.map(row => Promise.all([
    history(row).order('started_at',{ascending:false,nullsFirst:false}).limit(1).abortSignal(signal),
    history(row).eq('status','success').order('started_at',{ascending:false,nullsFirst:false}).limit(1).abortSignal(signal),
  ])));
  const latest = new Map(), lastSuccess = new Map();
  runs.forEach(([result, success], index) => {
    if (result.error) throw result.error;
    if (success.error) throw success.error;
    const key = rows[index].source_id + '\u0000' + rows[index].workflow_id;
    if (result.data?.[0]) latest.set(key, result.data[0]);
    if (success.data?.[0]) lastSuccess.set(key, success.data[0]);
  });
  return {inventory:rows, latest, lastSuccess, syncSources:sources.data ?? []};
}

// Fills `detail` with one job's steps and recent runs. Returns an abort function.
export function openPipelineDetail(client, owner, row, detail, active) {
  const controller = new AbortController();
  const signal = controller.signal;
  void (async () => {
    detail.replaceChildren(el('h3',row.name),el('p','실행과 단계 정보를 읽고 있습니다.'));
    const apply=(table,columns)=>client.from(table).select(columns).eq('owner_id',owner).eq('source_id',row.source_id).eq('workflow_id',row.workflow_id);
    const safe=async q=>{try{return await q.abortSignal(signal);}catch{return {error:true};}};
    const [def,runs]=await Promise.all([safe(apply('pipeline_inventory','nodes,edges').maybeSingle()),safe(apply('pipeline_run_history','execution_id,status,started_at,stopped_at,mode').order('started_at',{ascending:false,nullsFirst:false}).order('execution_id',{ascending:false}).limit(20))]);
    if(signal.aborted||!active())return;
    detail.replaceChildren(el('h3',row.name));
    const nodes=Array.isArray(def.data?.nodes)?def.data.nodes:[];
    const map=new Map(nodes.filter(x=>typeof x?.id==='string').map(x=>[x.id,typeof x.name==='string'?x.name:typeof x.type==='string'?x.type:x.id]));
    const edges=Array.isArray(def.data?.edges)?def.data.edges:[];
    const links=el('ul');for(const edge of edges)if(map.has(edge?.from)&&map.has(edge?.to))links.append(el('li',map.get(edge.from)+' → '+map.get(edge.to)));
    if(!links.children.length)for(const name of map.values())links.append(el('li',name));
    if(links.children.length){const graph=el('details');graph.append(el('summary','단계 연결'),links);detail.append(graph);}
    detail.append(el('h4','최근 실행 · KST'));
    if(!runs.data?.length){detail.append(el('p',runs.error?'실행 기록을 읽지 못했습니다.':'저장된 실행 기록 없음'));return;}
    const history=el('ul');history.className='pipeline-runs';
    for(const run of runs.data){
      const item=el('li'),pct=el('details');pct.append(el('summary',(label[run.status]??'알 수 없음')+' · '+stamp(run.started_at)));
      const elapsed=Date.parse(run.stopped_at)-Date.parse(run.started_at);
      pct.append(el('p','실행 ID: '+run.execution_id),el('p','종료: '+stamp(run.stopped_at)),el('p','소요 시간: '+(Number.isFinite(elapsed)&&elapsed>=0?Math.round(elapsed/1000)+'초':'미측정')),el('p','실행 방식: '+(run.mode??'미확인')));item.append(pct);history.append(item);
    }
    detail.append(history);
  })();
  return () => controller.abort();
}
