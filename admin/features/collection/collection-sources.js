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
  canceled:'최근 실행 취소', waiting:'최근 실행 대기',
};
const severity = ['failed','stale','delayed','canceled','unknown','missing','waiting','running','fresh','ok','recorded','inactive','loading'];
// 최근 실행 결과 이름(시각으로 덮어쓰지 않고 실제 상태 그대로)
export const runNames = {success:'성공', error:'실패', crashed:'실패', canceled:'취소', waiting:'대기', running:'실행 중'};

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
// lastSuccess: same keys -> newest successful run; syncSources: pipeline_sync_sources rows.
// 최근 실행 결과와 갱신 상태(마지막 성공이 주기 안인지)를 따로 본다.
export function pipelineCollectionSources({inventory = [], latest = new Map(), lastSuccess = new Map(), syncSources = []}, now = Date.now()) {
  const seen = new Map(syncSources.map(s => [s.source_id, time(s.last_seen_at)]));
  return inventory.map(row => {
    const key = row.source_id + '\u0000' + row.workflow_id;
    const run = latest.get(key) ?? null;
    const checkedAt = run ? time(run.stopped_at) ?? time(run.started_at) : null;
    const success = lastSuccess.get(key) ?? (run?.status === 'success' ? run : null);
    const successAt = success ? time(success.stopped_at) ?? time(success.started_at) : null;
    const pending = run?.status === 'canceled' || run?.status === 'waiting' ? run.status : null;
    const every = Number.isInteger(row.expected_every_minutes) ? row.expected_every_minutes : null;
    const collector = collectorEvery[row.source_id];
    const collectorTs = seen.get(row.source_id) ?? null;
    let state;
    if (!row.active) state = 'inactive';
    else if (run?.status === 'error' || run?.status === 'crashed') state = 'failed';
    else if (run?.status === 'running') state = 'running';
    else if (every !== null) {
      // 갱신 상태는 마지막 성공 기준. 오래됐으면 그것을, 아니면 최근 실행이 취소·대기일 때 그 결과를 보인다.
      const freshness = successAt === null ? null : cadenceState(successAt, every, now);
      if (freshness === 'stale' || freshness === 'delayed') state = freshness;
      else if (pending) state = pending;
      else state = freshness ?? (checkedAt === null ? 'missing' : 'stale');
    }
    else if (collector && (collectorTs === null || cadenceState(collectorTs, collector, now) !== 'fresh'))
      state = collectorTs === null ? 'unknown' : cadenceState(collectorTs, collector, now);
    else state = pending ?? (checkedAt === null ? 'missing' : 'ok');
    return {
      key:'pipeline:' + row.source_id + ':' + row.workflow_id,
      name:row.name, source:sourceLabel(row.source_id), checkedAt, state, every,
      run:run ? {status:run.status, at:checkedAt} : null, successAt,
      pipeline:{source_id:row.source_id, workflow_id:row.workflow_id, name:row.name, active:row.active},
    };
  });
}

// 줄에 보이는 시각: 실패면 그 실행 시각, 아니면 마지막 성공(없으면 마지막 확인) 시각.
export function lastAt(row) {
  return (row.state === 'failed' ? row.checkedAt : row.successAt ?? row.checkedAt) ?? null;
}

export function ago(ts, now = Date.now()) {
  const minutes = Math.floor((now - ts) / minute);
  if (minutes < 1) return '방금';
  if (minutes < 60) return minutes + '분 전';
  if (minutes < 1440) return Math.floor(minutes / 60) + '시간 전';
  return Math.floor(minutes / 1440) + '일 전';
}

// 잘 될 때는 시각만, 문제가 있으면 앞에 그 말을 붙인다. 색은 data-state가 정한다.
const stateWords = {delayed:'지연', stale:'지연', failed:'실패', canceled:'취소', waiting:'대기', inactive:'비활성'};

export function stateText(row, now = Date.now()) {
  const ts = lastAt(row);
  if (ts === null || row.state === 'running' || row.state === 'loading') return stateNames[row.state] ?? stateNames.unknown;
  const word = stateWords[row.state];
  return (word ? word + ' · ' : '') + ago(ts, now);
}

// 가장 최근에 갱신된 것부터. 시각이 없는 줄은 맨 뒤.
export function orderByLatest(rows) {
  return [...rows].sort((a, b) => (lastAt(b) ?? -Infinity) - (lastAt(a) ?? -Infinity) || a.name.localeCompare(b.name, 'ko'));
}

// 관제 화면의 정렬·필터.
export const sortChoices = [['problem','문제 먼저'], ['latest','최신순'], ['oldest','오래된순'], ['name','이름순']];
export const stateChoices = [['','모든 상태'], ['ok','정상'], ['problem','문제']];
const stateGroups = {
  ok:['fresh','ok','recorded','running'],
  problem:['delayed','stale','failed','canceled','waiting','missing','unknown'],
};

export function filterRows(rows, {source = '', state = ''} = {}) {
  return rows.filter(row => (!source || row.source === source) && (!state || stateGroups[state]?.includes(row.state)));
}

export function sortRows(rows, sort) {
  if (sort === 'latest') return orderByLatest(rows);
  // 시각이 없는 줄은 어느 쪽으로 정렬해도 맨 뒤.
  if (sort === 'oldest') return [...rows].sort((a, b) => (lastAt(a) ?? Infinity) - (lastAt(b) ?? Infinity) || a.name.localeCompare(b.name, 'ko'));
  if (sort === 'name') return [...rows].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  return orderCollectionRows(rows);
}

// Problems first, then healthy jobs, each group by name.
export function orderCollectionRows(rows) {
  const rank = state => {
    const index = severity.indexOf(state);
    return index < 0 ? severity.length : index;
  };
  return [...rows].sort((a, b) => rank(a.state) - rank(b.state) || a.name.localeCompare(b.name, 'ko'));
}
