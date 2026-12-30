// 작업일지의 셈. 화면 없이 Node 테스트로 확인한다. 표에는 영어로 적힌 값을 화면의 말로 바꾼다.
// 찾는 규칙은 화면 검색과 같다(search.js): 대소문자·전각·띄어쓰기 차이는 무시하고, 띄어 쓴 낱말이 모두 있으면 찾는다.
import { matchesWords, normalizeSearch, searchWords } from '../../search.js';
import { dayName } from '../../shared/day-name.js';
import { parseTags } from '../../shared/taxonomy/draft-taxonomy.js';

const kinds = {checked:'확인', answered:'답변', corrected:'정정', decided:'결정', made:'제작'};
export const kindName = kind => kinds[kind] ?? '';
export { dayName };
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
// 한국 날짜 기준 오늘(YYYY-MM-DD)
export const kstDay = (now = new Date()) => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul'}).format(now);
// 아직 오지 않은 날의 기록은 예약으로 표시한다. 오늘은 한국 날짜 기준
export function isFutureDay(day, now = new Date()) {
  return day > kstDay(now);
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

// 일 하나에서 날짜별 줄을 만든다. 일 하나가 여러 날에 이어지면 날마다 한 줄
export const taskEntries = task => (task.log_entry ?? []).map(day => ({...day, task}));
export const allEntries = tasks => tasks.flatMap(taskEntries);
// 작성자별 순번(테스크 id → 1, 2, …): 첫 날짜가 이른 일부터, 같은 날이면 번호(#)가 작은 일부터.
// 표에 적지 않고 읽은 일 전체에서 센다(거른 목록이 아니라). 지난 날짜로 새로 적으면 뒤의 순번이 밀린다
export function writerSeqs(tasks) {
  const firstDay = task => taskDays(task)[0]?.log_date ?? '9999-99-99';
  const ordered = [...tasks].sort((a, b) => firstDay(a).localeCompare(firstDay(b)) || a.number - b.number);
  const counts = new Map(), seqs = new Map();
  for (const task of ordered) {
    const next = (counts.get(task.writer) ?? 0) + 1;
    counts.set(task.writer, next);
    seqs.set(task.id, next);
  }
  return seqs;
}
// 태그 연결(work.task_tag)과 태그 목록(work.tags)으로 테스크 번호 → 태그 이름들
export function tagNamesByTask(links, tags) {
  const nameOf = new Map(tags.map(({id, name}) => [id, name]));
  const found = new Map();
  for (const {task_id, tag_id} of links) {
    const name = nameOf.get(tag_id);
    if (name) found.set(task_id, [...found.get(task_id) ?? [], name]);
  }
  return found;
}
// 연결된 엔티티의 대표 이름·별칭을 테스크별로 모은다. 같은 public.tag 연결(#289)을 통해서만 찾고,
// 보관한 엔티티와 읽을 수 없는 엔티티(목록에 없음)는 빠진다. 이름이 같다는 이유로 잇지 않는다.
// links: work.task_tag [{task_id, tag_id}], tagEntities: blog.tag_entities [{tag_id, entity_id}],
// entities: blog.entities [{id, name, aliases, archived_at}]
export function entityNamesByTask(links, tagEntities, entities) {
  const labelsOf = new Map();
  for (const entity of entities ?? []) {
    if (!entity || entity.archived_at) continue;
    labelsOf.set(entity.id, [entity.name, ...(entity.aliases ?? [])].filter(Boolean));
  }
  const labelsByTag = new Map();
  for (const {tag_id, entity_id} of tagEntities ?? []) {
    const labels = labelsOf.get(entity_id);
    if (labels?.length) labelsByTag.set(tag_id, labels);
  }
  const found = new Map();
  for (const {task_id, tag_id} of links ?? []) {
    const labels = labelsByTag.get(tag_id);
    if (labels) found.set(task_id, [...new Set([...found.get(task_id) ?? [], ...labels])]);
  }
  return found;
}
// 일에 붙은 태그를 많이 쓴 순서로. 같은 수면 이름 순
export function usedTags(tasks) {
  const counts = new Map();
  for (const task of tasks) for (const tag of task.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b, 'ko'));
}

// 검색할 칸: 제목, 그날 결과, 에픽, 태그, 연결된 엔티티 대표 이름·별칭, 요구사항, 팩트 대상. 번호는 따로 견준다
export const entryTexts = ({task, result}) => [
  task.title, result, task.epic?.name, ...(task.tags ?? []), ...(task.entityNames ?? []),
  ...(task.request ?? []).map(one => one.quote),
  ...(task.fact ?? []).map(one => one.subject),
];
// 낱말마다: '#243'은 번호만, '243'은 번호이거나 글 속 숫자, '#태그'는 '#'을 뺀 이름. 빈 낱말('#')은 거르지 않는다
export function matchesEntry(entry, words) {
  if (!words.length) return true;
  const texts = entryTexts(entry);
  return words.every(word => {
    const numbered = /^#?(\d{1,9})$/.exec(word);
    if (numbered && Number(entry.task.number) === Number(numbered[1])) return true;
    if (word.startsWith('#')) return numbered ? false : bareMatch(word.slice(1));
    return matchesWords(texts, [word]);
  });
  function bareMatch(bare) {
    return !bare || matchesWords(texts, [bare]);
  }
}

// 에픽·태그 이름 견주기: 대소문자·전각·띄어쓰기 차이는 무시한다
const nameKey = value => normalizeSearch(value).replace(/\s+/g, '');

// 기간 필터('7'·'30'일)의 첫 날. 'all'·빈 값이면 null. 오늘을 포함한 N일
const shiftDay = (day, delta) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + delta)).toISOString().slice(0, 10);
};
export function periodStart(period, now = new Date()) {
  const days = Number(period);
  return Number.isFinite(days) && days > 0 ? shiftDay(kstDay(now), -(Math.floor(days) - 1)) : null;
}

// 조건에 맞는 날짜별 줄. 기간은 오늘까지(예약한 미래 날짜는 '전체'에서만 본다)
export function filterEntries(entries, {query = '', writer = '', epic = '', tag = '', period = 'all', hasStory: onlyStory = false} = {}, now = new Date()) {
  const words = searchWords(query);
  const since = periodStart(period, now), today = kstDay(now);
  const epicKey = epic ? nameKey(epic) : '', tagKey = tag ? nameKey(tag) : '';
  return entries.filter(entry => {
    const {task, log_date} = entry;
    if (writer && task.writer !== writer) return false;
    if (epicKey && nameKey(task.epic?.name) !== epicKey) return false;
    if (tagKey && ![...(task.tags ?? []), ...(task.entityNames ?? [])].some(name => nameKey(name) === tagKey)) return false;
    if (onlyStory && !hasStory(task)) return false;
    if (since && (log_date < since || log_date > today)) return false;
    return matchesEntry(entry, words);
  });
}

// 늦은 날부터 날짜별 묶음. 한 묶음에 그날 건수를 센다
export function groupDays(entries) {
  const sorted = [...entries].sort((a, b) => b.log_date.localeCompare(a.log_date));
  return byDay(sorted).map(([day, lines]) => ({day, lines, count:lines.length}));
}
// 날짜 헤더: '12월 29일 · 5건'
export const dayHeading = (day, count, now = new Date()) => `${dayName(day, now)} · ${count}건`;
// 하루는 한 쪽에 통째로 두고, 쪽이 size를 넘지 않게 날짜 경계로 나눈다. 하루가 size보다 크면 그날만 한 쪽
export function pageDays(groups, size = 30) {
  const pages = [];
  let page = [], count = 0;
  for (const group of groups) {
    const n = group.count ?? group.lines?.length ?? 0;
    if (page.length && count + n > size) {
      pages.push(page);
      page = [];
      count = 0;
    }
    page.push(group);
    count += n;
  }
  if (page.length) pages.push(page);
  return pages;
}

// ---- 웹에서 직접 쓰기(#221)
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
  const log_date = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : kstDay(now);
  const payload = {key:taskKey(title, log_date, suffix), title, log_date, result};
  if (text(fields.epic)) payload.epic = text(fields.epic);
  const tags = parseTags(text(fields.tags));
  if (tags.length) payload.tags = tags;
  if (text(fields.lesson)) payload.lesson = text(fields.lesson);
  if (text(fields.better_ask)) payload.better_ask = text(fields.better_ask);
  if (text(fields.request)) payload.requests = [{said_on:log_date, quote:text(fields.request)}];
  return payload;
}
