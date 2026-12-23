// 커넥터 설정의 날짜 계산. 날짜는 모두 한국 시간 기준의 'YYYY-MM-DD'.
export const methods = [['api', 'API'], ['prompt', '프롬프트'], ['manual', '수동']];

// DB에서 마지막 데이터 날짜를 읽을 수 있는 출처(hojin-dw timeline_gold.connector_dates의 키).
export const dataSources = [
  ['naverpay_file', '네이버페이 내역 파일'],
  ['coupang_file', '쿠팡 내역 파일'],
  ['taobao_file', '타오바오 내역 파일'],
  ['naver_mail', '네이버 메일'],
];

export const stateLabels = {late:'주기 지남', fresh:'정상', nodate:'날짜 없음', unknown:'확인 못함', recorded:'—'};

const day = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit'});

export function kstDay(value) {
  const ts = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(ts) ? day.format(ts) : null;
}

export function daysBetween(from, to) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
}

// row: connectors 한 줄, dates: DB에서 읽은 {key: 시각} (못 읽었으면 null)
export function connectorView(row, dates, today = kstDay(Date.now())) {
  const fromDb = Boolean(row.data_key);
  const date = !fromDb ? row.last_data_on ?? null : dates?.[row.data_key] ? kstDay(dates[row.data_key]) : null;
  const every = Number.isInteger(row.every_days) ? row.every_days : null;
  const age = date ? Math.max(0, daysBetween(date, today)) : null;
  let state;
  if (fromDb && !dates) state = 'unknown';
  else if (date === null) state = 'nodate';
  else if (every === null) state = 'recorded';
  else state = age > every ? 'late' : 'fresh';
  return {row, date, age, every, state, fromDb};
}

export function ageText(age) {
  if (age === null) return '';
  return age === 0 ? '오늘' : age + '일 전';
}

export function everyText(every) {
  if (!every) return '—';
  return every === 1 ? '매일' : every + '일마다';
}

// 'old': 오래된 것부터(날짜 없는 줄이 맨 앞), 'new': 최신부터(날짜 없는 줄이 맨 뒤)
export function sortViews(views, order) {
  const byDate = (a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.row.name.localeCompare(b.row.name, 'ko');
  const sorted = [...views].sort(byDate);
  return order === 'new' ? sorted.reverse() : sorted;
}
