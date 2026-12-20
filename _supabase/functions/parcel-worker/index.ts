// Parcel queue worker, run inside hojin-apps so no server key leaves Supabase.
// Called every minute by pg_cron (migration parcel_worker_schedule). Each call claims
// due rows one at a time through parcel_claim/parcel_finish and stops well before the
// 5-minute lease. Needs one edge function secret: TAEKBAE_API_KEY.
import { createTaekbae } from '../../../lib/parcel-taekbae.mjs';
import { runParcelJob } from '../../../lib/parcel-worker.mjs';

const url = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const db = {
  async rpc(name: string, args: Record<string, unknown> = {}) {
    if (!['parcel_claim', 'parcel_finish'].includes(name)) throw new Error('Unknown parcel operation');
    const res = await fetch(new URL('/rest/v1/rpc/' + name, url), {
      method: 'POST',
      headers: { apikey: serviceKey, authorization: 'Bearer ' + serviceKey, 'content-type': 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(12000), body: JSON.stringify(args),
    });
    return res.ok ? { data: await res.json() } : { error: new Error(`${name} HTTP ${res.status}`) };
  },
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const apiKey = Deno.env.get('TAEKBAE_API_KEY');
  if (!apiKey?.trim()) return Response.json({ ok: false, error: 'missing_taekbae_key' }, { status: 503 });
  if (!url || !serviceKey) return Response.json({ ok: false, error: 'missing_supabase_env' }, { status: 503 });
  const adapters = createTaekbae({ apiKey });
  const deadline = Date.now() + 90_000;
  let processed = 0;
  try {
    while (processed < 10 && Date.now() < deadline && await runParcelJob(db, adapters)) processed++;
    return Response.json({ ok: true, processed });
  } catch {
    // Never echo provider or DB bodies: they can carry tracking details.
    return Response.json({ ok: false, processed, error: 'worker_failed' }, { status: 500 });
  }
});
