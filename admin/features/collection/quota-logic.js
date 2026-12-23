// Claude 한도 행(model_quota_latest)에서 카드에 그릴 값만 뽑는다. 화면 없이 Node에서 시험한다.
// 새 열(severity·locked_reason·usage_breakdown)은 비어 있을 수 있다.
const sourceNames = {claude_duet:'Claude Duet', claude_code:'Claude Code', chat:'채팅', cowork:'Cowork', other:'기타'};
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
    warn:remaining !== null && (remaining <= lowAt || alarming(row.severity) || !!row.locked_reason),
  };
}

// 이번 주에 쓴 양을 100으로 본 출처별 몫(pct_of_usage). 주간 한도에 대한 비율(pct_of_limit)과 섞지 않는다.
export function usageSources(row) {
  const breakdown = row?.usage_breakdown;
  if (!breakdown || typeof breakdown !== 'object') return [];
  return Object.entries(breakdown)
    .map(([key, value]) => ({key, name:sourceNames[key] ?? value?.name ?? key, share:percent(value?.pct_of_usage)}))
    .filter(source => source.share > 0)
    .sort((a, b) => b.share - a.share);
}

// 재설정까지 남은 시간. 하루가 넘으면 일·시간, 아니면 시간·분. 지난 시각은 음수로 쓰지 않는다.
export function resetText(value, now = Date.now()) {
  const at = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(at)) return null;
  if (at <= now) return '재설정됨';
  const minutes = Math.ceil((at - now) / 60000);
  const [d, h, m] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60];
  const parts = d ? [`${d}일`, h && `${h}시간`] : [h && `${h}시간`, m && `${m}분`];
  return parts.filter(Boolean).join(' ') + ' 뒤 재설정';
}
