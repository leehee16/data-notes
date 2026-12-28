// 대시보드 카드 '한 달 흔적': 휴대폰이 보낸 최근 30일의 위치를 옅은 지도 위에 길로 잇는다. 오래된 길일수록 옅고, 빨간 점은 기록된 가장 새 위치다.
import {button, el, empty} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {fitView, trace} from './location-logic.js';
import {drawMap, unpackMap} from './location-map.js';

const DW_URL = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/location-path';
const date = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', month:'long', day:'numeric'});

async function readPoints(client, signal) {
  const {data} = await client.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('no session');
  const response = await fetch(DW_URL, {method:'POST', signal, cache:'no-store', headers:{Authorization:'Bearer ' + token}});
  if (!response.ok) throw new Error('location-path ' + response.status);
  return (await response.json()).points;
}

async function readMap(signal) {
  const response = await fetch(new URL('./location-map.json', import.meta.url), {signal});
  if (!response.ok) throw new Error('location-map ' + response.status);
  return unpackMap(await response.json());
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
  const land = rgb('--map-land'), ink = rgb('--ink');
  const look = {sea:text(rgb('--panel')), land:text(land), line:text(rgb('--map-line')), name:text(rgb('--quiet')), last:text(rgb('--bad-mark')), font:getComputedStyle(canvas).fontFamily,
    route:age => text(ink.map((value, i) => value + (land[i] - value) * age * .72))};
  canvas.style.removeProperty('color');
  return look;
}

function traceMap(map, route) {
  const canvas = el('canvas', null, 'location-map');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${date.format(route.from)}부터 ${date.format(route.to)}까지 다닌 길과 마지막으로 기록된 위치`);
  const draw = () => {
    const {clientWidth:width, clientHeight:height} = canvas;
    if (!width || !height) return;
    const ratio = Math.min(3, devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    drawMap(canvas.getContext('2d'), {width, height, ratio, map, legs:route.legs, last:route.last, look:readLook(canvas), view:fitView(route.places, width, height, width * .1)});
  };
  // 칸 크기나 밝기가 바뀌면 다시 그린다.
  const resized = new ResizeObserver(draw), themed = new MutationObserver(draw);
  resized.observe(canvas);
  themed.observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});
  return {canvas, dispose() { resized.disconnect(); themed.disconnect(); }};
}

export function createLocationCard({client}) {
  const element = el('section', null, 'workspace-section location-card');
  const title = el('h2', '한 달 흔적');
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
      const [points, map] = await Promise.all([readPoints(client, signal), readMap(signal)]);
      if (request.signal.aborted) return;
      notice.clear();
      const route = trace(points);
      if (route) { shown = traceMap(map, route); body.replaceChildren(shown.canvas); }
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
