// 카드에 보이는 날짜. at: 시각(ISO 글자나 밀리초). 공개한 글은 처음 공개한 날, 공개 전이면 글을 만든 날을 넣는다.
const day = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', year:'numeric', month:'numeric', day:'numeric'});
export const cardDay = at => day.format(new Date(at));
