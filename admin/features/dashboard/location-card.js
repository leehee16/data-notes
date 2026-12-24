// 대시보드 카드: 휴대폰이 보낸 위치가 집에서 얼마나 떨어졌는지를 날짜를 따라 그린 선. 자료는 하루에 한 번, 전날 것까지 들어온다.
import {button, el, empty} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {distanceLine, kmText} from './location-logic.js';

const DW_URL = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/location-distance';
const svgNS = 'http://www.w3.org/2000/svg';
const korea = options => new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', ...options});
const date = korea({month:'long', day:'numeric'}), dayNumber = korea({day:'numeric'});
const clock = korea({hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
const moment = at => `${date.format(at)} ${clock.format(at)}`;

async function readPoints(client, signal) {
  const {data} = await client.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('no session');
  const response = await fetch(DW_URL, {method:'POST', signal, cache:'no-store', headers:{Authorization:'Bearer ' + token}});
  if (!response.ok) throw new Error('location-distance ' + response.status);
  return (await response.json()).points;
}

function drawing({segments, days, grid, far, last}) {
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${date.format(days[0].at)}부터 ${date.format(last)}까지 집에서 떨어진 거리.`
    + (far ? ` 가장 멀던 때는 ${moment(far.at)}, ${kmText(far.km)}` : ''));
  const shape = (d, className) => {
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', className);
    svg.append(path);
  };
  const across = x => (x * 100).toFixed(2), up = y => (100 - y * 100).toFixed(2);
  for (const {x} of days.slice(1)) shape(`M${across(x)},0V100`, 'location-day-line');
  for (const {y} of grid) shape(`M0,${up(y)}H100`, 'location-grid-line');
  const path = line => line.map(({x, y}) => `${across(x)},${up(y)}`).join('L');
  // 기록이 빈 동안은 가는 흐린 선으로만 두어, 기록된 굵은 선과 섞이지 않게 한다.
  segments.slice(1).forEach((line, i) => shape(`M${path([segments[i].at(-1), line[0]])}`, 'location-gap'));
  for (const line of segments) shape(line.length > 1 ? `M${path(line)}` : `M${path(line)}h0`, 'location-line');
  return svg;
}

function chart(line) {
  const box = el('div', null, 'location-chart');
  const plot = el('div', null, 'location-plot');
  const mark = (text, className, x, y) => {
    const node = el('span', text, className);
    if (x !== null) node.style.left = `${x * 100}%`;
    node.style.bottom = `${y * 100}%`;
    node.setAttribute('aria-hidden', 'true');
    plot.append(node);
    return node;
  };
  plot.append(drawing(line));
  for (const {km, y} of line.grid) {
    // 가장 멀던 때의 숫자가 왼쪽에 있으면 바로 옆 눈금 글자와 겹치니 눈금 글자를 뺀다.
    if (line.far?.x < .4 && line.far.y - y < .16) continue;
    mark(kmText(km), 'location-grid-label', null, y);
  }
  if (line.far) {
    mark(null, 'location-dot', line.far.x, line.far.y);
    const label = mark(kmText(line.far.km), 'location-far', line.far.x, line.far.y);
    // 끝에 붙으면 글자가 카드 밖으로 나가지 않게 안쪽으로 뻗는다.
    if (line.far.x < .12) label.dataset.edge = 'start';
    if (line.far.x > .88) label.dataset.edge = 'end';
  }
  const days = el('div', null, 'location-days');
  days.setAttribute('aria-hidden', 'true');
  days.append(...line.days.map(({at}) => el('span', dayNumber.format(at).replace('일', ''))));
  box.append(plot, days, el('p', `마지막 기록 ${moment(line.last)}`, 'location-last'));
  return box;
}

export function createLocationCard({client}) {
  const element = el('section', null, 'workspace-section location-card');
  const title = el('h2', '집에서 떨어진 거리');
  title.id = 'location-title';
  element.setAttribute('aria-labelledby', title.id);
  const body = el('div', null, 'location-body');
  element.append(title, body);
  const notice = createNotice(element);
  const request = new AbortController();
  const load = async () => {
    body.replaceChildren();
    try {
      const line = distanceLine(await readPoints(client, AbortSignal.any([request.signal, AbortSignal.timeout(15000)])));
      if (request.signal.aborted) return;
      notice.clear();
      body.replaceChildren(line ? chart(line) : empty('아직 위치 기록이 없어요.'));
    } catch {
      if (request.signal.aborted) return;
      notice.bad('위치 기록을 불러오지 못했어요. 다시 읽기를 눌러 주세요.');
      body.replaceChildren(button('다시 읽기', {small:true, onClick:load}));
    }
  };
  void load();
  return {element, dispose() { request.abort(); }};
}
