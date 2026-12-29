// 작업일지의 셈. 화면 없이 Node 테스트로 확인한다. 표에는 영어로 적힌 값을 화면의 말로 바꾼다.
const kinds = {checked:'확인', answered:'답변', corrected:'정정', decided:'결정', made:'제작'};
export const kindName = kind => kinds[kind] ?? '';
// '2026-12-29' → '12월 29일'. 올해가 아니면 해도 적는다
export function dayName(day, now = new Date()) {
  const [year, month, date] = day.split('-').map(Number);
  return `${year === now.getFullYear() ? '' : year + '년 '}${month}월 ${date}일`;
}
// 끝난 날이 늦은 순서의 일들을 날마다 [날, 일들]로 묶는다
export function byDay(tasks) {
  const days = [];
  for (const task of tasks) {
    if (days.at(-1)?.[0] !== task.done_on) days.push([task.done_on, []]);
    days.at(-1)[1].push(task);
  }
  return days;
}
// 요구사항, 팩트, 배울 것이 있으면 '글'이 있는 일
export const hasStory = task => Boolean(task.request?.length || task.fact?.length || task.lesson || task.better_ask);
// 적은 순서의 팩트. replaced는 뒤의 줄이 바로잡은 줄
export function factRows(facts) {
  const corrected = new Set(facts.map(fact => fact.corrects_id).filter(Boolean));
  return [...facts].sort((a, b) => a.id - b.id).map(fact => ({...fact, replaced:corrected.has(fact.id)}));
}
