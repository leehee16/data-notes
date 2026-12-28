// '한 달 흔적' 카드가 그릴 길과 지도의 자리를 계산한다. 화면 없이 Node에서 시험한다.
const rad = Math.PI / 180, earth = 6371; // km
const poor = 200; // 정확도(m)가 이보다 나쁜 위치는 몇 km씩 튀어서 뺀다
const still = .15; // km. 이만큼도 안 움직였으면 머문 것으로 본다
const silent = 3600000; // 움직였는데 기록이 이보다 오래 비었으면 그사이 길을 모른다

// 웹 지도와 같은 메르카토르. 남북이 곧고 모양이 덜 눌린다.
export const project = (longitude, latitude) => [longitude * rad, Math.log(Math.tan(Math.PI / 4 + latitude * rad / 2))];

function kmBetween(a, b) {
  const across = (b.longitude - a.longitude) * rad * Math.cos((a.latitude + b.latitude) / 2 * rad);
  return Math.hypot(across, (b.latitude - a.latitude) * rad) * earth;
}

// points: [{at, latitude, longitude, accuracy}]. legs는 오래된 것부터, age는 가장 새 길 0, days일 전 1. last는 기록된 가장 새 위치.
export function trace(points, days = 30) {
  const rows = points.map(point => ({...point, at:Date.parse(point.at)}))
    .filter(({at, latitude, longitude, accuracy}) => Number.isFinite(at) && Number.isFinite(latitude) && Number.isFinite(longitude) && !(accuracy > poor))
    .sort((a, b) => a.at - b.at);
  if (!rows.length) return null;
  const from = rows[0].at, to = rows[rows.length - 1].at;
  const place = ({longitude, latitude}) => project(longitude, latitude);
  const legs = [];
  let here = rows[0], seen = here.at; // 머물던 자리와, 거기서 마지막으로 기록된 때
  for (const row of rows.slice(1)) {
    if (kmBetween(here, row) < still) { seen = row.at; continue; }
    legs.push({from:place(here), to:place(row), age:Math.min(1, (to - row.at) / (days * 86400000)), unsure:row.at - seen > silent});
    here = row; seen = row.at;
  }
  const places = rows.map(place);
  return {from, to, legs, places, last:places[places.length - 1]};
}

// 다닌 곳이 모두 들어오는 자리. 한 동네에만 있었어도 어디인지 알게 leastKm은 보인다. unit = 1px이 몇 투영 단위인지.
export function fitView(places, width, height, pad, leastKm = 30) {
  const xs = places.map(([x]) => x), ys = places.map(([, y]) => y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const y = (y0 + y1) / 2, least = leastKm / earth * Math.cosh(y);
  return {x:(x0 + x1) / 2, y, unit:Math.max(Math.max(x1 - x0, least) / (width - pad * 2), Math.max(y1 - y0, least) / (height - pad * 2))};
}
