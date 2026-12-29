// 대시보드 카드 '발자취': 휴대폰이 보낸 최근 30일의 위치를 옅은 지도 위에 길로 잇는다. 아래 날짜 띠에서 고른 날의 길만 짙고, 그날만 크게 볼 수 있다. 빨간 점은 기록된 가장 새 위치다.
import {button, el, empty, icon, iconButton} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {readFunction} from '../../shared/warehouse.js';
import {dayOf, dayPlaces, dayStart, dayStrip, firstDay, fitView, movedDay, trace, viewBetween} from './location-logic.js';
import {drawMap, unpackMap, unpackNear} from './location-map.js';

const date = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', month:'long', day:'numeric'});

const readPoints = async (client, signal) => (await readFunction(client, 'location-path', {signal:() => signal})).points;

async function readJson(name, signal) {
  const response = await fetch(new URL(name, import.meta.url), {signal});
  if (!response.ok) throw new Error(name + ' ' + response.status);
  return response.json();
}

// 카드 CSS의 색을 캔버스에 쓸 값으로 읽는다. 섞은 색도 숫자가 되게 한 점을 칠해 본다.
function readLook(canvas) {
  const pen = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
  const rgb = name => {
    canvas.style.color = `var(${name})`;
    pen.fillStyle = getComputedStyle(canvas).color;
    pen.fillRect(0, 0, 1, 1);
    return [...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  };
  const text = color => `rgb(${color.map(Math.round).join(' ')})`;
  const look = {sea:text(rgb('--panel')), land:text(rgb('--map-land')), line:text(rgb('--map-line')), name:text(rgb('--quiet')), route:text(rgb('--ink')), rest:text(rgb('--map-rest')),
    last:text(rgb('--bad-mark')), font:getComputedStyle(canvas).fontFamily};
  canvas.style.removeProperty('color');
  return look;
}

const zoomIn = 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4M8 11h6M11 8v6', zoomOut = 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4M8 11h6';
const moving = 380; // ms

function traceMap(map, route, signal) {
  const canvas = el('canvas', null, 'location-map'), element = el('div', null, 'location-stage');
  canvas.setAttribute('role', 'img');
  let day = null, zoomed = false, near = null, asked = null;
  let view = null, close = 0, frame = 0, look = null;
  const goal = () => {
    const {clientWidth:width, clientHeight:height} = canvas;
    return zoomed ? fitView(dayPlaces(route.legs, day), width, height, height * .13, 3) : fitView(route.places, width, height, height * .09);
  };
  const draw = () => {
    const {clientWidth:width, clientHeight:height} = canvas;
    const ratio = Math.min(3, devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    drawMap(canvas.getContext('2d'), {width, height, ratio, map, near, legs:route.legs, day, last:route.last, look, view, close, corner:day === null ? 0 : 48});
  };
  const settle = () => {
    cancelAnimationFrame(frame);
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    look = readLook(canvas);
    view = goal(); close = zoomed ? 1 : 0;
    draw();
  };
  const go = () => {
    cancelAnimationFrame(frame);
    if (!view || matchMedia('(prefers-reduced-motion: reduce)').matches) { settle(); return; }
    const from = view, to = goal(), began = close, end = zoomed ? 1 : 0;
    let start = null;
    const step = now => {
      start ??= now;
      const t = Math.min(1, (now - start) / moving), eased = 1 - (1 - t) ** 3;
      if (t === 1) { settle(); return; }
      view = viewBetween(from, to, eased);
      close = began + (end - began) * eased;
      draw();
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  // 동네 지도는 처음 크게 볼 때 받는다. 못 받으면 경계와 동 이름 없이 그리고, 다음에 다시 받는다.
  const readNear = () => {
    asked ??= readJson('./location-near.json', signal).then(raw => { near = unpackNear(raw); if (zoomed && close === 1) draw(); }, () => { asked = null; });
  };
  // 그날 움직인 길이 있어야 그날만 크게 볼 수 있다.
  const hasLegs = when => route.legs.some(leg => leg.day === when);
  const glass = iconButton('고른 날 크게 보기', zoomIn, {onClick:() => shown.zoom(!zoomed)});
  glass.setAttribute('aria-pressed', false);
  const setZoom = next => {
    zoomed = next;
    glass.setAttribute('aria-pressed', zoomed);
    glass.replaceChildren(icon(zoomed ? zoomOut : zoomIn));
    if (zoomed) readNear();
  };
  const shown = {element,
    get zoomed() { return zoomed; },
    show(next) {
      day = next;
      if (zoomed && !hasLegs(day)) setZoom(false); // 길이 없는 날을 고르면 한 달 전체로 돌아간다
      glass.hidden = !hasLegs(day);
      canvas.setAttribute('aria-label', (day === null ? '' : hasLegs(day) ? `${date.format(dayStart(day))}에 다닌 길과 ` : `${date.format(dayStart(day))}에 `) + '마지막으로 기록된 위치');
      if (zoomed) go(); else settle();
    },
    zoom(next) {
      if (day === null || next === zoomed || next && !hasLegs(day)) return;
      setZoom(next);
      go();
    },
    dispose() { cancelAnimationFrame(frame); resized.disconnect(); themed.disconnect(); }};
  // 칸 크기나 밝기가 바뀌면 다시 그린다.
  const resized = new ResizeObserver(settle), themed = new MutationObserver(settle);
  resized.observe(canvas);
  themed.observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});
  element.append(canvas);
  if (route.legs.length) element.append(glass);
  return shown;
}

// 날짜 띠: 하루가 막대 하나고, 많이 움직인 날일수록 길다. 누르면 가장 가까운 움직인 날이 크게 보이고, 그날을 다시 누르면 한 달로 돌아간다.
// 끄는 동안은 한 달 전체에서 날만 바뀌고, 떼면 그날로 다가간다.
function daySlider(strip, map, latest = null) {
  const bars = strip.map(({km, far}) => {
    const bar = el('i');
    if (km) { bar.className = 'moved'; bar.style.setProperty('--far', far.toFixed(3)); }
    return bar;
  });
  const row = el('div', null, 'location-bars'), label = el('b'), slider = el('div', null, 'location-days');
  row.append(...bars); slider.append(row, label);
  let picked = -1;
  const pick = index => {
    if (index < 0 || index === picked) return;
    bars[picked]?.classList.remove('picked');
    picked = index;
    bars[picked].classList.add('picked');
    label.textContent = date.format(dayStart(strip[picked].day));
    slider.style.setProperty('--at', (picked + .5) / strip.length);
    slider.setAttribute('aria-valuenow', picked);
    slider.setAttribute('aria-valuetext', label.textContent);
    map.show(strip[picked].day);
  };
  const first = firstDay(strip, latest);
  if (first < 0) { map.show(null); return slider; }
  slider.tabIndex = 0;
  for (const [name, value] of [['role', 'slider'], ['aria-label', '날짜'], ['aria-valuemin', 0], ['aria-valuemax', strip.length - 1]]) slider.setAttribute(name, value);
  const reach = event => {
    const {left, width} = row.getBoundingClientRect();
    pick(movedDay(strip, (event.clientX - left) / width * strip.length - .5));
  };
  let press = null; // {x, picked, zoomed, dragged}
  slider.addEventListener('pointerdown', event => {
    if (event.button) return;
    slider.setPointerCapture(event.pointerId);
    press = {x:event.clientX, picked, zoomed:map.zoomed, dragged:false};
  });
  slider.addEventListener('pointermove', event => {
    if (!press || !press.dragged && Math.abs(event.clientX - press.x) < 6) return;
    if (!press.dragged) { press.dragged = true; map.zoom(false); }
    reach(event);
  });
  slider.addEventListener('pointerup', event => {
    if (!press) return;
    const {picked:before, zoomed, dragged} = press;
    press = null;
    reach(event);
    map.zoom(dragged || !zoomed || picked !== before);
  });
  slider.addEventListener('pointercancel', () => { press = null; });
  slider.addEventListener('keydown', event => {
    const next = {ArrowLeft:() => movedDay(strip, picked, -1), ArrowDown:() => movedDay(strip, picked, -1),
      ArrowRight:() => movedDay(strip, picked, 1), ArrowUp:() => movedDay(strip, picked, 1),
      Home:() => movedDay(strip, 0), End:() => movedDay(strip, strip.length - 1)}[event.key];
    if (!next) return;
    event.preventDefault();
    pick(next());
  });
  pick(first);
  return slider;
}

export function createLocationCard({client}) {
  const element = el('section', null, 'workspace-section location-card');
  const title = el('h2', '발자취');
  title.id = 'location-title';
  element.setAttribute('aria-labelledby', title.id);
  const body = el('div', null, 'location-body');
  element.append(title, body);
  const notice = createNotice(element);
  const request = new AbortController();
  let shown = null;
  const load = async () => {
    body.replaceChildren();
    try {
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)]);
      const [points, map] = await Promise.all([readPoints(client, signal), readJson('./location-map.json', signal).then(unpackMap)]);
      if (request.signal.aborted) return;
      notice.clear();
      const route = trace(points);
      if (route) {
        shown = traceMap(map, route, request.signal);
        const view = el('div', null, 'location-view');
        view.append(shown.element, daySlider(dayStrip(route.legs, dayOf(Date.now())), shown, dayOf(route.to)));
        body.replaceChildren(view);
      }
      else body.replaceChildren(empty('아직 위치 기록이 없어요.'));
    } catch {
      if (request.signal.aborted) return;
      notice.bad('위치 기록을 불러오지 못했어요. 다시 읽기를 눌러 주세요.');
      body.replaceChildren(button('다시 읽기', {small:true, onClick:load}));
    }
  };
  void load();
  return {element, dispose() { request.abort(); shown?.dispose(); }};
}
