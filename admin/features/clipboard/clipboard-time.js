// 클립보드에서 쓰는 시각 글자(모두 한국 시각)
export const time = new Intl.DateTimeFormat('ko-KR', {dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Seoul'});
const relative = new Intl.RelativeTimeFormat('ko-KR', {numeric:'auto'});
const shortDate = new Intl.DateTimeFormat('ko-KR', {month:'short', day:'numeric', timeZone:'Asia/Seoul'});
// "방금", "5분 전", "1시간 전", "어제", "3일 전", 일주일이 넘으면 "12월 3일"
export function relativeTime(value, now = Date.now()) {
  const seconds = Math.round((Date.parse(value) - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return '방금';
  if (abs < 3600) return relative.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return relative.format(Math.round(seconds / 3600), 'hour');
  if (abs < 7 * 86400) return relative.format(Math.round(seconds / 86400), 'day');
  return shortDate.format(new Date(value));
}
// 새로 읽지 못했을 때, 보이는 목록이 언제 것인지 알리는 시각
export const staleTime = new Intl.DateTimeFormat('ko-KR', {hour:'2-digit', minute:'2-digit', hourCycle:'h23', timeZone:'Asia/Seoul'});
