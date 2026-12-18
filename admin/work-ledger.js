import { createRefreshButton } from './design/refresh-button.js';

const stamp = new Intl.DateTimeFormat('ko-KR', {month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Seoul'});
function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function item(row, time) {
  const li = node('li', null, 'work-ledger-entry');
  li.append(node('strong',row.title));
  const meta = node('div',row.stage,'work-ledger-meta');
  if (row[time] && Number.isFinite(Date.parse(row[time]))) {
    const date = node('time',stamp.format(new Date(row[time])));
    date.dateTime = row[time];
    meta.append(date);
  }
  const links = node('div',null,'work-ledger-links');
  for (const [label,value] of [['Notion 원장',row.ledgerUrl],['리뷰',row.reviewUrl],['운영',row.productionUrl],['검증',row.evidenceUrl]]) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password) continue;
      const anchor = node('a', label);
      anchor.href = url.href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.setAttribute('aria-label', row.title + ' · ' + label + ' (새 탭)');
      links.append(anchor);
    } catch {}
  }
  li.append(meta,links);
  return li;
}
function group(heading, rows, time, empty) {
  const section = node('div');
  section.append(node('h3',heading));
  if (!rows.length) section.append(node('p',empty,'work-ledger-meta'));
  else {
    const list = node('ul');
    list.append(...rows.map(row => item(row,time)));
    section.append(list);
  }
  return section;
}
export function mountWorkLedger(client) {
  const element = node('section',null,'workspace-section work-ledger');
  const header = node('div',null,'workspace-section-head work-ledger-heading');
  const title = node('h2','작업 현황');
  title.id = 'work-ledger-title';
  element.setAttribute('aria-labelledby',title.id);
  const refresh = createRefreshButton('작업 현황 새로고침');
  const status = node('p',null,'work-ledger-status');
  status.setAttribute('role','status');
  const body = node('div',null,'work-ledger-groups');
  header.append(title,refresh.element);
  element.append(header,status,body);

  let active, disposed = false;
  async function load() {
    if (active || disposed) return;
    const request = new AbortController();
    active = request;
    refresh.setBusy(true);
    status.textContent = '작업 현황을 확인하고 있습니다.';
    try {
      const {data,error} = await client.auth.getSession();
      if (disposed) return;
      if (error || !data?.session?.access_token) {
        body.replaceChildren();
        status.textContent = '다시 로그인해 주세요.';
        return;
      }
      const response = await fetch('/data-notes/api/work-ledger/', {
        redirect:'error', cache:'no-store', signal:request.signal,
        headers:{Authorization:'Bearer ' + data.session.access_token},
      });
      const dataResult = await response.json();
      if (disposed) return;
      if (!response.ok) {
        if ([401,403].includes(response.status)) body.replaceChildren();
        status.textContent = response.status === 401 ? '다시 로그인해 주세요.'
          : response.status === 403 ? '이 계정에서는 작업 원장을 볼 수 없습니다.'
          : dataResult.error === 'not_connected' ? 'Notion 작업 원장 연결을 준비 중입니다.'
          : '작업 현황을 불러오지 못했습니다. 다시 시도해 주세요.';
        return;
      }
      body.replaceChildren(
        group('확인 필요한 일',dataResult.needsReview,'changedAt','확인 필요한 일이 없습니다.'),
        group('최근 확인한 일',dataResult.recentlyVerified,'verifiedAt','최근 확인한 일이 없습니다.'),
      );
      status.textContent = '';
    } catch {
      if (!disposed) status.textContent = '작업 현황을 불러오지 못했습니다. 다시 시도해 주세요.';
    } finally {
      if (active === request) active = null;
      if (!disposed) refresh.setBusy(false);
    }
  }
  refresh.element.addEventListener('click',load);
  void load();
  return {
    element,
    dispose() {
      disposed = true;
      active?.abort();
      body.replaceChildren();
      refresh.element.removeEventListener('click',load);
    },
  };
}
