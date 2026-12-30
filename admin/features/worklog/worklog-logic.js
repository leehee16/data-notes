// 작업일지의 셈. 화면 없이 Node 테스트로 확인한다. 표에는 영어로 적힌 값을 화면의 말로 바꾼다.
const kinds = {checked:'확인', answered:'답변', corrected:'정정', decided:'결정', made:'제작'};
export const kindName = kind => kinds[kind] ?? '';
// '2026-12-29' → '12월 29일'. 올해가 아니면 해도 적는다
export function dayName(day, now = new Date()) {
  const [year, month, date] = day.split('-').map(Number);
  return `${year === now.getFullYear() ? '' : year + '년 '}${month}월 ${date}일`;
}
// 한 날이 늦은 순서의 날짜별 줄을 [날, 줄들]로 묶는다. 같은 날 안에서는 늦게 적은 일이 먼저
export function byDay(entries) {
  const days = [];
  for (const entry of entries) {
    if (days.at(-1)?.[0] !== entry.log_date) days.push([entry.log_date, []]);
    days.at(-1)[1].push(entry);
  }
  for (const [, lines] of days) lines.sort((a, b) => b.task.recorded_at.localeCompare(a.task.recorded_at));
  return days;
}
// 아직 오지 않은 날의 기록은 예약으로 표시한다. 오늘은 한국 날짜 기준
export function isFutureDay(day, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul'}).format(now);
  return day > today;
}
// 일 하나가 지나온 날. 이른 날부터
export const taskDays = task => [...task.log_entry ?? []].sort((a, b) => a.log_date.localeCompare(b.log_date));
// 요구사항, 팩트, 배울 것이 있으면 '글'이 있는 일
export const hasStory = task => Boolean(task.request?.length || task.fact?.length || task.log_entry?.some(day => day.lesson || day.better_ask));
// 적은 순서의 팩트. replaced는 뒤의 줄이 바로잡은 줄
export function factRows(facts) {
  const corrected = new Set(facts.map(fact => fact.corrects_id).filter(Boolean));
  return [...facts].sort((a, b) => a.id - b.id).map(fact => ({...fact, replaced:corrected.has(fact.id)}));
}
