// One status model for everything the collection page watches: the AI usage
// rows that n8n writes every 30 minutes and every job in pipeline_inventory,
// whatever its source (n8n, home-server systemd timers, ...).
const minute = 60000;
const labels = {'home-n8n':'n8n', 'home-systemd':'홈서버', 'claude-routine':'Claude 루틴'};
// The n8n collector refreshes its inventory every 5 minutes.
const collectorEvery = {'home-n8n':5};

export const stateNames = {
  loading:'조회 중', unknown:'확인 못함', missing:'기록 없음',
  fresh:'정상', ok:'최근 실행 성공', recorded:'기록 있음', running:'실행 중',
  delayed:'수집 지연', stale:'장시간 미갱신', failed:'최근 실행 실패', inactive:'비활성',
};
const severity = ['failed','stale','delayed','unknown','missing','running','fresh','ok','recorded','inactive','loading'];

export function sourceLabel(id) {
  return labels[id] ?? id;
}

export function cadenceState(ts, everyMinutes, now) {
  const age = (now - ts) / minute;
  return age <= everyMinutes * 1.5 ? 'fresh' : age <= everyMinutes * 3 ? 'delayed' : 'stale';
}

function time(value) {
  const ts = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ts) ? ts : null;
}

// inventory: pipeline_inventory rows; latest: Map of "source\u0000workflow" -> newest run;
// syncSources: pipeline_sync_sources rows.
export function pipelineCollectionSources({inventory = [], latest = new Map(), syncSources = []}, now = Date.now()) {
  const seen = new Map(syncSources.map(s => [s.source_id, time(s.last_seen_at)]));
  return inventory.map(row => {
    const run = latest.get(row.source_id + '\u0000' + row.workflow_id) ?? null;
    const checkedAt = run ? time(run.stopped_at) ?? time(run.started_at) : null;
    const every = Number.isInteger(row.expected_every_minutes) ? row.expected_every_minutes : null;
    const collector = collectorEvery[row.source_id];
    const collectorTs = seen.get(row.source_id) ?? null;
    let state;
    if (!row.active) state = 'inactive';
    else if (run?.status === 'error' || run?.status === 'crashed') state = 'failed';
    else if (run?.status === 'running') state = 'running';
    else if (every !== null) state = checkedAt === null ? 'missing' : cadenceState(checkedAt, every, now);
    else if (collector && (collectorTs === null || cadenceState(collectorTs, collector, now) !== 'fresh'))
      state = collectorTs === null ? 'unknown' : cadenceState(collectorTs, collector, now);
    else state = checkedAt === null ? 'missing' : 'ok';
    return {
      key:'pipeline:' + row.source_id + ':' + row.workflow_id,
      name:row.name, source:sourceLabel(row.source_id), checkedAt, state, every,
      pipeline:{source_id:row.source_id, workflow_id:row.workflow_id, name:row.name, active:row.active},
    };
  });
}

// Problems first, then healthy jobs, each group by name.
export function orderCollectionRows(rows) {
  const rank = state => {
    const index = severity.indexOf(state);
    return index < 0 ? severity.length : index;
  };
  return [...rows].sort((a, b) => rank(a.state) - rank(b.state) || a.name.localeCompare(b.name, 'ko'));
}
