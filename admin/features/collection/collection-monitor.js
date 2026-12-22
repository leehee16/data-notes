import { createRefreshButton } from '../../design/refresh-button.js';
import { page, pageHead, card } from '../../design/ui.js';
import { runNames, stateText, orderByLatest, orderCollectionRows } from './collection-sources.js';

const date = new Intl.DateTimeFormat('ko-KR', {
  timeZone:'Asia/Seoul', month:'numeric', day:'numeric',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23',
});

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function every(minutes) {
  if (!minutes) return '';
  if (minutes % 1440 === 0) return minutes === 1440 ? '하루 1번' : (minutes / 1440) + '일마다';
  if (minutes % 60 === 0) return (minutes / 60) + '시간마다';
  return minutes + '분마다';
}

// Every collected source in one list: AI usage written by n8n and every job in
// pipeline_inventory, whatever its source. onSelect opens a job's detail.
export function createCollectionMonitor({description, href, onSelect}) {
  const sources = el('ul', null, 'collection-monitor-sources');
  const status = el('p', null, 'collection-monitor-feedback');
  status.setAttribute('role', 'status');
  const detail = el('div', null, 'collection-monitor-detail');
  detail.setAttribute('aria-live', 'polite');
  let element, body, setBusy, refreshHandlers = [];
  if (href) {
    // 대시보드 카드: 대시보드 칸 모양(workspace-section)을 그대로 쓴다.
    element = el('section', null, 'workspace-section collection-monitor');
    const title = el('h2');
    const link = el('a', '데이터 수집 관제');
    link.href = href;
    title.append(link);
    title.id = 'collection-monitor-title';
    element.setAttribute('aria-labelledby', title.id);
    const head = el('header', null, 'workspace-section-head collection-monitor-head');
    const refresh = createRefreshButton('수집 상태 새로고침');
    refresh.element.addEventListener('click', () => refreshHandlers.forEach(fn => fn()));
    head.append(title, refresh.element);
    element.append(head, sources, status, detail);
    body = element;
    setBusy = busy => refresh.setBusy(busy);
  } else {
    // 관제 화면: 공통 화면 틀 + 제목 줄(새로고침 아이콘) + 카드.
    element = page({className:'collection-monitor', width:'wide'});
    const head = pageHead('데이터 수집 관제', {note:description, refreshLabel:'수집 상태 새로고침',
      onRefresh:() => refreshHandlers.forEach(fn => fn())});
    head.heading.id = 'collection-monitor-title';
    element.setAttribute('aria-labelledby', head.heading.id);
    body = card(null, {className:'collection-monitor-card'});
    body.append(sources, status, detail);
    element.append(head.element, body);
    setBusy = head.setBusy;
  }
  let selected = null;

  function render(sourceRows, {loaded, busy, failed, note = ''}) {
    // 대시보드 카드는 최신 갱신순, 관제 화면은 문제 있는 것부터.
    const order = href ? orderByLatest : orderCollectionRows;
    sources.replaceChildren(...order(sourceRows).map(source => {
      const item = el('li', null, 'collection-monitor-source');
      const nameBox = el('span', null, 'collection-monitor-name');
      const name = onSelect && source.pipeline
        ? el('button', source.name, 'collection-monitor-provider collection-monitor-open')
        : el('strong', source.name, 'collection-monitor-provider');
      if (name.tagName === 'BUTTON') {
        name.type = 'button';
        name.setAttribute('aria-pressed', String(selected === source.key));
        name.onclick = () => {
          selected = source.key;
          for (const b of sources.querySelectorAll('.collection-monitor-open')) b.setAttribute('aria-pressed', 'false');
          name.setAttribute('aria-pressed', 'true');
          onSelect(source.pipeline, detail);
        };
      }
      nameBox.append(name);
      if (source.source) nameBox.append(el('span', source.source, 'collection-monitor-tag'));
      const state = el('span', stateText(source), 'collection-monitor-state');
      state.dataset.state = source.state;
      const last = el('span', null, 'collection-monitor-last');
      const stamp = ts => { const t = el('time', date.format(ts)); t.dateTime = new Date(ts).toISOString(); return t; };
      if (source.run && source.run.status !== 'success') {
        // 최근 실행이 성공이 아니면 그 결과와 마지막 성공을 따로 보인다.
        last.append('최근 실행: ' + (runNames[source.run.status] ?? source.run.status));
        if (source.run.at !== null) last.append(' · ', stamp(source.run.at));
        last.append(' / 마지막 성공: ');
        if (source.successAt != null) last.append(stamp(source.successAt)); else last.append('—');
      } else if (source.checkedAt !== null) {
        const time = el('time', date.format(source.checkedAt));
        time.dateTime = new Date(source.checkedAt).toISOString();
        last.append('마지막 ', time);
      } else {
        last.textContent = '마지막 —';
      }
      if (source.every) last.append(' · ' + every(source.every));
      if (source.state === 'failed' && source.detail) last.append(' · ' + source.detail);
      item.append(nameBox, state, last);
      return item;
    }));
    const feedback = busy ? '수집 상태를 조회하고 있습니다.'
      : failed ? loaded ? '새 기록을 읽지 못해 저장된 기록의 마지막 시각을 표시합니다.'
        : '수집 기록을 읽지 못했습니다. 새로고침으로 다시 확인할 수 있습니다.' : note;
    if (status.textContent !== feedback) status.textContent = feedback;
    setBusy(busy);
  }
  return {element, body, render, onRefresh:fn => { refreshHandlers.push(fn); }};
}
