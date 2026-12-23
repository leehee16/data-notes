import { createRefreshButton } from '../../design/refresh-button.js';
import {page, pageHead, card, controls, filter, sorter, summary} from '../../design/ui.js';
import { runNames, stateText, orderByLatest, sortRows, filterRows, sortChoices, stateChoices } from './collection-sources.js';
import {createNotice} from '../../design/notice.js';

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

// 관제 화면은 한 줄에 항목 하나, 값마다 칸을 나눈다. 대시보드 카드는 이름·상태만 있는 목록.
const columns = ['이름', '출처', '상태', '마지막 기록', '주기'];

function cellRole(node, role = 'cell') {
  node.setAttribute('role', role);
  return node;
}

function headerRow() {
  const row = cellRole(el('li', null, 'collection-monitor-source collection-monitor-columns'), 'row');
  row.append(...columns.map(label => cellRole(el('span', label), 'columnheader')));
  return row;
}

// Every collected source in one list: AI usage written by n8n and every job in
// pipeline_inventory, whatever its source.
export function createCollectionMonitor({description, href}) {
  const sources = el('ul', null, 'collection-monitor-sources');
  const status = el('p', null, 'collection-monitor-feedback');
  let notice, shownProblem = '';
  status.setAttribute('role', 'status');
  let element, body, toolbar = null, setBusy, picks = null, shown = null, refreshHandlers = [];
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
    element.append(head, sources, status);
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
    picks = {source:'', state:'', names:[], count:summary(), filter:null, sort:sorter(sortChoices)};
    picks.filter = filter({onReset:() => { picks.source = picks.state = ''; draw(); }});
    picks.sort.select.addEventListener('change', () => draw());
    // 카드 첫 줄: 건수·필터·정렬·새로고침. 흐름도와 목록은 그 아래.
    toolbar = controls(picks.count, picks.filter.element, picks.sort.element);
    toolbar.classList.add('ui-card-top');
    toolbar.append(head.actions);
    body.append(toolbar, sources, status);
    element.append(head.element, body);
    setBusy = head.setBusy;
  }
  notice = createNotice(element);
  const table = !href;
  if (table) {
    sources.classList.add('collection-monitor-table');
    sources.setAttribute('role', 'table');
    sources.setAttribute('aria-label', '수집 항목');
  }

  function render(sourceRows, options) {
    shown = [sourceRows, options];
    draw();
  }
  // 대시보드 카드는 최신 갱신순, 관제 화면은 고른 정렬·필터대로.
  function visibleRows(rows) {
    if (!picks) return orderByLatest(rows);
    const names = [...new Set(rows.map(row => row.source).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
    if (names.length) picks.names = names;
    const shownRows = sortRows(filterRows(rows, {source:picks.source, state:picks.state}), picks.sort.select.value);
    const options = (key, choices) => choices.map(([value, label]) => ({value, label, pressed:picks[key] === value}));
    const pick = key => value => { picks[key] = value; draw(); };
    picks.filter.set([
      {label:'출처', active:Boolean(picks.source), onPick:pick('source'), options:options('source', [['','전체'], ...picks.names.map(name => [name, name])])},
      {label:'상태', active:Boolean(picks.state), onPick:pick('state'), options:options('state', stateChoices)},
    ]);
    const narrowed = [picks.source, picks.state && stateChoices.find(([value]) => value === picks.state)?.[1]].filter(Boolean);
    picks.count.textContent = `${shownRows.length}건 · ${narrowed.join(' · ') || '전체'}`;
    return shownRows;
  }
  function draw() {
    if (!shown) return;
    const [sourceRows, {loaded, busy, failed, note = ''}] = shown;
    const rows = visibleRows(sourceRows);
    sources.replaceChildren(...(table ? [headerRow()] : []), ...rows.map(source => {
      const item = el('li', null, 'collection-monitor-source');
      const nameBox = el('span', null, 'collection-monitor-name');
      const name = el('strong', source.name, 'collection-monitor-provider');
      nameBox.append(name);
      const tag = source.source ? el('span', source.source, 'collection-monitor-tag') : null;
      if (tag && !table) nameBox.append(tag);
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
        if (!table) last.append('마지막 ');
        last.append(stamp(source.checkedAt));
      } else {
        last.textContent = table ? '—' : '마지막 —';
      }
      const failDetail = source.state === 'failed' ? source.detail : '';
      if (!table) {
        if (source.every) last.append(' · ' + every(source.every));
        if (failDetail) last.append(' · ' + failDetail);
        item.append(nameBox, state, last);
        return item;
      }
      cellRole(item, 'row');
      const sourceCell = el('span', null, 'collection-monitor-origin');
      sourceCell.append(tag ?? '—');
      const period = el('span', every(source.every) || '—', 'collection-monitor-every');
      item.append(...[nameBox, sourceCell, state, last, period].map(node => cellRole(node)));
      if (failDetail) item.append(cellRole(el('span', failDetail, 'collection-monitor-error')));
      return item;
    }));
    const feedback = busy ? '수집 상태를 조회하고 있습니다.'
      : failed ? loaded ? '새 기록을 읽지 못해 저장된 기록의 마지막 시각을 표시합니다.'
        : '수집 기록을 읽지 못했습니다. 새로고침으로 다시 확인할 수 있습니다.'
      : note || (sourceRows.length && !rows.length ? '고른 조건에 맞는 항목이 없습니다.' : '');
    // 조회 중·읽기 실패는 말풍선, 빈 결과는 카드 안.
    const problem = !busy && (failed || note) ? feedback : '';
    const inline = busy || problem ? '' : feedback;
    if (status.textContent !== inline) status.textContent = inline;
    if (busy) notice.busy(feedback);
    else if (!problem) notice.clear();
    else if (problem !== shownProblem) notice.bad(problem);
    shownProblem = problem;
    setBusy(busy);
  }
  return {element, body, toolbar, render, onRefresh:fn => { refreshHandlers.push(fn); }};
}
