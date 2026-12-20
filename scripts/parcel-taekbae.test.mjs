import assert from 'node:assert/strict';
import test from 'node:test';
import { createTaekbae } from '../lib/parcel-taekbae.mjs';
import { processParcel } from '../lib/parcel-worker.mjs';
import { runParcelBatch } from './run-parcel-worker.mjs';

const number = 'TB123456789KR';
const response = (value, status = 200) => Response.json(value, { status });
const waybill = (carrier = 'cj', status = 'out_for_delivery') => ({
  tracking_number: number, carrier: { code: carrier, name: carrier === 'cj' ? 'CJ대한통운' : carrier },
  status: { code: status, is_final: ['delivered', 'returned', 'cancelled'].includes(status) },
  as_of: '2026-12-19T19:00:00+09:00', parties: { receiver: { name: 'no-store' } },
  events: [
    { stage: 'accepted', time_precision: 'date_only', occurred_at_raw: '2026-12-18 --:--' },
    { stage: 'linehaul', time_precision: 'exact', occurred_at: '2026-12-19T10:00:00+09:00', location: 'no-store', status_text: 'no-store' },
    { stage: status, time_precision: 'missing' },
  ],
});
const job = { id: 'job', lease: 'lease', number, state: 'searching' };
test('single automatic lookup sends only waybill and stores normalized carrier/events', async () => {
  let calls = 0;
  const adapter = createTaekbae({ apiKey: 'abc', fetcher: async (url, options) => {
    calls++;
    assert.equal(url.href, 'https://taekbae.net/v1/tracking/' + number);
    assert.equal(options.headers.authorization, 'Bearer abc');
    assert.equal(options.redirect, 'error');
    return response(waybill());
  }});
  const result = await processParcel(job, adapter);
  assert.equal(calls, 1);
  assert.equal(result.p_kind, 'round');
  const [hit] = result.p_matches;
  assert.equal(hit.label, 'CJ대한통운');
  assert.equal(hit.key, 'taekbae:cj');
  assert.equal(hit.observedAt, '2026-12-19T10:00:00.000Z');
  assert.deepEqual(hit.events, [
    { at: null, status: '배달 중' },
    { at: '2026-12-19T01:00:00.000Z', status: '간선 이동 중' },
    { at: '2026-12-18', status: '접수' },
  ]);
  assert.equal(JSON.stringify(result).includes('no-store'), false);
});

test('Coupang, AliExpress use the same API; explicit carrier only when supplied', async () => {
  for (const code of ['coupang', 'aliexpress']) {
    const a = createTaekbae({ apiKey: 'abc', fetcher: async url => {
      assert.equal(url.searchParams.get('carrier'), code);
      return response(waybill(code));
    }});
    assert.equal((await processParcel({...job, carrier_hint:code},a)).p_matches[0].key, 'taekbae:'+code);
  }
});
test('422 triggers a single dynamic batch; incomplete alternatives do not assert uniqueness', async () => {
  for (const [extra, kind, count] of [
    [waybill('coupang'), 'round', 2],
    [{ status:404,code:'tracking_number_not_found' }, 'round', 1],
    [{ status:503,code:'timeout' }, 'incomplete', 0],
  ]) {
    let requests = 0;
    const a=createTaekbae({apiKey:'abc',fetcher:async (url,options)=>{
      requests++;
      if(requests===1)return response({code:'carrier_not_detected',candidates:[{code:'cj'},{code:'coupang'}]},422);
      assert.equal(String(url),'https://taekbae.net/v1/tracking:batch');
      assert.deepEqual(JSON.parse(options.body),{items:[{tracking_number:number,carrier:'cj'},{tracking_number:number,carrier:'coupang'}]});
      return response({results:[waybill(),extra]});
    }});
    const result=await processParcel(job,a);
    assert.equal(requests,2);
    assert.equal(result.p_kind,kind);
    assert.equal(result.p_matches.length,count);
  }
});
test('distinguishes explicit missing, quota, old cached result, mismatch, and unsupported input', async () => {
  for (const [data,http,kind] of [
    [{code:'tracking_number_not_found'},404,'round'],
    [{code:'carrier_not_supported'},404,'incomplete'],
    [{code:'quota_exceeded'},429,'incomplete'],
    [{...waybill(),stale:true},200,'incomplete'],
    [{...waybill(),tracking_number:'XXX123456789'},200,'incomplete'],
  ]) {
    const a=createTaekbae({apiKey:'abc',fetcher:async()=>response(data,http)});
    assert.deepEqual(await processParcel(job,a),{p_kind:kind,p_matches:[]});
  }
  const a=createTaekbae({apiKey:'abc',fetcher:async()=>assert.fail('must not request personal customs ID')});
  assert.equal((await processParcel({...job,number:'P123456789012'},a)).p_kind,'unsupported');
});

test('follow-up requests selected carrier only and terminates return separately', async () => {
  const selected={key:'taekbae:cj',label:'CJ대한통운',observedAt:'2026-12-19T09:00:00.000Z',events:[{at:'2026-12-16',status:'접수'}]};
  for(const [status,wanted] of [['out_for_delivery','tracking_update'],['delivered','delivered'],['returned','closed'],['cancelled','closed']]){
    const a=createTaekbae({apiKey:'abc',fetcher:async url=>{
      assert.equal(url.searchParams.get('carrier'),'cj');
      return response(waybill('cj',status));
    }});
    const result=await processParcel({...job,state:'tracking',candidates:[selected],selected_key:selected.key},a);
    assert.equal(result.p_kind,wanted);
    assert.ok(result.p_matches[0].events.some(event=>event.at==='2026-12-16'));
    const older=await processParcel({...job,state:'tracking',selected_key:selected.key,candidates:[{...selected,observedAt:'2026-12-20T00:00:00.000Z'}]},a);
    assert.equal(older.p_kind,'incomplete');
  }
});
test('runner connects claim → Taekbae automatic discovery → leased completion', async () => {
  const paths=[];
  let claim=0;
  const count=await runParcelBatch({
    TAEKBAE_API_KEY:'parcel-secret',SUPABASE_URL:'https://db.example.com',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_database',
  },async (url,options)=>{
    paths.push(new URL(url).pathname);
    if(String(url).endsWith('/parcel_claim'))return response(claim++ ? [] : [job]);
    if(new URL(url).hostname==='taekbae.net'){
      assert.equal(options.headers.authorization,'Bearer parcel-secret');
      assert.equal(options.headers.apikey,undefined);
      return response(waybill('cj','delivered'));
    }
    assert.equal(options.headers.apikey,'sb_secret_database');
    const body=JSON.parse(options.body);
    assert.equal(body.p_id,'job');
    assert.equal(body.p_lease,'lease');
    assert.equal(body.p_kind,'round');
    assert.equal(body.p_matches[0].status,'delivered');
    return response(true);
  });
  assert.equal(count,1);
  assert.deepEqual(paths,['/rest/v1/rpc/parcel_claim','/v1/tracking/'+number,'/rest/v1/rpc/parcel_finish','/rest/v1/rpc/parcel_claim']);
});

test('missing provider key never touches database',async()=>{
  await assert.rejects(runParcelBatch({},async()=>assert.fail('unexpected outgoing request')),/Missing Taekbae API key/);
});
