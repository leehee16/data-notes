import test from 'node:test';
import assert from 'node:assert/strict';
import { runParcelBatch } from './run-parcel-worker.mjs';
import { processParcel } from '../lib/parcel-worker.mjs';
import { createDeliveryTracker } from '../lib/parcel-delivery-tracker.mjs';

const ids = ['kr.cjlogistics', 'kr.hanjin', 'kr.lotte', 'kr.logen', 'kr.epost'];
const number = '999999999999';
const job = { id: 'job-1', lease: 'lease-1', state: 'searching', number };
const credentials = { clientId: 'test-client', clientSecret: 'test-secret' };
const env = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_testing',
  DELIVERY_TRACKER_CLIENT_ID: credentials.clientId, DELIVERY_TRACKER_CLIENT_SECRET: credentials.clientSecret };
const event = { time: '2026-12-18T12:00:00+09:00', status: { code: 'DELIVERED', name: '배달완료' },
  description: 'private phone or recipient' };
const match = { data: { track: {
  trackingNumber: number, lastEvent: event, events: { edges: [{ node: event }] },
  recipient: { name: 'private recipient' },
} } };
const miss = { data: { track: null }, errors: [{ extensions: { code: 'NOT_FOUND' }, path: ['track'] }] };

test('a number-only job is claimed, five carriers checked, and real matches sent to finish RPC', async () => {
  const seen = []; const writes = []; let claims = 0;
  const fetcher = async (input, init) => {
    const url = new URL(input);
    if (url.hostname === 'example.supabase.co') {
      assert.equal(init.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
      if (url.pathname.endsWith('parcel_claim')) return Response.json(claims++ ? [] : [job]);
      writes.push(JSON.parse(init.body)); return Response.json(true);
    }
    assert.equal(url.hostname, 'apis.tracker.delivery');
    assert.equal(init.headers.authorization, 'TRACKQL-API-KEY test-client:test-secret');
    const { variables, query } = JSON.parse(init.body);
    assert.equal(variables.trackingNumber, number);
    assert.doesNotMatch(query, /recipient|sender|description|contact|location/);
    seen.push(variables.carrierId);
    return Response.json(variables.carrierId === ids[0] ? match : miss);
  };
  assert.equal(await runParcelBatch(env, fetcher), 1);
  assert.deepEqual(seen, ids);
  assert.deepEqual(writes, [{ p_id: 'job-1', p_lease: 'lease-1', p_kind: 'round',
    p_matches: [{ key: ids[0], label: 'CJ대한통운', delivered: true,
      events: [{ at: '2026-12-18T03:00:00.000Z', status: '배달완료' }] }] }]);
});

test('two verified carriers both go to the choice step', async () => {
  const adapters = createDeliveryTracker({ ...credentials, fetcher: async (_, init) =>
    Response.json(ids.slice(0, 2).includes(JSON.parse(init.body).variables.carrierId) ? match : miss) });
  const result = await processParcel(job, adapters);
  assert.deepEqual(result.p_matches.map(hit => hit.key), ids.slice(0, 2));
});

test('partial provider outage does not incorrectly confirm an apparent unique match', async () => {
  const adapters = createDeliveryTracker({ ...credentials, fetcher: async (_, init) => {
    const { variables } = JSON.parse(init.body);
    if (variables.carrierId === ids[0]) return Response.json(match);
    if (variables.carrierId === ids[1]) return new Response(null, { status: 429 });
    return Response.json(miss);
  } });
  assert.deepEqual(await processParcel(job, adapters), { p_kind: 'incomplete', p_matches: [] });
});

test('missing provider key performs no DB claims', async () => {
  await assert.rejects(runParcelBatch({ ...env, DELIVERY_TRACKER_CLIENT_SECRET: '' }, async () => {
    throw new Error('HTTP should not be called');
  }), /Missing Delivery Tracker credentials/);
});

test('all five explicit misses stay distinct from provider errors or undated scans', async () => {
  const make = fetcher => createDeliveryTracker({ ...credentials, fetcher });
  assert.deepEqual(await processParcel(job, make(async () => Response.json(miss))), { p_kind: 'round', p_matches: [] });
  assert.equal((await processParcel(job, make(async () =>
    Response.json({ data: { track: null }, errors: [{ path: ['track'], extensions: { code: 'INTERNAL' } }] })
  ))).p_kind, 'incomplete');
  assert.equal((await processParcel(job, make(async () =>
    Response.json({ data: { track: { trackingNumber: number, lastEvent: { status: event.status } } } })
  ))).p_kind, 'incomplete');
});
