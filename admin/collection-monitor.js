import { createRefreshButton } from './design/refresh-button.js';

const date = new Intl.DateTimeFormat('ko-KR', {
  timeZone:'Asia/Seoul', month:'numeric', day:'numeric',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23',
});
const names = {
  loading:'조회 중', unknown:'확인 못함', missing:'저장된 최신값 없음',
  fresh:'최근 수집', delayed:'수집 지연', stale:'장시간 미갱신',
};

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

export function createCollectionMonitor({description, href}) {
  const element = el('section', null, 'workspace-section collection-monitor');
  const title = el(href ? 'h2' : 'h1', href ? '' : '데이터 수집 관제');
  if (href) {
    const link = el('a', '데이터 수집 관제');
    link.href = href;
    title.append(link);
  }
  title.id = 'collection-monitor-title';
  element.setAttribute('aria-labelledby', title.id);
  const head = el('header', null, 'workspace-section-head collection-monitor-head');
  const subtitle = el('p', description, 'collection-monitor-subtitle');
  const refresh = createRefreshButton('수집 상태 새로고침');
  head.append(title, refresh.element);
  const sources = el('ul', null, 'collection-monitor-sources');
  const status = el('p', null, 'collection-monitor-feedback');
  status.setAttribute('role', 'status');
  element.append(head, subtitle, sources, status);

  function render(sourceRows, {loaded, busy, failed}) {
    sources.replaceChildren(...sourceRows.map(source => {
      const item = el('li', null, 'collection-monitor-source');
      const name = el('strong', source.name, 'collection-monitor-provider');
      const state = el('span', names[source.state], 'collection-monitor-state');
      state.dataset.state = source.state;
      const last = el('span', null, 'collection-monitor-last');
      if (source.checkedAt !== null) {
        const time = el('time', date.format(source.checkedAt));
        time.dateTime = new Date(source.checkedAt).toISOString();
        last.append('마지막 확인 ', time);
      } else {
        last.textContent = '마지막 확인 —';
      }
      item.append(name, state, last);
      return item;
    }));
    const feedback = busy ? '수집 상태를 조회하고 있습니다.'
      : failed ? loaded ? '새 기록을 읽지 못해 저장된 기록의 마지막 확인 시각을 표시합니다.'
        : '수집 기록을 읽지 못했습니다. 새로고침으로 다시 확인할 수 있습니다.' : '';
    if (status.textContent !== feedback) status.textContent = feedback;
    refresh.setBusy(busy);
  }
  return {element, render, onRefresh:fn => refresh.element.addEventListener('click', fn)};
}
