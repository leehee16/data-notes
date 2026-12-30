// 작업일지의 셈. 화면 없이 Node 테스트로 확인한다. 표에는 영어로 적힌 값을 화면의 말로 바꾼다.
import { parseTags } from '../../shared/taxonomy/draft-taxonomy.js';

const kinds = {checked:'확인', answered:'답변', corrected:'정정', decided:'결정', made:'제작'};
export const kindName = kind => kinds[kind] ?? '';
export { dayName } from '../../shared/day-name.js';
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
// 한국 날짜 기준 오늘(YYYY-MM-DD). 날짜 칸의 처음 값이고, 아직 오지 않은 날을 가릴 때도 쓴다
export function todayKst(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul'}).format(now);
}
// 아직 오지 않은 날의 기록은 예약으로 표시한다. 오늘은 한국 날짜 기준
export const isFutureDay = (day, now = new Date()) => day > todayKst(now);
// 일 하나가 지나온 날. 이른 날부터
export const taskDays = task => [...task.log_entry ?? []].sort((a, b) => a.log_date.localeCompare(b.log_date));
// 요구사항, 팩트, 배울 것이 있으면 '글'이 있는 일
export const hasStory = task => Boolean(task.request?.length || task.fact?.length || task.log_entry?.some(day => day.lesson || day.better_ask));
// 적은 순서의 팩트. replaced는 뒤의 줄이 바로잡은 줄
export function factRows(facts) {
  const corrected = new Set(facts.map(fact => fact.corrects_id).filter(Boolean));
  return [...facts].sort((a, b) => a.id - b.id).map(fact => ({...fact, replaced:corrected.has(fact.id)}));
}

// 웹에서 쓴 일에 붙이는 key의 꼬리. 같은 날 같은 제목이라도 다른 일이 되게 한다
export const keySuffix = () => Math.random().toString(36).slice(2, 8).padEnd(6, 'x');
// 제목과 날짜로 테스크 key를 만든다. key는 같은 계정에서 일을 구별하는 이름이라 겹치면 기존 일을 고치게 된다
// '작업일지 폼' → web-2026-12-30-작업일지-폼-ab12cd
export function taskKey(title, date, suffix) {
  const slug = String(title ?? '').normalize('NFC').trim().toLocaleLowerCase('ko-KR')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
  return ['web', date, slug || 'task', suffix].filter(Boolean).join('-').slice(0, 200);
}
// 쓰기 폼의 칸에서 work.log_task에 보낼 p_task를 만든다. 제목이나 결과 한 줄이 비면 null
export function taskPayload(fields, {now = new Date(), suffix = keySuffix()} = {}) {
  const text = value => String(value ?? '').trim();
  const title = text(fields.title), result = text(fields.result);
  if (!title || !result) return null;
  const date = text(fields.log_date);
  const log_date = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayKst(now);
  const payload = {key:taskKey(title, log_date, suffix), title, log_date, result};
  if (text(fields.epic)) payload.epic = text(fields.epic);
  const tags = parseTags(text(fields.tags));
  if (tags.length) payload.tags = tags;
  if (text(fields.lesson)) payload.lesson = text(fields.lesson);
  if (text(fields.better_ask)) payload.better_ask = text(fields.better_ask);
  if (text(fields.request)) payload.requests = [{said_on:log_date, quote:text(fields.request)}];
  return payload;
}
