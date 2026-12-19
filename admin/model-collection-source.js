const minute = 60000;
const modelUsageSources = [
  {id:'openai', name:'OpenAI', cadence:30},
  {id:'anthropic', name:'Claude', cadence:30},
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
    else {
      const age = (now - ts) / minute;
      state = age <= source.cadence * 1.5 ? 'fresh' : age <= source.cadence * 3 ? 'delayed' : 'stale';
    }
    return {name:source.name, checkedAt:ts, state};
  });
}
