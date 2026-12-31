// 카드에 보이는 날짜. at: 시각(ISO 글자나 밀리초). 공개한 글은 처음 공개한 날, 공개 전이면 글을 만든 날을 넣는다.
const day = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', year:'numeric', month:'numeric', day:'numeric'});
export const cardDay = at => day.format(new Date(at));
// 글을 열었을 때 날짜 뒤에 붙는 발행 시간(서울). 20:07
const clock = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
export const postTime = at => clock.format(new Date(at));
// 목록의 날짜와 시간. 해·월·일을 두 자리로 채워 모든 행의 폭을 같게 한다. 2027.01.01 02:14
const listParts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
export function listWhen(at) {
  const parts = Object.fromEntries(listParts.formatToParts(new Date(at)).map(({type, value}) => [type, value]));
  return `${parts.year}.${parts.month}.${parts.day} ${parts.hour}:${parts.minute}`;
}
