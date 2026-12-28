// 발자취 지도: 바다, 행정구역 경계, 큰길과 도시 이름만 담은 location-map.json을 캔버스에 직접 그린다.
// 지도 조각을 밖에서 받지 않아서, 어디를 보는지가 다른 서비스로 나가지 않는다.
import {project} from './location-logic.js';

// 자료 출처는 파일의 source에 있다. 파일의 선은 [첫 경도, 첫 위도, 다음 점까지의 차이 …]이고 단위는 0.0001도다.
function line(packed) {
  const xy = [], box = [Infinity, Infinity, -Infinity, -Infinity];
  let longitude = 0, latitude = 0;
  for (let i = 0; i < packed.length; i += 2) {
    longitude += packed[i]; latitude += packed[i + 1];
    const [x, y] = project(longitude / 1e4, latitude / 1e4);
    xy.push(x, y);
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
  }
  return {xy, box};
}
const named = rows => rows.map(([name, longitude, latitude]) => ({name, at:project(longitude / 1e4, latitude / 1e4)}));

export function unpackMap(raw) {
  const lines = name => raw[name].map(line);
  return {land:lines('land'), country:lines('country'), province:lines('province'), district:lines('district'), road:lines('road'),
    cities:named(raw.cities)};
}

// 읍·면·동 경계와 이름(location-near.json). 하루를 크게 볼 때만 받는다.
export const unpackNear = raw => ({dong:raw.dong.map(line), names:named(raw.names)});

// look: {sea, land, line, name, route, rest, last, font}. route는 고른 날(day)의 길, rest는 나머지 날의 길, last는 기록된 가장 새 위치. 색은 카드 CSS에서 읽어 온다.
// close: 0이면 한 달 전체, 1이면 고른 날만 크게. 사이 값은 옮겨 가는 중이라 이름을 쓰지 않는다. corner: 오른쪽 위 버튼 자리(px).
export function drawMap(ctx, {width, height, ratio, map, near, legs, day, last, view, look, close = 0, corner = 0}) {
  const X = x => width / 2 + (x - view.x) / view.unit, Y = y => height / 2 - (y - view.y) / view.unit;
  const left = view.x - width / 2 * view.unit, right = view.x + width / 2 * view.unit;
  const low = view.y - height / 2 * view.unit, high = view.y + height / 2 * view.unit;
  const path = lines => {
    ctx.beginPath();
    for (const {xy, box} of lines) {
      if (box[2] < left || box[0] > right || box[3] < low || box[1] > high) continue;
      let lastX = X(xy[0]), lastY = Y(xy[1]);
      ctx.moveTo(lastX, lastY);
      for (let i = 2; i < xy.length; i += 2) {
        const x = X(xy[i]), y = Y(xy[i + 1]);
        // 1px도 안 떨어진 점은 건너뛰되 선의 끝은 지킨다.
        if (i < xy.length - 2 && Math.abs(x - lastX) + Math.abs(y - lastY) < 1) continue;
        ctx.lineTo(x, y); lastX = x; lastY = y;
      }
    }
  };
  const fill = lines => { path(lines); ctx.fill('evenodd'); };
  const stroke = (lines, alpha) => { ctx.globalAlpha = alpha; path(lines); ctx.stroke(); ctx.globalAlpha = 1; };

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.fillStyle = look.sea; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = look.land; fill(map.land); fill(map.country);
  ctx.strokeStyle = look.line; ctx.lineWidth = 1;
  // 구·군 경계는 가까이 볼 때만. 넓게 보면 촘촘해서 길을 가린다.
  const km = width * view.unit * 6371 / Math.cosh(view.y);
  const ramp = value => Math.min(1, Math.max(0, value));
  stroke(map.district, .8 * ramp((130 - km) / 70));
  if (near && km < 26) stroke(near.dong, .8 * ramp((26 - km) / 8));
  // 큰길 자료는 1km쯤 어긋나서 동네를 볼 때는 뺀다.
  stroke(map.road, .7 * ramp((km - 20) / 20));
  stroke(map.province, 1);

  // 고른 날의 길이 다른 날의 길 위에 오게 나중에 긋는다. 기록이 비어 모르는 길은 가는 점선이다.
  const covered = []; // 길이 지나는 자리: 도시 이름이 비켜 간다
  const own = legs.filter(leg => leg.day === day), others = close < 1 ? legs.filter(leg => leg.day !== day) : [];
  for (const {from, to, unsure, day:when} of [...others, ...own]) {
    const ax = X(from[0]), ay = Y(from[1]), bx = X(to[0]), by = Y(to[1]);
    ctx.globalAlpha = when === day ? 1 : 1 - close;
    ctx.strokeStyle = when === day ? look.route : look.rest; ctx.lineWidth = unsure ? 1 : 2; ctx.setLineDash(unsure ? [1, 4] : []);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 5) || 1;
    for (let i = 0; i <= steps; i += 1) covered.push([ax + (bx - ax) * i / steps, ay + (by - ay) * i / steps]);
  }
  // 동네에서 선은 기록 사이를 곧게 이은 것뿐이라, 실제로 기록된 자리를 점으로 찍는다.
  const spots = close * ramp((26 - km) / 8);
  ctx.setLineDash([]); ctx.globalAlpha = spots; ctx.fillStyle = look.route;
  if (spots) for (const [x, y] of own.flatMap(leg => [leg.from, leg.to])) { ctx.beginPath(); ctx.arc(X(x), Y(y), 3, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;

  // 기록된 가장 새 위치. 길과 섞이지 않게 땅 색 테두리를 두른다.
  const lastX = X(last[0]), lastY = Y(last[1]), dot = 5;
  for (const [radius, color] of [[dot + 2, look.land], [dot, look.last]]) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(lastX, lastY, radius, 0, Math.PI * 2); ctx.fill();
  }
  for (const dx of [-dot, 0, dot]) for (const dy of [-dot, 0, dot]) covered.push([lastX + dx, lastY + dy]);

  if (close > 0 && close < 1) return;
  // 동네에서는 가운데에 가까운 동 이름부터, 그보다 넓으면 큰 도시부터. 길이나 다른 이름과 겹치면 옆자리를 찾고, 없으면 뺀다.
  const size = 12, names = [];
  ctx.font = `500 ${size}px ${look.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = look.name;
  const far = ({at:[x, y]}) => Math.hypot(x - view.x, y - view.y);
  const places = near && km < 20 ? near.names.filter(({at:[x, y]}) => x > left && x < right && y > low && y < high).sort((a, b) => far(a) - far(b)) : map.cities;
  for (const {name, at} of places) {
    const cx = X(at[0]), cy = Y(at[1]);
    if (cx < 0 || cx > width || cy < 0 || cy > height) continue;
    const half = ctx.measureText(name).width / 2, side = half + 7, up = size / 2 + 6;
    const spot = [[0, 0], [side, 0], [-side, 0], [0, -up], [0, up], [side, -up], [-side, up]]
      .map(([dx, dy]) => [cx + dx - half - 2, cy + dy - size / 2 - 1, cx + dx + half + 2, cy + dy + size / 2 + 1])
      .find(([x0, y0, x1, y1]) => x0 > 6 && x1 < width - 6 && y0 > 6 && y1 < height - 6
        && !(x1 > width - corner && y0 < corner)
        && !covered.some(([x, y]) => x > x0 && x < x1 && y > y0 && y < y1)
        && !names.some(([a, b, c, d]) => x0 - 9 < c && x1 + 9 > a && y0 - 9 < d && y1 + 9 > b));
    if (!spot) continue;
    names.push(spot);
    ctx.fillText(name, (spot[0] + spot[2]) / 2, (spot[1] + spot[3]) / 2);
  }
}
