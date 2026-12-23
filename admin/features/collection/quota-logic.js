// Claude 한도 행(model_quota_latest)에서 카드에 그릴 값만 뽑는다. 화면 없이 Node에서 시험한다.
// 새 열(severity·locked_reason)은 비어 있을 수 있다.
const lowAt = 20;

export function percent(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}
// 모르는 상태값이 와도 normal이 아니면 주의로 본다.
const alarming = severity => typeof severity === 'string' && severity !== '' && severity !== 'normal';

export function claudeWindow(rows, minutes) {
  const row = rows.find(r => r.provider === 'anthropic' && r.window_minutes === minutes) ?? null;
  const remaining = percent(row?.remaining_pct);
  return {
    row, remaining,
    locked:row?.locked_reason || null,
    warn:!!row?.locked_reason || (remaining !== null && (remaining <= lowAt || alarming(row.severity))),
  };
}

// 재설정까지 남은 시간을 초 단위 시계로. 하루가 넘으면 앞에 일을 붙이고, 지난 시각은 0에서 멈춘다.
export function countdown(at, now = Date.now()) {
  const left = Math.max(0, Math.ceil((at - now) / 1000));
  const two = n => String(n).padStart(2, '0');
  const [d, h, m, s] = [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
  return d ? `${d}일 ${two(h)}:${two(m)}:${two(s)}` : `${h}:${two(m)}:${two(s)}`;
}
// 읽기 프로그램용 말. 초마다 바뀌지 않게 분까지만 쓴다.
export function resetText(at, now = Date.now()) {
  if (at <= now) return '재설정됨';
  const minutes = Math.ceil((at - now) / 60000);
  const [d, h, m] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60];
  const parts = d ? [`${d}일`, h && `${h}시간`] : [h && `${h}시간`, m && `${m}분`];
  return '재설정까지 ' + parts.filter(Boolean).join(' ');
}

// 최근 한 시간 남짓의 이력으로 본 시간당 사용 속도(%). 20분도 안 되는 기록이면 null.
// 중간에 남은 양이 채워졌으면(재설정) 그 뒤부터만 센다. 재설정 시각이 그대로인 채 채워지는 일도 있어 값도 본다.
const speedSpan = 65 * 60000, speedMin = 20 * 60000;
const roundingNoise = 1; // 정수로 적힌 옛 행과 소수로 적힌 새 행 사이의 차이
export function usageSpeed(history, minutes) {
  const rows = history
    .filter(r => r.window_minutes === minutes && percent(r.remaining_pct) !== null && Number.isFinite(Date.parse(r.checked_at)))
    .map(r => ({at:Date.parse(r.checked_at), left:r.remaining_pct, reset:Date.parse(r.resets_at)}))
    .sort((a, b) => b.at - a.at);
  const [last] = rows;
  if (!last) return null;
  let first = last;
  for (const row of rows.slice(1)) {
    const refilled = first.left - row.left > roundingNoise || Math.abs(first.reset - row.reset) > 5 * 60000;
    if (last.at - row.at > speedSpan || refilled) break;
    first = row;
  }
  if (last.at - first.at < speedMin) return null;
  const speed = Math.max(0, first.left - last.left) / ((last.at - first.at) / 3600000);
  return speed >= 10 ? Math.round(speed) : Math.round(speed * 10) / 10;
}

// 최근 24시간 동안 5시간 한도에서 쓴 %. x는 0(24시간 전)~1. 오른쪽 끝(1)은 다음 초기화이고, 그 시각을 모르면 asOf다.
// 창(resets_at이 같은 행들)마다 선을 따로 두어 초기화를 넘어 잇지 않고, 지난 초기화 시각은 resets에 담는다.
const daySpan = 24 * 3600000, windowSpan = 5 * 3600000, sameReset = 5 * 60000;
export function usageDay(history, row, asOf, next = null) {
  const from = asOf - daySpan;
  const to = next !== null && next > asOf ? next : asOf;
  const byTime = new Map();
  for (const r of [...history, row]) {
    const at = Date.parse(r?.checked_at);
    if (r?.window_minutes !== 300 || percent(r.remaining_pct) === null || !(at <= asOf)) continue;
    byTime.set(at, {at, used:100 - r.remaining_pct, reset:r.resets_at ? Date.parse(r.resets_at) : null});
  }
  const windows = [];
  for (const point of [...byTime.values()].sort((a, b) => a.at - b.at)) {
    const open = windows[windows.length - 1];
    const before = open?.points[open.points.length - 1];
    const same = open && (open.reset === null || point.reset === null ? open.reset === point.reset : Math.abs(open.reset - point.reset) <= sameReset);
    if (same && before.used - point.used <= roundingNoise) { open.points.push(point); continue; }
    // 새 창은 시작 시각에 0에서 출발한다. 같은 창이 중간에 채워진 경우는 시작을 모르니 그 기록부터 그린다.
    const start = !same && point.reset !== null ? point.reset - windowSpan : null;
    const known = start !== null && start < point.at && !(before && start < before.at);
    windows.push({reset:point.reset, points:known ? [{at:start, used:0}, point] : [point]});
  }
  const x = at => (at - from) / (to - from);
  // 왼쪽 끝을 걸치는 선은 그 자리의 값을 이어 구해 자른다.
  const segments = windows.map(({points}) => {
    const first = points.findIndex(p => p.at >= from);
    if (first < 0) return [];
    const kept = points.slice(first), prev = points[first - 1];
    if (prev && kept[0].at > from) {
      const part = (from - prev.at) / (kept[0].at - prev.at);
      kept.unshift({at:from, used:prev.used + (kept[0].used - prev.used) * part});
    }
    return kept.map(p => ({x:x(p.at), used:p.used}));
  }).filter(points => points.length);
  if (!segments.length) return null;
  const resets = [...new Set(windows.map(w => w.reset))].filter(at => at !== null && at >= from && at <= asOf).map(x);
  return {segments, resets, next:to > asOf, x};
}

// 지금 속도가 이어지면 초기화 때 몇 %일지, 그 전에 한도에 닿으면 언제인지.
export function usageAhead(row, speed, next, now) {
  const used = 100 - (percent(row?.remaining_pct) ?? 0);
  const at = Date.parse(row?.checked_at);
  if (speed === null || next === null || next <= now || used >= 100 || row.locked_reason || !(at < next)) return null;
  const expected = used + speed * (next - at) / 3600000;
  if (expected < 100) return {at:next, used:expected, full:false};
  return {at:at + (100 - used) / speed * 3600000, used:100, full:true};
}

// 이번 주 한도에서 쓴 양을 5시간 창마다 나눈 몫(주간 한도의 %), 오래된 것부터. 합은 지금까지 쓴 양과 같다.
// 한 주에도 여러 번 채워질 수 있어 마지막으로 채워진 뒤부터 센다. 창이 없던 때 쓴 양은 직전 창에 넣는다.
export function weeklyPieces(history, row) {
  if (!row || percent(row.remaining_pct) === null) return [];
  const resetAt = r => r.resets_at ? Date.parse(r.resets_at) : null;
  const weekly = new Map(), shortReset = new Map();
  for (const r of [...history, row]) {
    const at = Date.parse(r.checked_at);
    if (!Number.isFinite(at) || percent(r.remaining_pct) === null) continue;
    if (r.window_minutes === 10080) weekly.set(at, {at, used:100 - r.remaining_pct, reset:resetAt(r)});
    if (r.window_minutes === 300) shortReset.set(at, resetAt(r));
  }
  const readings = [...weekly.values()].sort((a, b) => a.at - b.at);
  let begin = readings.length - 1;
  while (begin > 0) {
    const [before, after] = [readings[begin - 1], readings[begin]];
    if (before.used - after.used > roundingNoise || Math.abs(before.reset - after.reset) > sameReset) break;
    begin -= 1;
  }
  // 창마다 마지막에 본 누적 사용량
  const ends = [];
  let current = null;
  for (const {at, used} of readings.slice(begin)) {
    const reset = shortReset.get(at) ?? null;
    const nextWindow = reset !== null && current !== null && Math.abs(reset - current) > sameReset;
    if (nextWindow) ends.push(used); else ends[Math.max(0, ends.length - 1)] = used;
    if (reset !== null) current = reset;
  }
  // 반올림 때문에 누적이 뒤로 간 곳은 뒤 값에 맞춘다.
  for (let i = ends.length - 2; i >= 0; i -= 1) ends[i] = Math.min(ends[i], ends[i + 1]);
  return ends.map((end, i) => end - (ends[i - 1] ?? 0)).filter(share => share > 1e-6);
}
