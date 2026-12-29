// '발자취' 카드가 그릴 길과 지도의 자리를 계산한다. 화면 없이 Node에서 시험한다.
const rad = Math.PI / 180, earth = 6371; // km
const poor = 200; // 정확도(m)가 이보다 나쁜 위치는 몇 km씩 튀어서 뺀다
const still = .15; // km. 이만큼도 안 움직였으면 머문 것으로 본다
const silent = 3600000, oneDay = 86400000; // 움직였는데 기록이 이보다 오래 비었으면 그사이 길을 모른다

// 웹 지도와 같은 메르카토르. 남북이 곧고 모양이 덜 눌린다.
export const project = (longitude, latitude) => [longitude * rad, Math.log(Math.tan(Math.PI / 4 + latitude * rad / 2))];

function kmBetween(a, b) {
  const across = (b.longitude - a.longitude) * rad * Math.cos((a.latitude + b.latitude) / 2 * rad);
  return Math.hypot(across, (b.latitude - a.latitude) * rad) * earth;
}

// 한국 시각으로 며칠인지. 1970-01-01이 0이고, 하루에 1씩 는다.
export const dayOf = at => Math.floor((at + 9 * 3600000) / oneDay);
export const dayStart = day => day * oneDay - 9 * 3600000;

// points: [{at, latitude, longitude, accuracy}]. legs는 오래된 것부터, day는 그 길로 도착한 날. last는 기록된 가장 새 위치.
export function trace(points) {
  const rows = points.map(point => ({...point, at:Date.parse(point.at)}))
    .filter(({at, latitude, longitude, accuracy}) => Number.isFinite(at) && Number.isFinite(latitude) && Number.isFinite(longitude) && !(accuracy > poor))
    .sort((a, b) => a.at - b.at);
  if (!rows.length) return null;
  const from = rows[0].at, to = rows[rows.length - 1].at;
  const place = ({longitude, latitude}) => project(longitude, latitude);
  const legs = [];
  let here = rows[0], seen = here.at; // 머물던 자리와, 거기서 마지막으로 기록된 때
  for (const row of rows.slice(1)) {
    const km = kmBetween(here, row);
    // 두 위치의 오차가 겹치면 움직인 것이 아니라 흔들린 것이다.
    if (km < Math.max(still, ((here.accuracy ?? 0) + (row.accuracy ?? 0)) / 1000)) { seen = row.at; continue; }
    legs.push({from:place(here), to:place(row), day:dayOf(row.at), km, unsure:row.at - seen > silent});
    here = row; seen = row.at;
  }
  const places = rows.map(place);
  return {from, to, legs, places, last:places[places.length - 1]};
}

// 날짜 띠: 오늘까지 count일. far는 움직인 거리로, 가장 많이 움직인 날이 1이다. 짧은 날도 보이게 제곱근으로 줄인다.
export function dayStrip(legs, today, count = 30) {
  const strip = Array.from({length:count}, (_, i) => ({day:today - count + 1 + i, km:0}));
  for (const {day, km} of legs) { const cell = strip[day - strip[0].day]; if (cell) cell.km += km; }
  const most = Math.max(...strip.map(cell => cell.km));
  return strip.map(cell => ({...cell, far:cell.km ? Math.sqrt(cell.km / most) : 0}));
}

// 띠의 index 자리에서 step 방향으로(0이면 양쪽에서 가장 가까운) 움직인 날. 없으면 -1.
export function movedDay(strip, index, step = 0) {
  const moved = strip.flatMap((cell, i) => cell.km && (step ? (i - index) * step > 0 : true) ? [i] : []);
  return moved.reduce((best, i) => best < 0 || Math.abs(i - index) < Math.abs(best - index) ? i : best, -1);
}

// 처음 고를 날: 가장 새 기록이 있는 날(latest). 그날이 띠 밖이면(기록이 오래됐으면) 길이 지도에서 보일 만큼 움직인 가장 새 날.
// 가장 많이 움직인 날에 견줘 너무 짧은 길은 빨간 점에 가린다.
export function firstDay(strip, latest = null) {
  const at = latest === null ? -1 : strip.findIndex(cell => cell.day === latest);
  return at >= 0 ? at : strip.findLastIndex(cell => cell.far >= .25);
}

// 다닌 곳이 모두 들어오는 자리. 한 동네에만 있었어도 어디인지 알게 leastKm은 보인다. unit = 1px이 몇 투영 단위인지.
export function fitView(places, width, height, pad, leastKm = 30) {
  const xs = places.map(([x]) => x), ys = places.map(([, y]) => y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const y = (y0 + y1) / 2, least = leastKm / earth * Math.cosh(y);
  return {x:(x0 + x1) / 2, y, unit:Math.max(Math.max(x1 - x0, least) / (width - pad * 2), Math.max(y1 - y0, least) / (height - pad * 2))};
}

// 고른 날 다닌 곳. 거의 안 움직인 날도 길이 보이게 그날만 크게 볼 때 쓴다.
export const dayPlaces = (legs, day) => legs.filter(leg => leg.day === day).flatMap(leg => [leg.from, leg.to]);

// 두 자리 사이. 배율은 비율로 섞고, 가운데는 배율에 맞춰 옮겨야 고르게 다가간다.
export function viewBetween(a, b, t) {
  const unit = a.unit * (b.unit / a.unit) ** t;
  const s = Math.abs(a.unit - b.unit) < a.unit * 1e-6 ? t : (a.unit - unit) / (a.unit - b.unit);
  return {unit, x:a.x + (b.x - a.x) * s, y:a.y + (b.y - a.y) * s};
}
