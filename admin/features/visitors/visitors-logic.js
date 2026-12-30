// 통계 화면의 계산. 나누는 기준(visitor, bot, account)과 묶는 규칙(30분 넘게 쉬었다 오면 새 방문)은 DB의 뷰 blog.page_visits와 page_view_details에 있고, 여기는 보여 줄 모양만 만든다.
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

// 이름표 → 브라우저. 크롬 이름을 같이 적는 브라우저가 많아서 크롬과 사파리는 맨 뒤에 본다.
const browsers = [[/Whale\//, '웨일'], [/Edg(e|A|iOS)?\//, '엣지'], [/SamsungBrowser\//, '삼성 인터넷'], [/OPR\//, '오페라'], [/KAKAOTALK/, '카카오톡'], [/NAVER\(/, '네이버 앱'], [/Firefox\/|FxiOS\//, '파이어폭스'], [/Chrome\/|CriOS\//, '크롬'], [/Safari\//, '사파리']];
export const browserName = agent => browsers.find(([pattern]) => pattern.test(agent ?? ''))?.[1] ?? '';

// Vercel이 준 도시 이름은 주소 글자로 바뀌어 있다. 도시를 모르면 나라만
export function placeName({city, country}) {
  let name = city ?? '';
  try { name = decodeURIComponent(name); } catch {}
  return [name, countryName(country)].filter(Boolean).join(' · ') || '알 수 없음';
}

// bot의 이름. 이름표에서 bot이라고 밝힌 이름은 DB가 찾는다. 브라우저 이름표를 쓴 것은 브라우저와 기기로 부른다.
export const botName = name => !name ? '이름표 없음' : /^mozilla\//i.test(name) ? [browserName(name), deviceName(name)].filter(Boolean).join(' · ') || name : name;

export function durationText(seconds) {
  const all = Math.round(seconds), hours = Math.floor(all / 3600), minutes = Math.floor(all % 3600 / 60), rest = all % 60;
  if (hours) return `${hours}시간${minutes ? ` ${minutes}분` : ''}`;
  return minutes ? `${minutes}분${rest && minutes < 10 ? ` ${rest}초` : ''}` : `${rest}초`;
}

// 셋의 차례. 색도 이 차례로 쌓는다.
export const audiences = ['visitor', 'bot', 'account'];

// 3축의 화면 이름. 수집 기준(audience)과 같은 영어 소문자로 부르고, all만 '전체'다.
export const audienceNames = {all:'전체', visitor:'visitor', bot:'bot', account:'account'};
// visitor 한 사람의 줄 이름
export const visitorName = number => `visitor ${number}`;

// 이름이 같은 줄을 더해 많은 순서로 [{name, value, parts, row}]. lists: 나눠 볼 것마다의 줄들(전체면 visitor, bot, account), parts: 그 차례대로의 몫
export function stack(lists, nameOf, measure) {
  const sums = new Map();
  lists.forEach((rows, i) => {
    for (const row of rows) {
      const name = nameOf(row), sum = sums.get(name) ?? {name, value:0, parts:lists.map(() => 0), row};
      sum.value += row[measure];
      sum.parts[i] += row[measure];
      sums.set(name, sum);
    }
  });
  return [...sums.values()].filter(({value}) => value > 0).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'ko'));
}

// 그래프의 세로 눈금 세 개: 0, 가운데, 맨 위. 맨 위는 가장 큰 값보다 크거나 같은 깔끔한 짝수
export function ticks(most) {
  const step = 10 ** Math.floor(Math.log10(Math.max(1, most)));
  const top = [1, 2, 4, 6, 8, 10].map(times => times * step).find(value => value >= most && value % 2 === 0);
  return [0, top / 2, top];
}
// 가로 이름은 많아도 일곱 개쯤만, 양 끝은 늘 적는다.
export const labelled = (index, length) => length < 9 || index === length - 1 || index % Math.ceil((length - 1) / 6) === 0 && length - 1 - index >= Math.ceil((length - 1) / 12);

// 로그인해야 내용이 보이는 화면. screens: 메뉴의 주소
export const isWorkspace = (path, screens) => screens.some(screen => path.startsWith(screen.split('?')[0]));

// 누른 것의 이름. 글자가 없는 것은 요소 이름(button.buy-link)으로 쌓여 있어서 종류로 부른다.
export const clickName = name => /^(input|textarea|select)(\.[\w-]+)*$/.test(name) ? '입력칸' : /^a(\.[\w-]+)*$/.test(name) ? '링크' : /^(button|summary|label|option|div|li|span|img|svg)(\.[\w-]+)*$/.test(name) ? '버튼' : name;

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

// 연 페이지의 이름. titles: 주소 → 글 제목이나 작업공간 메뉴 이름
export const pageName = (path, titles) => path === '/' ? '홈' : path === '/notes/' ? '전체 글' : titles.get(path) ?? path;

// account별 접근 표: 칸 이름과, 함수 blog.visit_accounts가 준 한 줄을 화면 글자로 바꾼 숫자 칸. 이름 칸(account)은 따로 그린다.
export const accountColumns = ['account', '방문', '조회', '본 화면', '평균 머문 시간', '평균 스크롤', '클릭 / 검색', '최근 접근'];
const countText = value => Number(value ?? 0).toLocaleString('ko-KR');
const avgText = (value, unit) => value === null || value === undefined ? '-' : `${Math.round(Number(value))}${unit}`;
export const accountCells = (row, now = Date.now()) => [
  countText(row.visits), countText(row.views), countText(row.screens),
  row.seconds === null || row.seconds === undefined ? '-' : durationText(Number(row.seconds)),
  avgText(row.scroll, '%'), `${countText(row.clicks)} / ${countText(row.searches)}`, whenText(row.last_visit_at, now),
];

// 보조 정보 조회는 실패해도 빈 목록으로 진행한다. 제목을 못 읽으면 pageName이 경로를 그대로 보여 준다.
export const orEmpty = promise => promise.catch(() => []);

// 첫 기록부터 오늘까지의 날 수. 셋의 막대가 같은 날에서 시작하게 '전체' 기간도 날 수로 부른다.
export const daysSince = (at, now = Date.now()) => (Date.parse(parts.format(new Date(now)).slice(0, 10)) - Date.parse(parts.format(new Date(at)).slice(0, 10))) / DAY + 1;
// 오늘까지 days일의 첫 순간(한국 시각 0시). DB의 blog.days_ago_start(days)와 같은 때다.
export const daysAgoStart = (days, now = Date.now()) => `${new Date(Date.parse(parts.format(new Date(now)).slice(0, 10)) - (days - 1) * DAY).toISOString().slice(0, 10)}T00:00:00+09:00`;

// 한 사람의 기록(시각 순서)을 방문마다 묶어 최근 방문부터. 화면이 뜨지 않은 요청은 바로 앞 방문에 넣는다. acts: 그 페이지에서 누른 것과 찾은 말
export function visitsOf(rows, acts = []) {
  const visits = new Map();
  let key;
  for (const row of rows) {
    key = row.visit_id ?? key ?? row.id;
    if (!visits.has(key)) visits.set(key, {at:row.visited_at, source:sourceName(row.referrer_host), pages:[]});
    visits.get(key).pages.push({...row, acts:row.view_id ? acts.filter(act => act.view_id === row.view_id) : []});
  }
  return [...visits.values()].reverse();
}
