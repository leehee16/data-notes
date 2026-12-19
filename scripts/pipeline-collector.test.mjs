import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {test} from 'node:test';
import {collect} from './pipeline-collector.mjs';
test('all workflows discovered, metadata only, two rounds idempotent, outage preserved',async t=>{
 const inventory=new Map(),runs=new Map();let added=false, fail=false, failExec=false, cap=false;
 const w=(id,active)=>({id,active,name:'Workflow '+id,nodes:[{id:'first',name:'Input',type:'n8n-nodes-base.manualTrigger',credentials:{token:'PRIVATE'},parameters:{token:'PRIVATE'}},{id:'second',name:'Save',type:'n8n-nodes-base.noOp'}],connections:{Input:{main:[[{node:'Save'}]]}}});
 const s=createServer(async(req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  const write=(status,v)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(v));};
  if(u.pathname.endsWith('/workflows')){
   assert.ok(!u.searchParams.has('tags')&&!u.searchParams.has('active'));
   if(fail)return write(503,{});
   if(cap){const n=Number(u.searchParams.get('cursor')??0);return write(200,{data:[w('partial-'+n,true)],nextCursor:String(n+1)});}
   return write(200,u.searchParams.has('cursor')?{data:[w('inactive',false),...(added?[w('new',true)]:[])],nextCursor:null}:{data:[w('first',true)],nextCursor:'two'});
  }
  if(u.pathname.endsWith('/executions')){
   assert.equal(u.searchParams.get('includeData'),'false');
   if(failExec)return write(503,{});
   return write(200,{data:[{id:'17',workflowId:'first',status:'success',data:{password:'PRIVATE'}}],nextCursor:null});
  }
  const bu=[];for await(const b of req)bu.push(b);
  const body=JSON.parse(Buffer.concat(bu));
  assert.equal(body.p_inventory_complete,!cap);
  assert.ok(!JSON.stringify(body).includes('PRIVATE'));
  for(const x of body.p_inventory)inventory.set(x.workflow_id,x);
  for(const x of body.p_runs)runs.set(x.execution_id,x);
  res.writeHead(204);res.end();
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>s.close());
 const local='http://127.0.0.1:'+s.address().port;
 const env={N8N_URL:local,N8N_API_KEY:'fixture',SUPABASE_URL:'https://mock.invalid',SUPABASE_WRITER_KEY:'fixture',PIPELINE_OWNER_ID:'11111111-1111-1111-1111-111111111111',PIPELINE_SOURCE_ID:'server'};
 const collector=()=>collect(env,(url,options)=>fetch(String(url).replace('https://mock.invalid',local),options));
 assert.equal((await collector()).workflows,2);assert.equal(inventory.get('inactive').active,false);
 assert.deepEqual(inventory.get('first').edges,[{from:'first',to:'second'}]);
 added=true;await collector();assert.ok(inventory.has('new'));assert.equal(runs.size,1);
 failExec=true;assert.equal((await collector()).executionReadOk,false);assert.equal(runs.size,1);
 fail=true;await assert.rejects(collector(),/inventory read failed/);assert.equal(inventory.size,3);
 fail=false;cap=true;assert.equal((await collector()).inventoryComplete,false);assert.ok(inventory.has('first'));
});
