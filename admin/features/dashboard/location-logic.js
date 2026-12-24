// '집에서 떨어진 거리' 카드가 그릴 선을 만든다. 화면 없이 Node에서 시험한다.
const day = 24 * 3600000, kst = 9 * 3600000;
const gap = 3 * 3600000; // 이보다 오래 기록이 없으면 그동안 어디 있었는지 모르니 선을 나눈다

const dayStart = at => Math.floor((at + kst) / day) * day - kst;

// 세로 눈금: 1·2·5 단위로 세 줄까지
function gridSteps(top) {
  const unit = 10 ** Math.floor(Math.log10(top));
  const step = [unit / 5, unit / 2, unit, unit * 2, unit * 5].find(size => top / size < 4);
  const lines = [];
  for (let n = 1; n * step < top; n += 1) lines.push(Number((n * step).toPrecision(2)));
  return lines;
}

// points: [{at, km}]. x는 첫 날 0시(0)부터 마지막 날 24시(1)까지, y는 집(0)부터 위끝(1)까지.
export function distanceLine(points) {
  const rows = points.map(({at, km}) => ({at:Date.parse(at), km}))
    .filter(({at, km}) => Number.isFinite(at) && Number.isFinite(km)).sort((a, b) => a.at - b.at);
  if (!rows.length) return null;
  const last = rows[rows.length - 1];
  const from = dayStart(rows[0].at), to = dayStart(last.at) + day;
  const far = rows.reduce((best, row) => row.km > best.km ? row : best);
  const top = Math.max(far.km, 1) * 1.15; // 위에 숫자 자리를 두고, 집에만 있던 때 작은 흔들림이 커 보이지 않게 1km는 둔다
  const place = ({at, km}) => ({x:(at - from) / (to - from), y:km / top});
  const segments = [];
  rows.forEach((row, i) => {
    if (!i || row.at - rows[i - 1].at > gap) segments.push([]);
    segments[segments.length - 1].push(place(row));
  });
  const days = [];
  for (let at = from; at < to; at += day) days.push({at, x:(at - from) / (to - from)});
  return {
    segments, days, last:last.at,
    grid:gridSteps(top).map(km => ({km, y:km / top})),
    far:far.km >= .1 ? {...place(far), ...far} : null,
  };
}

export const kmText = km => `${km < 10 ? Math.round(km * 10) / 10 : Math.round(km)}km`;
