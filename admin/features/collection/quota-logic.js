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

// 지금 5시간 창에서 쓴 양의 흐름: x는 창 안의 위치(0 시작, 1 재설정), used는 쓴 %. 창은 0에서 시작한다.
const windowLength = 300 * 60000;
export function usageLine(history, row) {
  const end = row?.resets_at ? Date.parse(row.resets_at) : NaN;
  if (!Number.isFinite(end) || percent(row.remaining_pct) === null) return null;
  const start = end - windowLength;
  const used = new Map([[start, 0]]);
  for (const r of [...history, row]) {
    const at = Date.parse(r.checked_at);
    const sameWindow = r.window_minutes === 300 && Math.abs(Date.parse(r.resets_at) - end) <= 5 * 60000;
    if (sameWindow && at > start && at <= end && percent(r.remaining_pct) !== null) used.set(at, 100 - r.remaining_pct);
  }
  return [...used].sort((a, b) => a[0] - b[0]).map(([at, value]) => ({x:(at - start) / windowLength, used:value}));
}
