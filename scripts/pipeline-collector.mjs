import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const id = x => /^[\w.:~-]{1,150}$/.test(String(x ?? '')) ? String(x) : null;
const label = x => String(x ?? '').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim().slice(0,120);
const iso = x => typeof x === 'string' && Number.isFinite(Date.parse(x)) ? new Date(x).toISOString() : null;
const statuses=new Set(['new','running','success','error','waiting','canceled','crashed','unknown']);
const modes=new Set(['manual','trigger','webhook','retry','integrated','error','internal','cli','evaluation','retry']);

export function workflowRow(w){
  const workflow_id=id(w?.id);
  if(!workflow_id || typeof w.active!=='boolean') throw new Error('invalid workflow metadata');
  const nodes=[], edges=[], names=new Map(), ids=new Set();
  const incoming=Array.isArray(w.nodes) ? w.nodes.slice(0,150) : [];
  for(const n of incoming){
    const key=id(n?.id),type=id(n?.type);
    if(!key || !type || ids.has(key)) continue;
    ids.add(key); names.set(n.name,key); nodes.push({id:key,type});
  }
  const connections=w.connections && typeof w.connections==='object' ? w.connections : {};
  const seen=new Set();
  for(const [name,streams] of Object.entries(connections)){
    const from=names.get(name);
    if(!from || !streams || typeof streams!=='object') continue;
    for(const stream of Object.values(streams)){
      if(!Array.isArray(stream)) continue;
      for(const output of stream){
        if(!Array.isArray(output)) continue;
        for(const edge of output){
          const to=names.get(edge?.node);
          if(!to||seen.has(from+'|'+to)) continue;
          seen.add(from+'|'+to); edges.push({from,to});
          if(edges.length>=400) break;
        }
        if(edges.length>=400) break;
      }
      if(edges.length>=400) break;
    }
    if(edges.length>=400) break;
  }
  return {workflow_id,name:label(w.name)||'Untitled workflow',active:w.active,nodes,edges};
}
export function runRow(e){
  const execution_id=id(e?.id),workflow_id=id(e?.workflowId);
  if(!execution_id||!workflow_id) return null;
  return {execution_id,workflow_id,status:statuses.has(e.status)?e.status:'unknown',started_at:iso(e.startedAt),stopped_at:iso(e.stoppedAt),mode:modes.has(e.mode)?e.mode:null};
}
function apiBase(input, label, local){
  let u;
  try{u=new URL(input);}catch{throw new Error(label+' requires a valid base URL');}
  const loop=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
  if(u.username||u.password||u.search||u.hash||!(u.protocol==='https:'||(local&&loop&&u.protocol==='http:'))) throw new Error(label+' must use HTTPS or loopback HTTP (n8n only)');
  return u.href.replace(/\/+$/,'');
}
async function json(fetcher,url,init,deadline,max=12582912){
  const remaining=deadline-Date.now();
  if(remaining<=0) throw new Error('collector deadline exceeded');
  const response=await fetcher(url,{...init,redirect:'error',signal:AbortSignal.timeout(Math.min(remaining,12000))});
  if(!response.ok){await response.body?.cancel();throw new Error('upstream HTTP '+response.status);}
  const chunks=[]; let length=0;
  if(response.status===204)return null;
  if(!response.body)throw new Error('empty response');
  for await (const chunk of response.body){
    length+=chunk.byteLength;
    if(length>max)throw new Error('response too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function pages(fetcher,base,kind,headers,deadline,limit,params={}){
  const rows=[], seen=new Set();let cursor=null;
  for(let i=0;i<limit;i++){
    const u=new URL(base+'/api/v1/'+kind);
    u.search=new URLSearchParams({...params,limit:'100',...(cursor?{cursor}:{})});
    const body=await json(fetcher,u,{headers},deadline);
    if(!Array.isArray(body?.data)||!(body.nextCursor==null||typeof body.nextCursor==='string')) throw new Error('invalid n8n list envelope');
    rows.push(...body.data);
    cursor=body.nextCursor;
    if(!cursor)return {rows,complete:true};
    if(cursor.length>4096||seen.has(cursor))throw new Error('invalid continuation cursor');
    seen.add(cursor);
  }
  return {rows,complete:false};
}
async function writePsql(env,body,deadline){
  for(const key of ['PGHOST','PGDATABASE','PGUSER','PGPASSFILE']) if(!env[key])throw new Error('missing '+key+' for PostgreSQL writer');
  const timeout=deadline-Date.now();
  if(timeout<=0)throw new Error('collector deadline exceeded');
  const data=Buffer.from(JSON.stringify(body)).toString('base64');
  const sql="set statement_timeout='20s'; select public.pipeline_ingest("+
    "(v->>'p_account')::uuid,v->>'p_source',v->'p_inventory',v->'p_runs',(v->>'p_inventory_complete')::boolean,(v->>'p_observed_at')::timestamptz) "+
    "from (select convert_from(decode('"+data+"','base64'),'UTF8')::jsonb v) d;";
  await new Promise((resolve,reject)=>{
    const pgEnv={PATH:env.PATH??process.env.PATH,HOME:env.HOME??process.env.HOME,PGHOST:env.PGHOST,PGPORT:env.PGPORT??'5432',PGDATABASE:env.PGDATABASE,PGUSER:env.PGUSER,PGPASSFILE:env.PGPASSFILE,PGSSLMODE:'verify-full',PGSSLROOTCERT:env.PGSSLROOTCERT,PGCONNECT_TIMEOUT:'8'};
    const proc=spawn('psql',['-Xwq','-v','ON_ERROR_STOP=1'],{env:Object.fromEntries(Object.entries(pgEnv).filter(([,v])=>v!=null)),stdio:['pipe','ignore','ignore'],timeout});
    proc.once('error',()=>reject(new Error('PostgreSQL writer could not start')));
    proc.once('close',code=>code===0?resolve():reject(new Error('PostgreSQL writer rejected sync; check connection and EXECUTE grant')));
    proc.stdin.on('error',()=>{});proc.stdin.end(sql);
  });
}
export async function collect(env=process.env,fetcher=fetch){
  const {N8N_API_KEY,SUPABASE_WRITER_KEY,PIPELINE_OWNER_ID,PIPELINE_SOURCE_ID}=env;
  const psql=env.PIPELINE_WRITER==='psql';
  if(!N8N_API_KEY||(!psql&&!SUPABASE_WRITER_KEY))throw new Error('missing server credentials');
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(PIPELINE_OWNER_ID??'')||!id(PIPELINE_SOURCE_ID))throw new Error('invalid owner/source configuration');
  const n8n=apiBase(env.N8N_URL??'http://127.0.0.1:5678','N8N_URL',true);
  const db=psql?null:apiBase(env.SUPABASE_URL,'SUPABASE_URL',false);
  const deadline=Date.now()+90000, observed=new Date().toISOString();
  const headers={'X-N8N-API-KEY':N8N_API_KEY};
  const [inventory,runs]=await Promise.allSettled([
    pages(fetcher,n8n,'workflows',headers,deadline,10,{excludePinnedData:'true'}),
    pages(fetcher,n8n,'executions',headers,deadline,3,{includeData:'false'}),
  ]);
  if(inventory.status==='rejected')throw new Error('workflow inventory read failed; existing inventory preserved');
  const seenW=new Map(inventory.value.rows.map(w=>{const row=workflowRow(w);return [row.workflow_id,row]}));
  const seenR=new Map();
  if(runs.status==='fulfilled') for(const e of runs.value.rows){
    const row=runRow(e); if(row&&seenW.has(row.workflow_id))seenR.set(row.execution_id,row);
  }
  const body={p_account:PIPELINE_OWNER_ID,p_source:PIPELINE_SOURCE_ID,p_inventory:[...seenW.values()],p_runs:[...seenR.values()],p_inventory_complete:inventory.value.complete,p_observed_at:observed};
  const encoded=JSON.stringify(body);
  if(Buffer.byteLength(encoded)>5000000)throw new Error('collector payload exceeded 5 MB; existing inventory preserved');
  if(psql) await writePsql(env,body,deadline);
  else {
    const token=SUPABASE_WRITER_KEY.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+SUPABASE_WRITER_KEY};
    await json(fetcher,db+'/rest/v1/rpc/pipeline_ingest',{method:'POST',headers:{...token,apikey:SUPABASE_WRITER_KEY,'Content-Type':'application/json'},body:encoded},deadline,1000000);
  }
  return {workflows:seenW.size,runs:seenR.size,inventoryComplete:inventory.value.complete,executionReadOk:runs.status==='fulfilled',executionWindowCapped:runs.status==='fulfilled'&&!runs.value.complete};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  collect().then(result=>{
    console.log(JSON.stringify(result));
    if(!result.executionReadOk||!result.inventoryComplete)process.exitCode=1;
  },error=>{console.error('Pipeline sync failed:',error.message);process.exitCode=1;});
}
