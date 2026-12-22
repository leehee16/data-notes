import {cadenceState} from './collection-sources.js';

// n8n writes both providers' quota every 30 minutes.
const modelUsageSources = [
  {id:'openai', name:'AI 사용량 · OpenAI', cadence:30},
  {id:'anthropic', name:'AI 사용량 · Claude', cadence:30},
];
// One provider can produce several quota windows. Only the newest valid
// timestamp represents the provider; this adapter never reads quota values.
export function modelCollectionSources(rows, loaded, busy, now = Date.now()) {
  const newest = new Map();
  const providersWithRows = new Set();
  for (const row of rows) {
    providersWithRows.add(row.provider);
    const ts = typeof row.checked_at === 'string' ? Date.parse(row.checked_at) : NaN;
    if (Number.isFinite(ts) && ts <= now && (!newest.has(row.provider) || ts > newest.get(row.provider))) {
      newest.set(row.provider, ts);
    }
  }
  return modelUsageSources.map(source => {
    const ts = newest.get(source.id) ?? null;
    let state;
    if (ts === null) state = !loaded ? (busy ? 'loading' : 'unknown')
      : providersWithRows.has(source.id) ? 'unknown' : 'missing';
    else state = cadenceState(ts, source.cadence, now);
    return {key:'model:' + source.id, name:source.name, source:'n8n', checkedAt:ts, state, every:source.cadence};
  });
}
