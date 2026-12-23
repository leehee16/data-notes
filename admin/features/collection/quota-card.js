import { createRefreshButton } from '../../design/refresh-button.js';
import {createNotice} from '../../design/notice.js';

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
function percentage(row) {
  const value = row?.remaining_pct;
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
    ? value : null;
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
  label.setAttribute('aria-hidden', 'true');
  ring.append(svg, label);
  return ring;
}
function quotaProvider(provider, rows, emptyMessage) {
  const box = el('article', null, 'quota-provider');
  const name = provider === 'openai' ? 'OpenAI' : 'Claude';
  const weekly = rows.find(r => r.provider === provider && r.window_minutes === 10080);
  const short = rows.find(r => r.provider === provider && r.window_minutes === 300);
  const current = percentage(short);
  const week = percentage(weekly);
  const mainStale = isStale(short);
  const details = el('div', null, 'quota-details');
  const shortLine = el('p', current === null ? `5시간 · ${emptyMessage}` : '5시간 한도', 'quota-kicker');
  if (current !== null) shortLine.prepend(el('span', `${current}% `, 'quota-sr-only'));
  details.append(el('h3', name), shortLine);
  const resetTime = current !== null && short.resets_at ? date(short.resets_at) : null;
  const reset = el('p', mainStale ? '갱신 지연' : resetTime ? `재설정 ${resetTime}` : '—', 'quota-reset');
  if (mainStale) {
    reset.classList.add('quota-reset-stale');
    reset.setAttribute('title', `마지막 확인 ${date(short.checked_at)}`);
  } else if (!resetTime) {
    reset.setAttribute('aria-hidden', 'true');
    reset.dataset.empty = '';
  }
  const weeklyLine = week === null ? '주간 —' : `주간 ${week}% 남음${isStale(weekly) && !mainStale ? ' · 갱신 지연' : ''}`;
  details.append(reset, el('p', weeklyLine, 'quota-secondary'));
  box.append(quotaRing(current), details);
  if (!mainStale && current !== null && current <= 20) {
    box.dataset.low = '';
    box.append(el('p', '5시간 한도 부족', 'quota-state quota-sr-only'));
  }
  if (mainStale) box.dataset.stale = '';
  return box;
}
export function createQuotaCard() {
  const element = el('section', null, 'workspace-section quota-card');
  element.setAttribute('aria-labelledby', 'quota-title');
  const head = el('div', null, 'workspace-section-head');
  const title = el('h2', '모델 한도');
  title.id = 'quota-title';
  const refresh = createRefreshButton('모델 한도 새로고침');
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
      if (busy) status.textContent = '모델 한도를 확인하고 있습니다.';
    },
    setResult(message) {
      if (message) notice.bad(message); else notice.clear();
      status.textContent = message ? '' : '모델 한도가 갱신되었습니다.';
    },
    render(rows, emptyMessage) {
      grid.replaceChildren(...['openai', 'anthropic'].map(provider =>
        quotaProvider(provider, rows, emptyMessage)
      ));
    },
  };
}
