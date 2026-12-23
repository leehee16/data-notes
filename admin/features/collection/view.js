// 데이터 수집 관제 화면과, 대시보드에 올리는 Claude 사용량·관제 요약 카드.
import { readPipelineStatus } from './pipeline-monitor.js';
import { pipelineCollectionSources } from './collection-sources.js';
import { readDbMonitorRows } from './db-monitor.js';
import { createCollectionMonitor } from './collection-monitor.js';
import { createCollectionFlow, readFlow } from './collection-flow.js';
import { modelCollectionSources } from './model-collection-source.js';
import { createQuotaCard } from './quota-card.js';
import { createConnectors } from './connectors.js';
import { chips } from '../../design/ui.js';

const collectionDescription = 'AI 사용량, 자동화 작업(n8n·홈서버), DB 예약 작업과 표의 마지막 기록 · KST';

function quotaReader(client) {
  let quotaRequest;
  const read = async ({statusOnly = false} = {}) => {
    quotaRequest?.abort();
    const request = quotaRequest = new AbortController();
    const timeout = setTimeout(() => request.abort(), 10000);
    try {
      return await client.from('model_quota_latest')
        .select(statusOnly ? 'provider,checked_at' : 'provider,window_minutes,remaining_pct,resets_at,checked_at,severity,locked_reason')
        .abortSignal(request.signal);
    } finally {
      clearTimeout(timeout);
      if (quotaRequest === request) quotaRequest = null;
    }
  };
  return {read, abort() { quotaRequest?.abort(); }};
}

// 최근 7일의 Claude 한도 이력: 24시간 그래프, 사용 속도, 주간 고리의 5시간 조각에 쓴다. 못 읽으면 지금 값만으로 그린다.
// 한 번에 1000행까지만 오므로 다 받을 때까지 이어 읽는다(10분마다 두 행이면 일주일에 약 2000행).
async function readQuotaHistory(client, signal) {
  const size = 1000, rows = [];
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const stop = AbortSignal.any([signal, AbortSignal.timeout(10000)]);
  try {
    for (let page = 0; page < 5; page += 1) {
      const {data, error} = await client.from('model_quota_history')
        .select('window_minutes,remaining_pct,resets_at,checked_at').eq('provider', 'anthropic').gte('checked_at', since)
        .order('checked_at', {ascending:false}).order('window_minutes')
        .range(page * size, (page + 1) * size - 1).abortSignal(stop);
      if (error) break;
      rows.push(...data ?? []);
      if ((data?.length ?? 0) < size) break;
    }
  } catch { /* 읽은 데까지만 쓴다 */ }
  return rows;
}

// Quota rows, pipeline jobs and the DB reads are read separately so one failing read keeps the others' rows.
async function readPipelineRows(client, owner, signal) {
  const [pipeline, db] = await Promise.all([
    readPipelineStatus(client, owner, signal).then(status => pipelineCollectionSources(status), () => null),
    readDbMonitorRows(client, signal).catch(() => ({rows:[], failed:['hojin-apps', 'hojin-dw']})),
  ]);
  const missed = [...(pipeline ? [] : ['자동화 작업 목록']), ...db.failed.map(name => name + ' 예약 작업')];
  return {
    pipeline, db:db.rows, dbFailed:db.failed.length > 0,
    missed,
  };
}
// 한쪽 DB를 못 읽었으면 그 DB의 이전 줄은 남겨 둔다.
function mergeKept(before, fresh, partial) {
  if (!partial) return fresh;
  const keys = new Set(fresh.map(row => row.key));
  return [...fresh, ...before.filter(row => !keys.has(row.key))];
}

export function mountCollection({client, owner, params}) {
  let alive = true;
  let refreshing = false;
  const request = new AbortController();
  const quota = quotaReader(client);
  const monitor = createCollectionMonitor({description:collectionDescription});
  const flow = createCollectionFlow();
  monitor.toolbar.after(flow.element);
  // 보기 탭: 수집 상태 / 커넥터. 커넥터 탭은 처음 열 때 읽는다(/collection/?view=connectors 로 바로 열 수 있다).
  const statusCard = monitor.element.querySelector('.collection-monitor-card');
  let connectors = null;
  const show = view => {
    statusCard.hidden = view !== 'status';
    if (view === 'connectors' && !connectors) {
      connectors = createConnectors(client);
      monitor.element.append(connectors.element);
    }
    if (connectors) connectors.element.hidden = view !== 'connectors';
  };
  const tabs = chips([{value:'status', label:'수집 상태'}, {value:'connectors', label:'커넥터'}], {
    tabs:true, label:'관제 보기', selected:params?.get('view') === 'connectors' ? 'connectors' : 'status', onChange:show,
  });
  monitor.element.prepend(tabs.element);
  show(tabs.value);
  let quotaRows = [];
  let pipelineRows = [], dbRows = [], pipelineReadAt = null;
  let loaded = false;
  let failed = false;
  let pipelineNote = '';
  let busy = true;
  const render = () => {
    const rows = [...modelCollectionSources(quotaRows, loaded, busy), ...pipelineRows, ...dbRows];
    monitor.render(rows, {loaded, busy, failed, note:pipelineNote});
    flow.render(rows, busy && !loaded);
  };
  const load = async () => {
    if (refreshing) return;
    refreshing = true;
    busy = true;
    render();
    try {
      const [quotaResult, pipeline, flowMap] = await Promise.all([
        quota.read({statusOnly:true}).catch(() => ({error:true})),
        readPipelineRows(client, owner, request.signal),
        readFlow(client, request.signal).catch(() => null),
      ]);
      if (!alive) return;
      if (flowMap) flow.setFlow(flowMap);
      else pipeline.missed.push('흐름도 연결 목록');
      // 이번 조회가 실패한 쪽은 이전 기록을 그대로 두고, 실패와 이전 조회 시각을 함께 알린다.
      if (pipeline.pipeline) { pipelineRows = pipeline.pipeline; pipelineReadAt = new Date(); }
      dbRows = mergeKept(dbRows, pipeline.db, pipeline.dbFailed);
      const before = pipelineReadAt && !pipeline.pipeline
        ? ' 이전 조회 ' + pipelineReadAt.toLocaleTimeString('ko-KR', {timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hourCycle:'h23'}) + ' 기준으로 표시합니다.'
        : '';
      pipelineNote = pipeline.missed.length
        ? pipeline.missed.join(', ') + '을 읽지 못했습니다.' + before + ' 새로고침으로 다시 확인할 수 있습니다.'
        : '';
      if (quotaResult.error) throw quotaResult.error;
      quotaRows = quotaResult.data ?? [];
      loaded = true;
      failed = false;
    } catch {
      if (alive) failed = true;
    } finally {
      refreshing = false;
      if (alive) {
        busy = false;
        render();
      }
    }
  };
  monitor.onRefresh(load);
  const freshnessTimer = setInterval(render, 60000);
  void load();
  return {element:monitor.element, dispose() {
    alive = false;
    request.abort();
    quota.abort();
    clearInterval(freshnessTimer);
    connectors?.dispose();
  }};
}

// 대시보드 카드: Claude 사용량와 데이터 수집 관제 요약(각 한 칸). 한 번 읽어 두 카드에 같이 그린다.
export function dashboardWidgets({client, owner, hrefOf}) {
  let alive = true;
  let refreshing = false;
  const request = new AbortController();
  const quota = quotaReader(client);
  const card = createQuotaCard();
  const summary = createCollectionMonitor({description:'', href:hrefOf('collection')});
  let pipelineRows = [], dbRows = [];
  let rows = [], history = [], readAt = Date.now();
  let loaded = false;
  let hadError = false;
  let busy = true;
  const render = () => {
    card.render(rows, loaded ? '값 없음' : hadError ? '확인 실패' : '—', history, readAt);
    summary.render([...modelCollectionSources(rows, loaded, busy), ...pipelineRows, ...dbRows], {loaded, busy, failed:hadError});
  };
  render();
  const load = async () => {
    if (refreshing) return;
    refreshing = true;
    card.setBusy(true);
    busy = true;
    render();
    let feedback = '한도를 불러오지 못했습니다.';
    try {
      const [{data, error: readError}, pipeline, recent] = await Promise.all([
        quota.read(), readPipelineRows(client, owner, request.signal), readQuotaHistory(client, request.signal),
      ]);
      if (!alive) return;
      if (pipeline.pipeline) pipelineRows = pipeline.pipeline;
      dbRows = mergeKept(dbRows, pipeline.db, pipeline.dbFailed);
      if (readError) throw readError;
      rows = data ?? [];
      history = recent;
      readAt = Date.now();
      loaded = true;
      feedback = '';
    } catch {
      if (loaded) feedback = '새 값을 읽지 못해 마지막 확인값을 표시합니다.';
    } finally {
      if (alive) {
        hadError = !!feedback;
        busy = false;
        card.setBusy(false);
        card.setResult(feedback);
        render();
      }
      refreshing = false;
    }
  };
  card.onRefresh(load);
  summary.onRefresh(load);
  const freshnessTimer = setInterval(render, 60000);
  void load();
  return {
    widgets:[
      {key:'quota', order:10, name:'Claude 사용량', element:card.element, tile:true},
      {key:'collection', order:30, name:'데이터 수집 관제', element:summary.element, tile:true},
    ],
    dispose() {
      alive = false;
      request.abort();
      quota.abort();
      card.dispose();
      clearInterval(freshnessTimer);
    },
  };
}
