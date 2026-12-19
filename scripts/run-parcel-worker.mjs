import { pathToFileURL } from 'node:url';
import { createDeliveryTracker } from '../lib/parcel-delivery-tracker.mjs';
import { runParcelJob } from '../lib/parcel-worker.mjs';

export function createParcelDb({ url, key, fetcher = fetch } = {}) {
  if (!url || !key || !(key.startsWith('sb_secret_') || key.startsWith('eyJ'))) {
    throw new Error('Missing server-side Supabase configuration');
  }
  const origin = new URL(url);
  if (origin.protocol !== 'https:' || origin.username || origin.password) throw new Error('Invalid Supabase URL');
  return {
    async rpc(name, args = {}) {
      if (!['parcel_claim', 'parcel_finish'].includes(name)) throw new Error('Unknown parcel operation');
      const headers = { apikey: key, 'content-type': 'application/json' };
      if (!key.startsWith('sb_secret_')) headers.authorization = `Bearer ${key}`;
      const result = await fetcher(new URL('/rest/v1/rpc/' + name, origin), {
        method: 'POST', headers, redirect: 'error', signal: AbortSignal.timeout(12000),
        body: JSON.stringify(args),
      });
      return result.ok ? { data: await result.json() } : { error: new Error(`${name} HTTP ${result.status}`) };
    },
  };
}

export async function runParcelBatch(env = process.env, fetcher = fetch) {
  const adapters = createDeliveryTracker({
    clientId: env.DELIVERY_TRACKER_CLIENT_ID, clientSecret: env.DELIVERY_TRACKER_CLIENT_SECRET, fetcher,
  });
  const db = createParcelDb({ url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY, fetcher });
  // One lease at a time; five 15 s lookups + RPC calls fit within the 5 min lease.
  let processed = 0;
  while (processed < 10 && await runParcelJob(db, adapters)) processed++;
  return processed;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { console.log(JSON.stringify({ processed: await runParcelBatch() })); }
  catch {
    console.error('Parcel worker failed. Check private configuration and provider or database connectivity.');
    process.exitCode = 1;
  }
}
