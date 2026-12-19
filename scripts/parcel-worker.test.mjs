import test from 'node:test';
import assert from 'node:assert/strict';
import {processParcel,runParcelJob} from '../lib/parcel-worker.mjs';

const hit={key:'taekbae:cj',label:'CJ',events:[{at:'2026-12-18',status:'접수'}]};
test('cannot complete a round containing duplicate candidate keys or results with no evidence',async()=>{
  for(const matches of [[hit,hit],[{...hit,events:[]}]]){
    assert.equal((await processParcel({number:'123456789012'},{
      discover:async()=>({status:'match',matches}),
    })).p_kind,'incomplete');
  }
});
test('does not accept tracking result from a different carrier',async()=>{
  const job={state:'tracking',candidates:[hit],selected_key:hit.key,number:'123456789012'};
  assert.equal((await processParcel(job,{track:async()=>({status:'match',match:{...hit,key:'taekbae:lotte'}})})).p_kind,'incomplete');
});
test('an empty queue does not call any provider',async()=>{
  const db={rpc:async name=>{assert.equal(name,'parcel_claim');return {data:[]};}};
  assert.equal(await runParcelJob(db,{discover:()=>assert.fail('unexpected provider call')}),false);
});
