import { createRefreshButton } from '../../design/refresh-button.js';
import {createNotice} from '../../design/notice.js';
import {claudeWindow, countdown, resetText, usageAhead, usageDay, usageSpeed, weeklyPieces} from './quota-logic.js';

const staleAfter = 60 * 60 * 1000;
const clockTime = new Intl.DateTimeFormat('ko-KR', {hour:'2-digit', minute:'2-digit', hour12:false, timeZone:'Asia/Seoul'});
const pieceGap = .9, pieceMin = .5; // 고리 한 바퀴를 100으로 본 길이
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
// 막혔을 때는 '남음' 자리에 '막힘'을 두고, 고리를 누르거나 올리면 사유가 뜬다(자리는 그대로).
// pieces가 있으면 쓴 부분을 5시간 창마다 쓴 몫대로 잘라 그린다. 12시 자리가 가장 오래된 조각이다.
function quotaRing(value, locked, pieces = []) {
  const ring = el(locked ? 'button' : 'div', null, 'quota-ring');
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
  if (!pieces.length) circle('quota-track');
  let from = 100;
  for (const share of pieces) {
    // 틈은 조각 안에서 떼어, 아주 작은 조각도 제자리에 가늘게 남는다.
    const length = Math.max(Math.min(share, pieceMin), share - pieceGap);
    const piece = circle('quota-piece');
    piece.setAttribute('stroke-dasharray', `${length.toFixed(3)} 100`);
    piece.setAttribute('transform', `rotate(${((from - (share + length) / 2) * 3.6 - 90).toFixed(3)} 30 30)`);
    from -= share;
  }
  if (value > 0) {
    const arc = circle('quota-arc');
    arc.setAttribute('stroke-dasharray', value === 100 ? '100 0' : `${value} 100`);
    arc.setAttribute('transform', 'rotate(-90 30 30)');
  }
  const label = el('span', value === null ? '—' : `${value}%`, 'quota-value');
  if (locked) label.append(el('small', '막힘'));
  else if (value !== null) label.append(el('small', '남음'));
  ring.append(svg, label);
  if (locked) {
    ring.type = 'button';
    ring.setAttribute('aria-label', `${value === null ? '' : `${value}% 남음, `}막힘, 사유 ${locked}`);
    ring.append(el('span', locked, 'quota-reason'));
    ring.addEventListener('click', () => ring.toggleAttribute('data-open'));
  }
  return ring;
}
// 줄어드는 시계. 보이는 숫자는 초마다, 읽기 프로그램용 말은 분 단위로만 바꾼다.
function resetClock(value) {
  const at = value ? Date.parse(value) : NaN;
  // 열린 창이 없으면(다 남은 상태) 줄 자리만 지켜 두 칸의 높이를 맞춘다.
  if (!Number.isFinite(at)) return el('p', '\u00a0', 'quota-note');
  const line = el('p', null, 'quota-note');
  const clock = el('span', null, 'quota-clock');
  clock.setAttribute('aria-hidden', 'true');
  const spoken = el('span', null, 'quota-sr-only');
  line.append(clock, spoken);
  line.tick = () => {
    clock.textContent = countdown(at);
    const words = resetText(at);
    if (spoken.textContent !== words) spoken.textContent = words;
  };
  line.tick();
  return line;
}
function quotaWindow(name, {row, remaining, locked, warn}, emptyMessage, pieces) {
  const box = el('article', null, 'quota-window');
  const stale = isStale(row);
  box.append(quotaRing(remaining, stale ? null : locked, pieces), el('h3', name));
  if (stale) {
    const late = el('p', '갱신 지연', 'quota-note quota-note-warn');
    late.title = `마지막 확인 ${date(row.checked_at)}`;
    box.append(late);
    box.dataset.stale = '';
  } else {
    box.append(row ? resetClock(row.resets_at) : el('p', emptyMessage === '—' ? null : emptyMessage, 'quota-note'));
    if (warn) box.dataset.low = '';
  }
  return box;
}
// 최근 24시간의 5시간 한도 사용량 그래프. 점이 지금, 오른쪽 끝이 다음 초기화, 윗선이 한도(100%), 세로선이 초기화다.
// 점선은 지금 속도가 이어질 때의 예상(ahead)이다.
function usageGraph({segments, resets, next, x:place}, speed, ahead) {
  const box = el('div', null, 'quota-graph');
  const plot = el('div', null, 'quota-plot');
  const lastLine = segments[segments.length - 1];
  const last = lastLine[lastLine.length - 1];
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `최근 24시간 5시간 한도 사용량, 현재 ${Math.round(last.used * 10) / 10}%, 초기화 ${resets.length}번`);
  const shape = (d, className) => {
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', className);
    svg.append(path);
  };
  const across = x => (x * 100).toFixed(2);
  for (const x of next ? [...resets, 1] : resets) shape(`M${across(x)},0L${across(x)},100`, 'quota-reset');
  for (const line of segments) {
    if (line.length < 2) continue;
    const points = line.map(({x, used}) => `${across(x)},${(100 - used).toFixed(2)}`).join('L');
    shape(`M${points}L${across(line[line.length - 1].x)},100L${across(line[0].x)},100Z`, 'quota-area');
    shape(`M${points}`, 'quota-line');
  }
  if (ahead) shape(`M${across(last.x)},${(100 - last.used).toFixed(2)}L${across(place(ahead.at))},${(100 - ahead.used).toFixed(2)}`, 'quota-ahead');
  const dot = el('span', null, 'quota-dot');
  dot.style.left = `${last.x * 100}%`;
  dot.style.top = `${100 - last.used}%`;
  plot.append(svg, dot);
  box.append(plot);
  if (speed !== null) {
    const line = el('p', null, 'quota-speed');
    line.append(el('b', `${speed}%/h`));
    if (ahead) {
      const words = ahead.full ? `${clockTime.format(ahead.at)}에 한도 도달` : `초기화 때 약 ${Math.round(ahead.used)}%`;
      line.append(el('span', words, ahead.full ? 'quota-note-warn' : null));
    }
    box.append(line);
  }
  return box;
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
  let drawn = '';
  let timer;
  const tick = () => {
    for (const line of grid.querySelectorAll('.quota-note')) line.tick?.();
    timer = setTimeout(tick, 1000 - Date.now() % 1000);
  };
  tick();
  // 열린 사유는 바깥을 누르거나 Esc로 닫는다.
  const closeReason = event => {
    if (event.type === 'keydown' && event.key !== 'Escape') return;
    for (const ring of grid.querySelectorAll('.quota-ring[data-open]')) {
      if (event.type === 'keydown' || !ring.contains(event.target)) ring.removeAttribute('data-open');
    }
  };
  document.addEventListener('pointerdown', closeReason);
  document.addEventListener('keydown', closeReason);

  return {
    element,
    dispose() {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', closeReason);
      document.removeEventListener('keydown', closeReason);
    },
    onRefresh(handler) { refresh.element.addEventListener('click', handler); },
    setBusy(busy) {
      refresh.setBusy(busy);
      if (busy) status.textContent = 'Claude 사용량을 확인하고 있습니다.';
    },
    setResult(message) {
      if (message) notice.bad(message); else notice.clear();
      status.textContent = message ? '' : 'Claude 사용량이 갱신되었습니다.';
    },
    render(rows, emptyMessage, history = [], asOf = Date.now()) {
      const short = claudeWindow(rows, 300);
      const weekly = claudeWindow(rows, 10080);
      const fresh = short.row && !isStale(short.row);
      const speed = fresh ? usageSpeed(history, 300) : null;
      const next = fresh && short.row.resets_at ? Date.parse(short.row.resets_at) : null;
      const day = usageDay(history, short.row, asOf, next);
      const ahead = usageAhead(short.row, speed, next, Date.now());
      const pieces = weeklyPieces(history, weekly.row);
      // 바뀐 게 없으면 다시 그리지 않는다(열린 사유와 초점이 그대로 남게).
      const state = JSON.stringify([short, weekly, isStale(short.row), isStale(weekly.row), emptyMessage, day, speed, ahead, pieces]);
      if (state === drawn) return;
      drawn = state;
      const windows = el('div', null, 'quota-windows');
      windows.append(
        quotaWindow('5시간 한도', short, emptyMessage),
        quotaWindow('주간 한도', weekly, emptyMessage, pieces),
      );
      // 고리는 늘 첫 줄: 그래프가 나중에 읽혀도 고리가 밀리지 않는다.
      grid.replaceChildren(windows, ...(day ? [usageGraph(day, speed, ahead)] : []));
    },
  };
}
