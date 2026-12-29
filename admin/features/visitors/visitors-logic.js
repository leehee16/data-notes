// 통계 화면의 계산. 묶는 규칙(30분 넘게 쉬었다 오면 새 방문, 봇)은 DB의 뷰 blog.page_view_details에 있고, 여기는 보여 줄 모양만 만든다.
const DAY = 864e5;
const names = [[/(^|\.)google\.[a-z.]+$/, '구글'], [/(^|\.)naver\.com$/, '네이버'], [/(^|\.)daum\.net$/, '다음'], [/(^|\.)bing\.com$/, '빙'], [/(^|\.)velog\.io$/, '벨로그'], [/(^|\.)tistory\.com$/, '티스토리']];

export const sourceName = host => !host ? '직접 유입' : names.find(([pattern]) => pattern.test(host))?.[1] ?? host;

// 나라 두 글자 → 한국어 이름
const regions = new Intl.DisplayNames('ko', {type:'region', fallback:'none'});
export function countryName(code) {
  try { return regions.of(code) ?? ''; } catch { return ''; }
}
// 브라우저 이름표 → 기기. 아이패드는 이름표에 맥이라고 적어 보내서 맥으로 나온다.
const devices = [[/iPhone|iPod/, '아이폰'], [/iPad/, '아이패드'], [/Android/, '안드로이드'], [/Windows/, '윈도우'], [/Macintosh/, '맥'], [/CrOS/, '크롬북'], [/Linux/, '리눅스']];
export const deviceName = agent => devices.find(([pattern]) => pattern.test(agent ?? ''))?.[1] ?? '';

// 봇의 이름표에서 봇이라고 밝힌 이름. 찾는 말은 뷰 page_view_details의 is_bot과 같다. 못 찾으면 이름표 그대로
export const botName = agent => /[\w.-]*(?:bot(?![a-z])|crawl|spider|slurp|headless|lighthouse|preview|claude|gpt|fetch|curl|wget|python|java\/|go-http|node|axios|okhttp|dalvik)[\w.-]*/i.exec(agent ?? '')?.[0] ?? (agent || '이름표 없음');

// [{host, visits}] → 이름이 같은 곳을 더해 많은 순서로 [{name, count}]
export function bySource(rows) {
  const sums = new Map();
  for (const {host, visits} of rows) sums.set(sourceName(host), (sums.get(sourceName(host)) ?? 0) + visits);
  return [...sums].map(([name, count]) => ({name, count})).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
}

const short = day => `${+day.slice(5, 7)}.${+day.slice(8, 10)}`;
// 막대의 이름. 하루면 '12.28', 7일이면 '12.22~12.28'
export const barLabel = ({from_day:from, to_day:to}) => from === to ? short(from) : `${short(from)}~${short(to)}`;

const parts = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul', dateStyle:'short', timeStyle:'short'});
export const clock = at => parts.format(new Date(at)).slice(11);
export function whenText(at, now = Date.now()) {
  const day = parts.format(new Date(at)).slice(0, 10), of = time => parts.format(new Date(time)).slice(0, 10);
  const label = day === of(now) ? '오늘' : day === of(now - DAY) ? '어제' : day.slice(0, 4) === of(now).slice(0, 4) ? short(day) : `${day.slice(0, 4)}.${short(day)}`;
  return `${label} ${clock(at)}`;
}

// 연 페이지의 이름. titles: 주소 → 글 제목
export const pageName = (path, titles) => path === '/' ? '홈' : path === '/notes/' ? '전체 글' : titles.get(path) ?? path;

// 한 사람의 기록(시각 순서)을 방문마다 묶어 최근 방문부터.
export function visitsOf(rows) {
  const visits = new Map();
  for (const row of rows) {
    if (!visits.has(row.visit_id)) visits.set(row.visit_id, {at:row.viewed_at, source:sourceName(row.referrer_host), pages:[]});
    visits.get(row.visit_id).pages.push({path:row.path, at:row.viewed_at});
  }
  return [...visits.values()].reverse();
}

// 작업공간 화면마다 연 횟수. 메뉴에 있는 화면은 연 적이 없어도 0으로 보이고, 많이 연 순서다.
export function screenRows(rows, features) {
  const opened = new Map(rows.map(row => [row.path, row]));
  const listed = features.map(({href, label}) => ({path:href, name:label}));
  const gone = rows.filter(row => !features.some(({href}) => href === row.path)).map(({path}) => ({path, name:path}));
  return [...listed, ...gone].map(screen => ({...screen, views:opened.get(screen.path)?.views ?? 0, last:opened.get(screen.path)?.last_viewed_at}))
    .sort((a, b) => b.views - a.views);
}
