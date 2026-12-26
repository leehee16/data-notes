// 대시보드 카드: Claude 사용량. 지금 한도와 최근 7일 이력을 읽어 quota-card.js에 그린다.
import { createQuotaCard } from './quota-card.js';

function quotaReader(client) {
  let quotaRequest;
  const read = async () => {
    quotaRequest?.abort();
    const request = quotaRequest = new AbortController();
    const timeout = setTimeout(() => request.abort(), 10000);
    try {
      return await client.from('model_quota_latest')
        .select('provider,window_minutes,remaining_pct,resets_at,checked_at,severity,locked_reason')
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

export function createQuota({client}) {
  let alive = true;
  let refreshing = false;
  const request = new AbortController();
  const quota = quotaReader(client);
  const card = createQuotaCard();
  let rows = [], history = [], readAt = Date.now();
  let loaded = false;
  let hadError = false;
  const render = () => card.render(rows, loaded ? '값 없음' : hadError ? '확인 실패' : '—', history, readAt);
  render();
  const load = async () => {
    if (refreshing) return;
    refreshing = true;
    card.setBusy(true);
    let feedback = '한도를 불러오지 못했어요.';
    try {
      const [{data, error}, recent] = await Promise.all([quota.read(), readQuotaHistory(client, request.signal)]);
      if (!alive) return;
      if (error) throw error;
      rows = data ?? [];
      history = recent;
      readAt = Date.now();
      loaded = true;
      feedback = '';
    } catch {
      if (loaded) feedback = '새 값을 불러오지 못해 마지막 값을 보여 줘요.';
    } finally {
      if (alive) {
        hadError = !!feedback;
        card.setBusy(false);
        card.setResult(feedback);
        render();
      }
      refreshing = false;
    }
  };
  card.onRefresh(load);
  const freshnessTimer = setInterval(render, 60000);
  void load();
  return {element:card.element, dispose() {
    alive = false;
    request.abort();
    quota.abort();
    card.dispose();
    clearInterval(freshnessTimer);
  }};
}
