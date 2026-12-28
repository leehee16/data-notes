// '새로 온 것' 줄에 적는 때. 화면 없이 Node에서 시험한다.
const korea = options => new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', ...options});
const date = korea({month:'long', day:'numeric'}), clock = korea({hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
const dayNumber = at => Math.floor((at + 9 * 3600000) / 86400000);

export function arrivedText(value, now = Date.now()) {
  const at = Date.parse(value), ago = dayNumber(now) - dayNumber(at);
  return `${ago === 0 ? '오늘' : ago === 1 ? '어제' : date.format(at)} ${clock.format(at)}`;
}
