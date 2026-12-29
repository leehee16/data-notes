// 구매 화면의 날짜와 이어 적는 글
import {platformText} from '../../shared/purchase/purchases-model.js';

const year = new Intl.DateTimeFormat('en', {timeZone:'Asia/Seoul', year:'numeric'});
const day = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', month:'long', day:'numeric'});
const fullDay = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', year:'numeric', month:'long', day:'numeric'});
export const dayText = at => (year.format(at) === year.format(new Date()) ? day : fullDay).format(at);
export const whenText = line => line.at ? dayText(new Date(line.at)) : '';
export const known = words => words.filter(Boolean).join(' · ');
export const whenWhere = line => known([whenText(line), platformText(line)]);
export const clock = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', hour:'numeric', minute:'2-digit'});
