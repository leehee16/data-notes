// 관제가 두 DB를 직접 읽는다: pg_cron 작업의 마지막 실행(job_run_details, http 작업은 마지막 pg_net 응답)과
// 수집 표의 마지막 기록 시각. hojin-apps는 rpc monitor_status, hojin-dw는 edge function monitor-status로 읽는다.
import { cadenceState } from './collection-sources.js';

const DW_URL = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/monitor-status';

function time(value) {
  const ts = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ts) ? ts : null;
}

// row: {key, kind:'job'|'table', name, active, status, ok, last_at, every_minutes}
export function dbMonitorRow(row, source, now = Date.now()) {
  const checkedAt = time(row.last_at);
  const every = Number.isInteger(row.every_minutes) ? row.every_minutes : null;
  let state;
  if (row.active === false) state = 'inactive';
  else if (row.kind === 'job' && row.status === 'running') state = 'running';
  else if (row.kind === 'job' && row.status && row.ok === false) state = 'failed';
  else if (checkedAt === null) state = 'missing';
  else if (every !== null) state = cadenceState(checkedAt, every, now);
  else state = row.kind === 'table' ? 'recorded' : 'ok';
  return {key:String(row.key), name:String(row.name), source, checkedAt, state, every, pipeline:null,
    detail:typeof row.detail === 'string' ? row.detail : ''};
}

async function readApps(client, signal) {
  const {data, error} = await client.rpc('monitor_status').abortSignal(signal);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

async function readDw(client, signal) {
  const {data} = await client.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('no session');
  const response = await fetch(DW_URL, {method:'POST', signal, cache:'no-store', headers:{Authorization:'Bearer ' + token}});
  if (!response.ok) throw new Error('monitor-status ' + response.status);
  const body = await response.json();
  return Array.isArray(body?.rows) ? body.rows : [];
}

// 한쪽이 실패해도 다른 쪽 줄은 보인다. failed에 읽지 못한 DB 이름이 들어간다.
export async function readDbMonitorRows(client, signal, now = Date.now()) {
  const [apps, dw] = await Promise.allSettled([readApps(client, signal), readDw(client, signal)]);
  const rows = [];
  const failed = [];
  if (apps.status === 'fulfilled') rows.push(...apps.value.map(r => dbMonitorRow(r, 'hojin-apps', now)));
  else failed.push('hojin-apps');
  if (dw.status === 'fulfilled') rows.push(...dw.value.map(r => dbMonitorRow(r, 'hojin-dw', now)));
  else failed.push('hojin-dw');
  return {rows, failed};
}
