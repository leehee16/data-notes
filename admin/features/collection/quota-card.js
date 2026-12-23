import { createRefreshButton } from '../../design/refresh-button.js';
import {createNotice} from '../../design/notice.js';
import {claudeWindow, modelLimits, usageSources} from './quota-logic.js';

const staleAfter = 60 * 60 * 1000;
const svgNS = 'http://www.w3.org/2000/svg';
const formatTime = new Intl.DateTimeFormat('ko-KR', {
  month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false, timeZone:'Asia/Seoul',
});
function el(tag, content, className) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (content) result.textContent = content;
  return result;
}
function date(value) {
  const timestamp = value ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) ? formatTime.format(timestamp) : '시각 미확인';
}
function isStale(row) {
  const checked = row?.checked_at ? Date.parse(row.checked_at) : NaN;
  return !!row && (!Number.isFinite(checked) || Date.now() - checked >= staleAfter);
}
function quotaRing(value) {
  const ring = el('div', null, 'quota-ring');
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 60 60');
  svg.setAttribute('aria-hidden', 'true');
  const circle = className => {
    const node = document.createElementNS(svgNS, 'circle');
    for (const [attr, val] of Object.entries({cx:30, cy:30, r:26, fill:'none', pathLength:100, class:className})) {
      node.setAttribute(attr, val);
    }
    svg.append(node);
    return node;
  };
  circle('quota-track');
  if (value > 0) {
    const arc = circle('quota-arc');
    arc.setAttribute('stroke-dasharray', value === 100 ? '100 0' : `${value} 100`);
    arc.setAttribute('transform', 'rotate(-90 30 30)');
  }
  const label = el('span', value === null ? '—' : `${value}%`, 'quota-value');
  if (value !== null) label.append(el('small', '남음'));
  ring.append(svg, label);
  return ring;
}
function quotaWindow(name, {row, remaining, locked, warn}, emptyMessage) {
  const box = el('article', null, 'quota-window');
  const stale = isStale(row);
  const reset = remaining !== null && row.resets_at ? `재설정 ${date(row.resets_at)}` : null;
  box.append(quotaRing(remaining), el('h3', name));
  if (stale) {
    const late = el('p', '갱신 지연', 'quota-note quota-note-warn');
    late.title = `마지막 확인 ${date(row.checked_at)}`;
    box.append(late);
    box.dataset.stale = '';
  } else {
    if (locked) box.append(el('p', `막힘 · ${locked}`, 'quota-note quota-note-warn'));
    box.append(el('p', remaining !== null ? reset : emptyMessage === '—' ? null : emptyMessage, 'quota-note'));
    if (warn) box.dataset.low = '';
  }
  return box;
}
// 이번 주에 쓴 양이 어디서 나왔는지: 막대 하나와 이름표
function usageShare(sources) {
  const box = el('div', null, 'quota-usage');
  const bar = el('div', null, 'quota-usage-bar');
  bar.setAttribute('aria-hidden', 'true');
  const list = el('ul', null, 'quota-usage-list');
  for (const {name, share} of sources) {
    const part = el('span');
    part.style.flexGrow = share;
    bar.append(part);
    const item = el('li', name);
    item.append(el('b', `${share}%`));
    list.append(item);
  }
  box.append(el('h3', '이번 주 쓴 곳'), bar, list);
  return box;
}
function modelLimit({name, remaining, warn}) {
  const line = el('p', `${name} 한도`, 'quota-model');
  line.append(el('b', `${remaining}% 남음`));
  if (warn) line.dataset.low = '';
  return line;
}
export function createQuotaCard() {
  const element = el('section', null, 'workspace-section quota-card');
  element.setAttribute('aria-labelledby', 'quota-title');
  const head = el('div', null, 'workspace-section-head');
  const title = el('h2', 'Claude 사용량');
  title.id = 'quota-title';
  const refresh = createRefreshButton('Claude 사용량 새로고침');
  const status = el('p', null, 'quota-sr-only');
  status.setAttribute('role', 'status');
  const grid = el('div', null, 'quota-grid');
  head.append(title, refresh.element);
  element.append(head, grid, status);
  const notice = createNotice(element);

  return {
    element,
    onRefresh(handler) { refresh.element.addEventListener('click', handler); },
    setBusy(busy) {
      refresh.setBusy(busy);
      if (busy) status.textContent = 'Claude 사용량을 확인하고 있습니다.';
    },
    setResult(message) {
      if (message) notice.bad(message); else notice.clear();
      status.textContent = message ? '' : 'Claude 사용량이 갱신되었습니다.';
    },
    render(rows, emptyMessage) {
      const weekly = claudeWindow(rows, 10080);
      const sources = usageSources(weekly.row);
      const windows = el('div', null, 'quota-windows');
      windows.append(
        quotaWindow('5시간 한도', claudeWindow(rows, 300), emptyMessage),
        quotaWindow('주간 한도', weekly, emptyMessage),
      );
      // 값이 없는 항목은 자리도 두지 않는다.
      grid.replaceChildren(windows, ...(sources.length ? [usageShare(sources)] : []), ...modelLimits(weekly.row).map(modelLimit));
    },
  };
}
